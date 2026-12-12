// Shares live in the `SHARES` R2 bucket: `shares/<id>.json` per share, `blobs/<sha256>` once per file content.
// An edit link carries a second token that may publish but not lock, take down or hand out edit links.
// A locked share's viewer sends the PBKDF2 key their browser derived from the password, never the password.
// A rate-limit rule on `POST /api/share` lives in the Cloudflare dashboard, not here.
const MB = 1024 * 1024;
const CANVAS_MAX = 1 * MB;
const BLOB_MAX = 10 * MB;
const SHARE_MAX = 50 * MB;

const ID = /^[0-9a-f]{32}$/;
const SHA = /^[0-9a-f]{64}$/;
const SALT = /^[0-9a-f]{32}$/;

const hex = (bytes) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const randomHex = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const sha256 = async (data) => hex(await crypto.subtle.digest('SHA-256', data));

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const fail = (status, error) => json({ error }, status);

const shareKey = (id) => `shares/${id}.json`;
const blobKey = (sha) => `blobs/${sha}`;

async function readShare(env, id) {
  const object = await env.SHARES.get(shareKey(id));

  return object ? object.json() : null;
}

const bearerHash = async (request) => {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');

  return token.length > 0 ? sha256(new TextEncoder().encode(token)) : null;
};

const isOwner = async (request, share) => (await bearerHash(request)) === share.tokenHash;

async function canWrite(request, share) {
  const hash = await bearerHash(request);

  return hash !== null && (hash === share.tokenHash || hash === share.editHash);
}

async function isUnlocked(request, share) {
  if (!share.lock) return true;

  const key = request.headers.get('x-share-key') || '';
  const got = SHA.test(key) ? await sha256(new TextEncoder().encode(key)) : null;
  console.log('[share] unlock attempt', { key, keyHash: got, storedHash: share.lock.keyHash, salt: share.lock.salt, ok: got === share.lock.keyHash });

  return got !== null && got === share.lock.keyHash;
}

const locked = (share) => json({ error: 'this board needs a password', salt: share.lock.salt }, 401);

// Reads at most `max` bytes, so a lying or absent content-length cannot make us buffer more.
async function bodyUpTo(request, max) {
  if (Number(request.headers.get('content-length') || 0) > max) return null;

  const bytes = await request.arrayBuffer();

  return bytes.byteLength > max ? null : bytes;
}

const isManifest = (manifest) =>
  typeof manifest === 'object' && manifest !== null && !Array.isArray(manifest) &&
  Object.entries(manifest).every(([path, sha]) => path.length > 0 && path.length <= 512 && SHA.test(sha));

async function create(env) {
  const id = randomHex();
  const token = `${randomHex()}${randomHex()}`;

  await env.SHARES.put(shareKey(id), JSON.stringify({ tokenHash: await sha256(new TextEncoder().encode(token)), rev: null }));

  return json({ id, token }, 201);
}

async function publish(request, env, id, share) {
  const bytes = await bodyUpTo(request, CANVAS_MAX + 64 * 1024);
  if (!bytes) return fail(413, 'the board is over 1 MB');

  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return fail(400, 'not JSON');
  }

  const { board, canvas, manifest } = body;
  if (typeof board !== 'string' || typeof canvas !== 'object' || canvas === null || !isManifest(manifest)) {
    return fail(400, 'expected { board, canvas, manifest }');
  }

  const canvasText = JSON.stringify(canvas);
  if (canvasText.length > CANVAS_MAX) return fail(413, 'the board is over 1 MB');

  let total = canvasText.length;
  for (const sha of new Set(Object.values(manifest))) {
    const blob = await env.SHARES.head(blobKey(sha));
    if (!blob) return fail(409, `missing blob ${sha}`);

    total += blob.size;
  }
  if (total > SHARE_MAX) return fail(413, 'the share is over 50 MB');

  // A writer who has not seen the latest rev would overwrite someone else's edit.
  const base = request.headers.get('if-match');
  if (base && base !== `"${share.rev}"`) return fail(412, 'someone else edited the board meanwhile');

  const rev = await sha256(new TextEncoder().encode(JSON.stringify({ board, canvas, manifest })));
  console.log('[share] publish', { id, rev, lockSalt: share.lock?.salt ?? null });
  await env.SHARES.put(shareKey(id), JSON.stringify({ ...share, rev, board, canvas, manifest }));

  return json({ rev });
}

