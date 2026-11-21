// Pages compresses on the fly at a low level; Trunk.toml's hook left a brotli-11
// `.br` beside each wasm and js, so hand that over untouched instead.
const TYPES = { wasm: 'application/wasm', js: 'text/javascript' };

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  const type = TYPES[url.pathname.split('.').pop()];
  if (!type || !(request.headers.get('accept-encoding') || '').includes('br')) return next();
  const br = await env.ASSETS.fetch(new Request(`${url.origin}${url.pathname}.br`));
  // A missing `.br` is not a 404 here: Pages falls back to index.html.
  if (!br.ok || (br.headers.get('content-type') || '').startsWith('text/html')) return next();
  return new Response(br.body, {
    encodeBody: 'manual',
    headers: {
      'content-type': type,
      'content-encoding': 'br',
      // Trunk hashes the names, so a file never changes under one.
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
}
