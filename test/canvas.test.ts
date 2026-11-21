import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCoreSync, format, boardOfLink } from '../src/core.ts';
import { boardTree } from '../src/start/boardTree.ts';
import { placeNodes, removeElements, setEdgeLabel } from '../src/canvas/edits.ts';
import { enclosingGroups, joiningGroup, withDescendants } from '../src/canvas/groups.ts';
import { UndoHistory } from '../src/board/history.ts';
import type { Canvas, CanvasNode } from '../src/canvas/types.ts';

loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));

const kitchenSink = (): Canvas =>
  JSON.parse(readFileSync('../extboard/crates/core/tests/fixtures/kitchen-sink.canvas', 'utf8'));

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
});
