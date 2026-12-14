import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error a plain .mjs served to agents, without types
import { check } from '../public/skill/check.mjs';

const node = (fields: Record<string, unknown>) => ({ id: 'n', type: 'text', x: 0, y: 0, width: 200, height: 60, ...fields });

test('pale text on a pale fill fails contrast, theme text on the default fill passes', () => {
  const [pale] = check({ nodes: [node({ text: 'hi', color: '6' })] });
  const [plain] = check({ nodes: [node({ text: 'hi' })] });

  assert.ok(pale.contrast < 4.5 && pale.issues.some((issue: string) => issue.startsWith('contrast')));
  assert.ok(plain.contrast >= 4.5);
});

test('a long paragraph overflows a short node and asks for more height', () => {
  const [full] = check({ nodes: [node({ text: 'word '.repeat(80) })] });

  assert.ok(full.fill > 100);
  assert.ok(full.neededHeight > 60);
  assert.ok(full.issues.some((issue: string) => issue.startsWith('text overflows')));
});

test('only the ids asked for are checked', () => {
  const results = check({ nodes: [node({ id: 'a', text: 'x' }), node({ id: 'b', text: 'y' })] }, ['b']);

  assert.deepEqual(results.map((result: { id: string }) => result.id), ['b']);
});

test('a long unbroken word wraps to the lines it fills, without a false overflow', () => {
  const [url] = check({ nodes: [node({ text: 'x'.repeat(40), width: 264, height: 70 })] });

  assert.equal(url.neededHeight, 59);
  assert.ok(!url.issues.some((issue: string) => issue.startsWith('text overflows')));
});

test('a caption under a shape is neither overflowing nor mostly empty', () => {
  const [star] = check({ nodes: [node({ text: 'DB', shape: 'star', width: 200, height: 200, verticalAlign: 'bottom' })] });

  assert.deepEqual(star.issues, []);
});

test('wrapped code is not asked to widen, and an unreadable colour is flagged', () => {
  const [code] = check({ nodes: [node({ text: '```\n' + 'x'.repeat(30) + '\n```', height: 200 })] });
  const [bad] = check({ theme: { colors: ['#000', '#111', '#222', '#333', 'nope'] }, nodes: [node({ text: 'hi' })] });

  assert.ok(!code.issues.some((issue: string) => issue.includes('wider')));
  assert.ok(bad.issues.some((issue: string) => issue.includes('contrast is unknown')));
});

test('an id that names no text node is reported', () => {
  const [missing] = check({ nodes: [node({ text: 'x' })] }, ['typo']);

  assert.deepEqual(missing.issues, ['no text node has this id']);
});
