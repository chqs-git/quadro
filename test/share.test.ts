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

test('a locked share and its files open only with the key, and the owner can lift the lock', async () => {
  const { id, token } = await (await call('POST', '')).json();
  const image = new TextEncoder().encode('locked png');
  const sha = createHash('sha256').update(image).digest('hex');
  await call('PUT', `/${id}/blob/${sha}`, { token, body: image });
  await call('PUT', `/${id}`, { token, body: JSON.stringify({ board: 'notes', canvas: { nodes: [], edges: [] }, manifest: { 'a.png': sha } }) });

  const salt = '1'.repeat(32);
  const key = 'a'.repeat(64);
  const lock = JSON.stringify({ salt, key });
  assert.equal((await call('PUT', `/${id}/lock`, { body: lock })).status, 403);
  assert.equal((await call('PUT', `/${id}/lock`, { token, body: JSON.stringify({ salt, key: 'short' }) })).status, 400);
  assert.equal((await call('PUT', `/${id}/lock`, { token, body: lock })).status, 204);

  const refused = await call('GET', `/${id}`);
  assert.equal(refused.status, 401);
  assert.equal((await refused.json()).salt, salt);
  assert.equal((await call('GET', `/${id}`, { headers: { 'x-share-key': 'b'.repeat(64) } })).status, 401);
  assert.equal((await call('GET', `/${id}/blob/${sha}`)).status, 401);
  assert.equal((await call('GET', `/${id}`, { headers: { 'x-share-key': key } })).status, 200);
  const blob = await call('GET', `/${id}/blob/${sha}`, { headers: { 'x-share-key': key } });
  assert.match(blob.headers.get('cache-control')!, /^private/);
  assert.equal((await call('HEAD', `/${id}/blob/${sha}`, { token })).status, 200);

  await call('PUT', `/${id}`, { token, body: JSON.stringify({ board: 'notes', canvas: { nodes: [], edges: [] }, manifest: { 'a.png': sha } }) });
  assert.equal((await call('GET', `/${id}`)).status, 401);

  assert.equal((await call('PUT', `/${id}/lock`, { token, body: '{}' })).status, 204);
  assert.equal((await call('GET', `/${id}`)).status, 200);
});

test('an edit link publishes and reads past the lock, but cannot lock, take down or survive being retired', async () => {
  const { id, token } = await (await call('POST', '')).json();
  const board = (text: string) => JSON.stringify({ board: 'notes', canvas: { nodes: [{ text }], edges: [] }, manifest: {} });
  const { rev } = await (await call('PUT', `/${id}`, { token, body: board('one') })).json();
  await call('PUT', `/${id}/lock`, { token, body: JSON.stringify({ salt: '3'.repeat(32), key: 'e'.repeat(64) }) });

  assert.equal((await call('PUT', `/${id}/edit`)).status, 403);
  const { edit } = await (await call('PUT', `/${id}/edit`, { token })).json();

  assert.equal((await call('GET', `/${id}`, { token: edit })).status, 200);
  assert.equal((await call('PUT', `/${id}`, { token: edit, body: board('stale'), headers: { 'if-match': '"old"' } })).status, 412);
  const edited = await call('PUT', `/${id}`, { token: edit, body: board('two'), headers: { 'if-match': `"${rev}"` } });
  assert.equal(edited.status, 200);
  assert.equal((await call('PUT', `/${id}`, { token, body: board('three'), headers: { 'if-match': `"${rev}"` } })).status, 412);

  assert.equal((await call('PUT', `/${id}/lock`, { token: edit, body: '{}' })).status, 403);
  assert.equal((await call('PUT', `/${id}/edit`, { token: edit })).status, 403);
  assert.equal((await call('DELETE', `/${id}`, { token: edit })).status, 403);

  assert.equal((await call('DELETE', `/${id}/edit`, { token })).status, 204);
  assert.equal((await call('PUT', `/${id}`, { token: edit, body: board('four') })).status, 403);
  assert.equal((await call('GET', `/${id}`, { token: edit })).status, 401);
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
    removeEntry: async (name: string) => void (folders.delete(name) || files.delete(name)),
    entries: async function* () {
      yield* folders;
      for (const [name] of files) yield [name, { kind: 'file' }];
    },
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
  const copy = { id, root: memoryFolder(), board: 'notes', rev, manifest: { 'a.png': shaOf(one) }, key: null, edit: null };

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

test('a viewer keeps the key that opened a locked share, and forgets it once the password changes', async () => {
  loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));
  const { downloadShare, Locked } = await import('../src/storage/share.ts');

  const kept = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { storage: { getDirectory: async () => memoryFolder() } } });
  globalThis.fetch = (async (url: string, init?: RequestInit) =>
    call(init?.method ?? 'GET', url.replace('/api/share', ''), { headers: init?.headers as Record<string, string> })) as typeof fetch;

  const { id, token } = await (await call('POST', '')).json();
  await call('PUT', `/${id}`, { token, body: JSON.stringify({ board: 'notes', canvas: { nodes: [], edges: [] }, manifest: {} }) });
  const lock = (key: string) => call('PUT', `/${id}/lock`, { token, body: JSON.stringify({ salt: '2'.repeat(32), key }) });
  await lock('c'.repeat(64));

  await assert.rejects(downloadShare(id), Locked);
  await downloadShare(id, 'c'.repeat(64));
  assert.equal((await downloadShare(id)).board, 'notes');

  await lock('d'.repeat(64));
  await assert.rejects(downloadShare(id), Locked);
  assert.equal(kept.has(`quadro:share-key:${id}`), false);
});

test('deleting a board takes the boards inside it and leaves its neighbours', async () => {
  loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));
  const { createBoard, createInnerBoard, deleteBoard, listBoards } = await import('../src/storage/boards.ts');
  const root = memoryFolder();

  const parent = await createBoard(root);
  const neighbour = await createBoard(root);
  const child = await createInnerBoard(root, parent, 'child');
  const grandchild = await createInnerBoard(root, child, 'deeper');

  assert.deepEqual((await deleteBoard(root, parent)).sort(), [child, grandchild, parent].sort());
  assert.deepEqual(await listBoards(root), [neighbour]);
});
