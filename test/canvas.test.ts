import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCoreSync, format, boardOfLink } from '../src/core.ts';
import { boardTree } from '../src/start/boardTree.ts';
import { alignNodes, distributeNodes, placeNodes, removeElements, setEdgeLabel } from '../src/canvas/edits.ts';
import { emptiedGroups, enclosingGroups, joiningGroup, leavingGroup, scaledInside, withDescendants } from '../src/canvas/groups.ts';
import { UndoHistory } from '../src/board/history.ts';
import type { Canvas, CanvasNode } from '../src/canvas/types.ts';

loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));

const kitchenSink = (): Canvas =>
  JSON.parse(readFileSync('core/tests/fixtures/kitchen-sink.canvas', 'utf8'));

const box = (id: string, x: number, y: number, size: number, type: CanvasNode['type'] = 'text'): CanvasNode => ({
  id,
  type,
  x,
  y,
  width: size,
  height: size,
});

test('a move rewrites only the moved node and keeps every unknown key', () => {
  const before = kitchenSink();
  const moved = before.nodes[0];
  const after = placeNodes(before, new Map([[moved.id, { x: moved.x + 10.4, y: moved.y, width: moved.width, height: moved.height }]]));
  const formattedBefore = JSON.parse(format(before));
  const formattedAfter = JSON.parse(format(after));
  formattedBefore.nodes[0].x += 10;

  assert.deepEqual(formattedAfter, formattedBefore);
});

test('a placement that changes nothing returns the same document', () => {
  const canvas = kitchenSink();
  const node = canvas.nodes[1];

  assert.equal(placeNodes(canvas, new Map([[node.id, { ...node }]])), canvas);
});

test('removing a node takes its edges with it', () => {
  const canvas: Canvas = {
    nodes: [box('a', 0, 0, 10), box('b', 20, 0, 10)],
    edges: [{ id: 'e', fromNode: 'a', toNode: 'b' }],
  };
  assert.deepEqual(removeElements(canvas, new Set(['a']), new Set()).edges, []);
});

test('an emptied label leaves no key behind', () => {
  const canvas: Canvas = { nodes: [], edges: [{ id: 'e', fromNode: 'a', toNode: 'b', label: 'x' }] };
  assert.equal('label' in setEdgeLabel(canvas, 'e', '').edges[0], false);
});

test('a node belongs to the smallest group that wholly holds it', () => {
  const nodes = [box('outer', 0, 0, 100, 'group'), box('inner', 10, 10, 50, 'group'), box('leaf', 20, 20, 10), box('half', 90, 90, 20)];
  const parents = enclosingGroups(nodes);

  assert.equal(parents.get('inner'), 'outer');
  assert.equal(parents.get('leaf'), 'inner');
  assert.equal(parents.has('half'), false);
});

test('undo and redo walk the document stack', () => {
  const history = new UndoHistory();
  const first: Canvas = { nodes: [], edges: [] };
  const second: Canvas = { nodes: [box('a', 0, 0, 10)], edges: [] };
  history.record(first);

  assert.equal(history.undo(second), first);
  assert.equal(history.redo(first), second);
  assert.equal(history.redo(second), null);
});

test('deleting a group takes everything inside it, however deep', () => {
  const nodes = [box('outer', 0, 0, 100, 'group'), box('inner', 10, 10, 50, 'group'), box('leaf', 20, 20, 10), box('outside', 200, 0, 10)];
  assert.deepEqual([...withDescendants(nodes, new Set(['outer']))].sort(), ['inner', 'leaf', 'outer']);
});

test('a node dragged over a group it is not in yet names that group', () => {
  const group = box('group', 0, 0, 100, 'group');
  const before = [group, box('leaf', 200, 0, 10)];
  const hovering = [group, box('leaf', 20, 20, 10)];

  assert.equal(joiningGroup(hovering, new Set(['leaf']), enclosingGroups(before)), 'group');
  assert.equal(joiningGroup(hovering, new Set(['leaf']), enclosingGroups(hovering)), null);
});

test('an inner board hangs under its parent and leaves the top level', () => {
  const tree = boardTree([
    { id: 'untitled', parent: null },
    { id: 'untitled_inner test', parent: 'untitled' },
    { id: 'orphan', parent: 'gone' },
  ]);

  assert.deepEqual(tree, [
    { id: 'untitled', inner: [{ id: 'untitled_inner test', inner: [] }] },
    { id: 'orphan', inner: [] },
  ]);
});

test('a /s/ link names the board it opens', () => {
  assert.equal(boardOfLink('/s/untitled_inner%20test'), 'untitled_inner test');
  assert.equal(boardOfLink('https://jsoncanvas.org'), null);
  assert.equal(boardOfLink('https://example.com/100%'), null);
  assert.equal(boardOfLink('#/100%', 'http://localhost:5199'), null);
  assert.equal(boardOfLink('http://localhost:5199/#/B', 'http://localhost:5199'), 'B');
  assert.equal(boardOfLink('#/my%20board', 'http://localhost:5199'), 'my board');
  assert.equal(boardOfLink('http://elsewhere.test/#/B', 'http://localhost:5199'), null);
  assert.equal(boardOfLink('http://localhost:5199/?share=x#edit=y', 'http://localhost:5199'), null);
});

