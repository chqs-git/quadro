import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error a plain .mjs served to agents, without types
import { check, checkEdges } from '../public/skill/check.mjs';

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

test('contrast follows the style a node wears', () => {
  const theme = { styles: [{ name: 'pale', color: '6', textColor: '4' }] };
  const [styled] = check({ theme, nodes: [node({ text: 'hi', style: 'pale' })] });
  const [solid] = check({ nodes: [node({ text: 'hi', style: 'solid' })] });

  assert.ok(styled.contrast < 4.5);
  assert.ok(solid.contrast >= 4.5);

  const [accent] = check({ nodes: [node({ text: 'hi', style: 'accent 4' })] });
  assert.ok(accent.contrast >= 4.5);
});

test('a curved edge with no room to bend is told to go square', () => {
  const box = (id: string, x: number) => ({ id, type: 'text', x, y: 0, width: 100, height: 60 });
  const edge = (fields: Record<string, unknown>) => ({ id: 'e', fromNode: 'a', toNode: 'b', ...fields });
  const issuesOf = (fields: Record<string, unknown>) => checkEdges({ nodes: [box('a', 0), box('b', 400)], edges: [edge(fields)] })[0].issues;

  assert.match(issuesOf({ fromSide: 'top', toSide: 'top' })[0], /route/);
  assert.match(issuesOf({ fromSide: 'left', toSide: 'left' })[0], /route/);
  assert.match(issuesOf({ fromSide: 'left', toSide: 'right' })[0], /loops back/);
  assert.deepEqual(issuesOf({ fromSide: 'right', toSide: 'left' }), []);
  assert.deepEqual(issuesOf({}), []);
  assert.deepEqual(issuesOf({ fromSide: 'top', toSide: 'top', route: 'square' }), []);
});

test('an edge id is checked as an edge, not reported as a missing node', () => {
  const nodes = [node({ id: 'a', text: 'a', width: 60, height: 30 }), node({ id: 'b', text: 'b', x: 400, width: 60, height: 30 })];
  const canvas = { nodes, edges: [{ id: 'e', fromNode: 'a', toNode: 'b' }] };

  assert.deepEqual(check(canvas, ['e']), []);
  assert.deepEqual(checkEdges(canvas, ['e'])[0].issues, []);
});

test('styles are read as core reads them: a nameless one drops the list, a repeated name keeps the first', () => {
  const pale = { name: 'x', color: '6', textColor: '6' };
  const [fallback] = check({ theme: { styles: [{ color: '1' }, pale] }, nodes: [node({ text: 'hi', style: 'x' })] });
  const [first] = check({ theme: { styles: [{ name: 'x' }, pale] }, nodes: [node({ text: 'hi', style: 'x' })] });

  assert.ok(fallback.contrast >= 4.5);
  assert.ok(first.contrast >= 4.5);
});