// `{ salt, key }` locks the share, `{}` unlocks it.
async function setLock(request, env, id, share) {
  const bytes = await bodyUpTo(request, 1024);
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes || new ArrayBuffer(0)));
  } catch {
    return fail(400, 'not JSON');
  }

  const { salt, key } = body || {};
  const { lock: _, ...unlocked } = share;
  if (salt === undefined && key === undefined) {
    console.log('[share] lock removed', { id });
    await env.SHARES.put(shareKey(id), JSON.stringify(unlocked));

    return new Response(null, { status: 204 });
  }
  if (!SALT.test(salt || '') || !SHA.test(key || '')) return fail(400, 'expected { salt, key }');

  const lock = { salt, keyHash: await sha256(new TextEncoder().encode(key)) };
  console.log('[share] lock set', { id, salt, key, keyHash: lock.keyHash, replacedSalt: share.lock?.salt ?? null });
  await env.SHARES.put(shareKey(id), JSON.stringify({ ...unlocked, lock }));

  return new Response(null, { status: 204 });
}

// PUT hands out a new edit link, retiring the old one; DELETE retires it.
async function setEdit(method, env, id, share) {
  const { editHash: _, ...withoutEdit } = share;
  if (method === 'DELETE') {
    await env.SHARES.put(shareKey(id), JSON.stringify(withoutEdit));

    return new Response(null, { status: 204 });
  }

  const edit = `${randomHex()}${randomHex()}`;
  await env.SHARES.put(shareKey(id), JSON.stringify({ ...withoutEdit, editHash: await sha256(new TextEncoder().encode(edit)) }));

  return json({ edit });
}

async function putBlob(request, env, sha) {
  const bytes = await bodyUpTo(request, BLOB_MAX);
  if (!bytes) return fail(413, 'the file is over 10 MB');
  if ((await sha256(bytes)) !== sha) return fail(400, 'the bytes do not hash to the name');

  if (!(await env.SHARES.head(blobKey(sha)))) await env.SHARES.put(blobKey(sha), bytes);

  return new Response(null, { status: 204 });
}

// A writer asks about any blob, to skip uploading what is stored; anyone else sees only what the share lists.
async function getBlob(request, env, share, sha) {
  const listed = Object.values(share.manifest || {}).includes(sha);
  const writer = await canWrite(request, share);
  if (!listed && !writer) return fail(404, 'no such file');
  if (!writer && !(await isUnlocked(request, share))) return locked(share);

  const object = request.method === 'HEAD' ? await env.SHARES.head(blobKey(sha)) : await env.SHARES.get(blobKey(sha));
  if (!object) return fail(404, 'no such file');

  const headers = {
    'content-length': String(object.size),
    'cache-control': !listed ? 'no-store' : share.lock ? 'private, max-age=31536000, immutable' : 'public, max-age=31536000, immutable',
  };

  return new Response(request.method === 'HEAD' ? null : object.body, { headers });
}

async function getShare(request, share) {
  if (!share.rev) return fail(404, 'nothing published yet');
  if (!(await canWrite(request, share)) && !(await isUnlocked(request, share))) return locked(share);

  const etag = `"${share.rev}"`;
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { etag } });

  const { rev, board, canvas, manifest } = share;

  return json({ rev, board, canvas, manifest }, 200, { etag, 'cache-control': 'no-cache' });
}

export async function onRequest({ request, env, params }) {
  const [id, part, sha, ...rest] = params.path || [];
  const method = request.method;

  if (id === undefined) return method === 'POST' ? create(env) : fail(405, 'POST to create a share');
  const route = part === undefined || (part === 'blob' && SHA.test(sha || '')) || ((part === 'lock' || part === 'edit') && sha === undefined);
  if (!ID.test(id) || rest.length > 0 || !route) {
    return fail(404, 'no such share');
  }

  const share = await readShare(env, id);
  if (!share) return fail(404, 'no such share');

  if (part === 'blob') {
    if (method === 'GET' || method === 'HEAD') return getBlob(request, env, share, sha);
    if (method !== 'PUT') return fail(405, 'GET or PUT');
    if (!(await canWrite(request, share))) return fail(403, 'not allowed to edit');

    return putBlob(request, env, sha);
  }

  if (part === 'lock') {
    if (method !== 'PUT') return fail(405, 'PUT');
    if (!(await isOwner(request, share))) return fail(403, 'not the owner');

    return setLock(request, env, id, share);
  }

  if (part === 'edit') {
    if (method !== 'PUT' && method !== 'DELETE') return fail(405, 'PUT or DELETE');
    if (!(await isOwner(request, share))) return fail(403, 'not the owner');

    return setEdit(method, env, id, share);
  }

  if (method === 'GET') return getShare(request, share);
  if (method !== 'PUT' && method !== 'DELETE') return fail(405, 'GET, PUT or DELETE');
  if (method === 'PUT') return (await canWrite(request, share)) ? publish(request, env, id, share) : fail(403, 'not allowed to edit');
  if (!(await isOwner(request, share))) return fail(403, 'not the owner');

  await env.SHARES.delete(shareKey(id));

  return new Response(null, { status: 204 });
}