test('a style paints a node until the node says otherwise', async () => {
  const { styled, withStyle, lookSlot, withLookSlot } = await import('../src/canvas/style.ts');
  const styles = [{ name: 'ghost', color: '3', colorOpacity: 0 }];

  assert.deepEqual(styled({ id: 'a', style: 'ghost' }, styles), { color: '3', colorOpacity: 0, id: 'a', style: 'ghost' });
  assert.equal(styled({ style: 'ghost', color: '1' }, styles).color, '1');
  const withDefault: { name: string }[] = [...styles, { name: 'default', color: '6' } as { name: string }];
  assert.equal(styled({ id: 'b' } as { id: string; color?: string }, withDefault).color, '6');
  assert.equal(styled({ id: 'e' } as { id: string; color?: string }, withDefault, null).color, undefined);
  assert.deepEqual(withStyle({ id: 'a', color: '1', colorHex: '#fff', textColorOpacity: 40 }, 'ghost'), { id: 'a', style: 'ghost' });
  assert.equal(lookSlot(styles[0], 'color', 2), null);
  assert.deepEqual(withLookSlot(styles[0], 'color', 5), { name: 'ghost', color: '5' });
  assert.deepEqual(withLookSlot({ name: 'half', color: '1', colorOpacity: 40 }, 'color', 3), { name: 'half', color: '3', colorOpacity: 40 });
});

test('a node override shows through a style that paints nothing', async () => {
  const { styled, withOwnSlot } = await import('../src/canvas/style.ts');
  const styles = [{ name: 'ghost', colorOpacity: 0 }];
  const node: Record<string, unknown> = { id: 'a', style: 'ghost' };
  const tuned = withOwnSlot(node, styled(node, styles), 'color', 2, ['#000000', '#111111', '#222222'], 100);

  assert.deepEqual(styled(tuned, styles), { id: 'a', style: 'ghost', color: '2', colorHex: '#222222', colorOpacity: 100 });
  assert.equal(withOwnSlot(node, { colorTint: 20 }, 'color', 2, [], 100).colorTint, 100);
});

test('following links grows the trail and going back cuts it', async () => {
  const { walked } = await import('../src/start/spaces.ts');

  assert.deepEqual(walked(['a', 'b'], 'c'), ['a', 'b', 'c']);
  assert.deepEqual(walked(['a', 'b', 'c'], 'a'), ['a']);
});

test('boards with a group gather under it', async () => {
  const { groupOf, withGroup } = await import('../src/canvas/parent.ts');
  const { byGroup } = await import('../src/start/boardTree.ts');
  const work = withGroup({ nodes: [], edges: [], extboard: { parent: 'p' } }, 'work');

  assert.deepEqual(work.extboard, { parent: 'p', group: 'work' });
  assert.deepEqual(withGroup(work, null).extboard, { parent: 'p' });

  const grouped = byGroup([{ id: 'a', canvas: work }, { id: 'b', canvas: { nodes: [], edges: [] } }], (board) => groupOf(board.canvas));
  assert.deepEqual(grouped.map((group) => [group.name, group.boards.map((board) => board.id)]), [['work', ['a']]]);
});

test('aligning centres moves a group with what it holds', () => {
  const canvas: Canvas = { nodes: [box('g', 0, 0, 100, 'group'), box('in', 10, 10, 20), box('far', 300, 0, 20)], edges: [] };
  const after = alignNodes(canvas, new Set(['g', 'far']), 'x');
  const at = (id: string): number => after.nodes.find((node) => node.id === id)!.x;

  assert.equal(at('g') + 50, at('far') + 10);
  assert.equal(at('in') - at('g'), 10);
});

test('distributing leaves equal gaps and keeps the ends', () => {
  const canvas: Canvas = { nodes: [box('a', 0, 0, 10), box('b', 15, 0, 30), box('c', 100, 0, 10)], edges: [] };
  const xs = distributeNodes(canvas, new Set(['a', 'b', 'c']), 'x').nodes.map((node) => node.x);

  assert.deepEqual(xs, [0, 40, 100]);
});

test('spreading twice lands where spreading once did, even when the nodes overlap', () => {
  const ids = new Set(['a', 'b', 'c', 'd']);
  const canvas: Canvas = { nodes: [box('a', 116, 0, 11), box('b', 176, 0, 33), box('c', 134, 0, 189), box('d', 423, 0, 55)], edges: [] };
  const once = distributeNodes(canvas, ids, 'x');

  assert.deepEqual(distributeNodes(once, ids, 'x'), once);
});

test('a drag out of a group is leaving it, one into a nested group is not, and an emptied group is found', () => {
  const group = { id: 'g', type: 'group', x: 0, y: 0, width: 400, height: 400 } as const;
  const inner = { id: 'i', type: 'group', x: 200, y: 200, width: 150, height: 150 } as const;
  const node = { id: 'n', type: 'text', text: '', x: 20, y: 20, width: 50, height: 50 } as const;
  const parents = enclosingGroups([group, inner, node]);

  assert.equal(leavingGroup([group, inner, { ...node, x: 500 }], new Set(['n']), parents), 'g');
  assert.equal(leavingGroup([group, inner, { ...node, x: 250, y: 250 }], new Set(['n']), parents), null);
  assert.deepEqual(emptiedGroups([group, node], [group, { ...node, x: 500 }]), ['g']);
  assert.deepEqual(emptiedGroups([group], [group]), []);
});

test('a group scaled to twice its size takes what is inside along', () => {
  const scaled = scaledInside([{ id: 'n', x: 110, y: 120, width: 20, height: 30 }], { x: 100, y: 100, width: 100, height: 100 }, { x: 50, y: 100, width: 200, height: 100 });

  assert.deepEqual(scaled.get('n'), { x: 70, y: 120, width: 40, height: 30 });

  const shrunk = scaledInside([{ id: 'n', x: 0, y: 0, width: 20, height: 10 }], { x: 0, y: 0, width: 1000, height: 1000 }, { x: 0, y: 0, width: 20, height: 20 });
  assert.deepEqual(shrunk.get('n'), { x: 0, y: 0, width: 20, height: 10 });
});
