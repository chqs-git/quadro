import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadCoreSync } from '../src/core.ts';
// @ts-expect-error a plain JS Pages Function
import { onRequest } from '../functions/api/share/[[path]].js';

function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  const object = (bytes: Uint8Array) => ({ size: bytes.byteLength, body: bytes, json: async () => JSON.parse(new TextDecoder().decode(bytes)) });

  return {
    get: async (key: string) => (objects.has(key) ? object(objects.get(key)!) : null),
    head: async (key: string) => (objects.has(key) ? object(objects.get(key)!) : null),
    put: async (key: string, value: string | ArrayBuffer) =>
      void objects.set(key, typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value)),
    delete: async (key: string) => void objects.delete(key),
  };
}

const env = { SHARES: memoryBucket() };

function call(method: string, path: string, init: { token?: string; body?: BodyInit; headers?: Record<string, string> } = {}): Promise<Response> {
  const headers: Record<string, string> = { ...init.headers, ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) };
  const request = new Request(`https://quadro.test/api/share${path}`, { method, headers, body: init.body });

  return onRequest({ request, env, params: { path: path.split('/').filter(Boolean) } });
}

test('a share is published, read, updated and taken down by its owner only', async () => {
  const { id, token } = await (await call('POST', '')).json();
  assert.match(id, /^[0-9a-f]{32}$/);

  const image = new TextEncoder().encode('png bytes');
  const sha = createHash('sha256').update(image).digest('hex');
  const board = (text: string) => JSON.stringify({ board: 'notes', canvas: { nodes: [{ text }], edges: [] }, manifest: { 'images/a.png': sha } });

  assert.equal((await call('GET', `/${id}`)).status, 404);
  assert.equal((await call('PUT', `/${id}/blob/${sha}`, { body: image })).status, 403);
  assert.equal((await call('PUT', `/${id}/blob/${'0'.repeat(64)}`, { token, body: image })).status, 400);
  assert.equal((await call('HEAD', `/${id}/blob/${sha}`, { token })).status, 404);
  assert.equal((await call('PUT', `/${id}`, { token, body: board('one') })).status, 409);

  assert.equal((await call('PUT', `/${id}/blob/${sha}`, { token, body: image })).status, 204);
  assert.equal((await call('HEAD', `/${id}/blob/${sha}`)).status, 404);
  assert.equal((await call('PUT', `/${id}`, { body: board('one') })).status, 403);
  assert.equal((await call('PUT', `/${id}`, { token: 'wrong', body: board('one') })).status, 403);
  assert.equal((await call('PUT', `/${id}`, { token, body: board('one') })).status, 200);

  const first = await call('GET', `/${id}`);
  const shared = await first.json();
  assert.equal(shared.canvas.nodes[0].text, 'one');
  assert.equal(shared.tokenHash, undefined);
  assert.equal((await call('GET', `/${id}`, { headers: { 'if-none-match': first.headers.get('etag')! } })).status, 304);
  assert.equal(await (await call('GET', `/${id}/blob/${sha}`)).text(), 'png bytes');

  await call('PUT', `/${id}`, { token, body: board('two') });
  assert.equal((await (await call('GET', `/${id}`)).json()).canvas.nodes[0].text, 'two');

  assert.equal((await call('DELETE', `/${id}`)).status, 403);
  assert.equal((await call('DELETE', `/${id}`, { token })).status, 204);
  assert.equal((await call('GET', `/${id}`)).status, 404);
  assert.equal((await call('GET', `/${id}/blob/${sha}`)).status, 404);
});

test('a board over 1 MB is refused before it is stored', async () => {
  const { id, token } = await (await call('POST', '')).json();
  const huge = JSON.stringify({ board: 'big', canvas: { nodes: [{ text: 'x'.repeat(1.1 * 1024 * 1024) }], edges: [] }, manifest: {} });

  assert.equal((await call('PUT', `/${id}`, { token, body: huge })).status, 413);
});

function memoryFolder(): FileSystemDirectoryHandle {
  const folders = new Map<string, FileSystemDirectoryHandle>();
  const files = new Map<string, File>();
  const missing = () => new DOMException('missing', 'NotFoundError');

  return {
    getDirectoryHandle: async (name: string, options?: { create?: boolean }) => {
      if (!folders.has(name) && options?.create) folders.set(name, memoryFolder());
      return folders.get(name) ?? Promise.reject(missing());
    },
    getFileHandle: async (name: string, options?: { create?: boolean }) => {
      if (!files.has(name) && !options?.create) throw missing();
      return {
        getFile: async () => files.get(name) ?? Promise.reject(missing()),
        createWritable: async () => ({ write: async (data: BlobPart) => void files.set(name, new File([data], name)), close: async () => undefined }),
      };
    },
  } as unknown as FileSystemDirectoryHandle;
}

test('a viewer copy follows new revs, fetches only changed files, and learns when sharing stops', async () => {
  loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));
  const { refreshShare } = await import('../src/storage/share.ts');
  const { readBoard } = await import('../src/storage/boards.ts');

  const fetched: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    fetched.push(`${init?.method ?? 'GET'} ${url}`);
    const path = url.replace('/api/share', '');
    return call(init?.method ?? 'GET', path, { headers: init?.headers as Record<string, string> });
  }) as typeof fetch;

  const { id, token } = await (await call('POST', '')).json();
  const bytes = (text: string) => new TextEncoder().encode(text);
  const shaOf = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
  const publish = async (text: string, manifest: Record<string, string>) =>
    (await (await call('PUT', `/${id}`, { token, body: JSON.stringify({ board: 'notes', canvas: { nodes: [{ id: 'a', type: 'text', x: 0, y: 0, width: 10, height: 10, text }], edges: [] }, manifest }) })).json()).rev;

  const [one, two] = [bytes('one'), bytes('two')];
  for (const blob of [one, two]) await call('PUT', `/${id}/blob/${shaOf(blob)}`, { token, body: blob });

  const rev = await publish('first', { 'a.png': shaOf(one) });
  const copy = { id, root: memoryFolder(), board: 'notes', rev, manifest: { 'a.png': shaOf(one) } };

  assert.equal(await refreshShare(copy), true);
  assert.deepEqual(fetched, [`GET /api/share/${id}`]);

  fetched.length = 0;
  await publish('second', { 'a.png': shaOf(one), 'b.png': shaOf(two) });
  assert.equal(await refreshShare(copy), true);
  assert.deepEqual(fetched, [`GET /api/share/${id}`, `GET /api/share/${id}/blob/${shaOf(two)}`]);
  assert.equal((await readBoard(copy.root, 'notes')).canvas.nodes[0].text, 'second');

  await call('DELETE', `/${id}`, { token });
  assert.equal(await refreshShare(copy), false);
});
