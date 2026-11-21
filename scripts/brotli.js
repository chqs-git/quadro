// Leaves a brotli-11 `.br` beside each js and wasm for functions/[[path]].js, and prints the sizes.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const dir = 'dist/assets';
let raw = 0, br = 0;
for (const name of readdirSync(dir).filter((n) => /\.(js|wasm|css)$/.test(n))) {
  const bytes = readFileSync(join(dir, name));
  const out = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
  if (!name.endsWith('.css')) writeFileSync(join(dir, `${name}.br`), out);
  raw += bytes.length;
  br += out.length;
  console.log(`${name.padEnd(40)} ${(bytes.length / 1024).toFixed(1).padStart(8)} kB  ${(out.length / 1024).toFixed(1).padStart(7)} kB br`);
}
console.log(`${'total'.padEnd(40)} ${(raw / 1024).toFixed(1).padStart(8)} kB  ${(br / 1024).toFixed(1).padStart(7)} kB br`);
