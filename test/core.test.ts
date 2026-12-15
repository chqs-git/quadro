import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadCoreSync, rev, format, validate, freshId, edgeEnds } from '../src/core.ts';
import type { Canvas } from '../src/canvas/types.ts';

const FIXTURES = '../extboard/crates/core/tests/fixtures';

loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));

const readFixture = (name: string): Canvas => JSON.parse(readFileSync(join(FIXTURES, name), 'utf8'));

function nativeRevs(): Record<string, string> {
  const output = execFileSync(
    'cargo',
    ['run', '--quiet', '--manifest-path', 'core-wasm/Cargo.toml', '--example', 'revs', FIXTURES],
    { encoding: 'utf8' },
  );

  return JSON.parse(output);
}

test('the wasm rev equals the native rev for every fixture', () => {
  const expected = nativeRevs();
  const fixtures = readdirSync(FIXTURES).filter((name) => name.endsWith('.canvas'));
  assert.ok(fixtures.length > 0);

  for (const name of fixtures) assert.equal(rev(readFixture(name)), expected[name], name);
});

test('a formatted fixture formats to itself', () => {
  const once = format(readFixture('kitchen-sink.canvas'));
  assert.equal(format(JSON.parse(once)), once);
});

test('a dangling edge fails validation', () => {
  const canvas: Canvas = { nodes: [], edges: [{ id: 'e', fromNode: 'a', toNode: 'b' }] };
  assert.equal(validate(canvas).length, 2);
});

test('a fresh id misses every id already taken', () => {
  const canvas = readFixture('kitchen-sink.canvas');
  const id = freshId(canvas);

  assert.match(id, /^[0-9a-f]{16}$/);
  assert.ok(!canvas.nodes.some((node) => node.id === id));
});

test('an edge offset slides its end along the side, and a bad one keeps the midpoint', () => {
  const [a, b] = [{ x: 0, y: 0, width: 100, height: 60 }, { x: 400, y: 0, width: 100, height: 60 }];

  assert.deepEqual(edgeEnds(a, 'right', b, 'left', { from: 0.25, to: 1 }), { from: { x: 100, y: 15, side: 'right' }, to: { x: 400, y: 60, side: 'left' } });
  assert.deepEqual(edgeEnds(a, 'top', b, undefined, { from: 2 }).from, { x: 50, y: 0, side: 'top' });
});
