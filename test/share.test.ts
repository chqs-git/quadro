import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
