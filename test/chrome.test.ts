import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it';
import { loadCoreSync, boardOfLink, childOf, reparented, saveTheme, setTheme, themePanel, freshThemeName } from '../src/core.ts';
import { copyNodes, duplicateNodes, pasteNodes, removeElements, restack, spreadSide, setShape, setSides, ungroup } from '../src/canvas/edits.ts';
import { SHAPES, SQUARE, customPath, ignoredMarkup, keepShape, pathOf, pathProblem, savedShapes, shapeOf } from '../src/canvas/shapes.ts';
import { withAlign, withFontRole, withOutlineColor, withPaint, withStrokeWidth } from '../src/canvas/style.ts';
import { paint } from '../src/canvas/paint.ts';
import { alphaOf, clampHex, hexToHsva, hsvaToHex, withAlpha, dirty, fontOf, named, resized, withFont, withFontAdded, withoutFont } from '../src/canvas/palette.ts';
import { crumbs, doorText, mapFit, shownName } from '../src/start/spaces.ts';
import { fitted } from '../src/board/drop.ts';
import { refusal } from '../src/board/vars.ts';
import { stackOrder } from '../src/canvas/groups.ts';
import type { Canvas, CanvasNode } from '../src/canvas/types.ts';

loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));

const box = (id: string, x: number, y: number, size: number, type: CanvasNode['type'] = 'text'): CanvasNode => ({
  id,
  type,
  x,
  y,
  width: size,
  height: size,
  ...(type === 'text' ? { text: '' } : {}),
});

test('every default style is written as no key', () => {
  const node = box('a', 0, 0, 10);
  const styled = withAlign(withFontRole(withStrokeWidth(withOutlineColor(node, '3'), 3), 1), 'right');

  assert.deepEqual(
    { outlineColor: styled.outlineColor, strokeWidth: styled.strokeWidth, font: styled.font, textAlign: styled.textAlign },
    { outlineColor: '3', strokeWidth: 3, font: 'secondary', textAlign: 'right' },
  );
  assert.deepEqual(withAlign(withFontRole(withStrokeWidth(withOutlineColor(styled, undefined), 2), 0), 'left'), node);
});

test('a shape and a sides count replace each other, and no shape is no key', () => {
  const canvas: Canvas = { nodes: [box('a', 0, 0, 10)], edges: [] };
  const decision = setShape(setSides(canvas, 'a', 6), 'a', 'decision').nodes[0];

  assert.equal(shapeOf(decision), 'decision');
  assert.equal('sides' in decision, false);
  assert.equal('shape' in setSides({ ...canvas, nodes: [decision] }, 'a', 5).nodes[0], false);
  assert.deepEqual(setShape({ ...canvas, nodes: [decision] }, 'a', undefined).nodes[0], canvas.nodes[0]);
  assert.equal(shapeOf({ ...decision, shape: 'blob' }), undefined);
});

test('a custom shape is path data, or the paths of pasted svg markup', () => {
  assert.equal(customPath('  M0 0\n L10 0 5 8z '), 'M0 0 L10 0 5 8z');
  assert.equal(customPath('<svg viewBox="0 0 24 24"><path id="a" d="M1 1h2"/><path d="M4 4v2"/></svg>'), 'M1 1h2 M4 4v2');
  assert.equal(customPath('L1 1'), null);
  assert.equal(customPath('M0 0 <script>'), null);
  assert.equal(pathOf({ ...box('a', 0, 0, 10), shape: 'M0 0H1V1Z' }), 'M0 0H1V1Z');
  assert.equal(pathOf({ ...box('a', 0, 0, 10), shape: 'blob' }), undefined);
});

test('the path checker points at the first mistake', () => {
  for (const path of Object.values(SHAPES)) assert.equal(pathProblem(path), null, path);
  assert.equal(pathProblem('M0,0 l-1.5e2.5,3 4z'), null);
  assert.deepEqual(pathProblem('M0 0 L1 x'), { from: 8, to: 9, message: 'x is not a path command' });
  assert.deepEqual(pathProblem('M0 0 L1 Z'), { from: 5, to: 6, message: 'L takes 2 numbers at a time, not 1' });
  assert.deepEqual(pathProblem('L1 1'), { from: 0, to: 1, message: 'a path starts with M' });
  assert.deepEqual(pathProblem('M0 0 Z 1'), { from: 5, to: 6, message: 'Z takes no numbers' });
  assert.deepEqual(pathProblem('M0 0 # 1'), { from: 5, to: 6, message: '# is not part of a path' });
  assert.deepEqual(pathProblem('<svg><path d="M0 0 C1"/></svg>'), { from: 19, to: 20, message: 'C takes 6 numbers at a time, not 1' });
  assert.equal(pathProblem('<svg></svg>')?.message, 'no <path d="…"> in this svg');
  assert.equal(pathProblem('M2 2a1 1 0 011 1a5 5 0 1110 10'), null);
  assert.deepEqual(pathProblem('M2 2a1 1 0 2 1 1 1'), { from: 11, to: 12, message: 'an arc flag is 0 or 1' });
  assert.equal(customPath("<svg><path d = 'M0 0h10v10z'/></svg>"), 'M0 0h10v10z');
  assert.equal(ignoredMarkup('<svg><circle r="2"/><path transform="x" d="M0 0h1"/></svg>'), 'only paths are used, not circle, transform');
});

test('a redrawn built-in is stored by name, and the square as no key', () => {
  const canvas: Canvas = { nodes: [box('a', 0, 0, 10)], edges: [] };

  assert.equal(setShape(canvas, 'a', SHAPES.star).nodes[0].shape, 'star');
  assert.deepEqual(setShape(canvas, 'a', SQUARE).nodes[0], canvas.nodes[0]);
});

test('saved shapes merge with what another tab stored, without built-ins or repeats', () => {
  const store = new Map<string, string>([['quadro:shapes', JSON.stringify(['M0 0h1', 'M0 0h1', 'junk'])]]);
  const localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) };
  Object.assign(globalThis, { localStorage });

  assert.deepEqual(savedShapes(), ['M0 0h1']);
  assert.deepEqual(keepShape([], 'M0 0v1'), ['M0 0h1', 'M0 0v1']);
  assert.deepEqual(keepShape(['M0 0v1'], SHAPES.note), ['M0 0v1']);
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

test('four sides is no key, and the count is clamped to the circle', () => {
  const canvas: Canvas = { nodes: [box('a', 0, 0, 10)], edges: [] };

  assert.equal(setSides(canvas, 'a', 6).nodes[0].sides, 6);
  assert.equal(setSides(canvas, 'a', 99).nodes[0].sides, 10);
  assert.equal('sides' in setSides(setSides(canvas, 'a', 6), 'a', 4).nodes[0], false);
});

test('a restack moves only along the array, and an end is no edit', () => {
  const canvas: Canvas = { nodes: ['a', 'b', 'c'].map((id) => box(id, 0, 0, 10)), edges: [] };
  const order = (moved: Canvas): string => moved.nodes.map((node) => node.id).join('');

  assert.equal(order(restack(canvas, 'a', 'front')), 'bca');
  assert.equal(order(restack(canvas, 'c', 'behind')), 'acb');
  assert.equal(restack(canvas, 'a', 'back'), canvas);
});

test('a node is drawn at its document depth, groups under the rest', () => {
  const canvas: Canvas = { nodes: [box('a', 0, 0, 10), box('g', 100, 100, 50, 'group'), box('b', 0, 0, 10)], edges: [] };
  const depth = (moved: Canvas): string =>
    [...stackOrder(moved.nodes)]
      .sort(([, x], [, y]) => x - y)
      .map(([id]) => id)
      .join('');

  assert.equal(depth(canvas), 'gab');
  assert.equal(depth(restack(canvas, 'a', 'front')), 'gba');
});

test('a paste lands centred on the cursor under fresh ids, and junk pastes nothing', () => {
  const canvas: Canvas = { nodes: [box('a', 0, 0, 10)], edges: [] };
  const pasted = pasteNodes(canvas, JSON.stringify([box('a', 0, 0, 20), box('b', 40, 0, 20)]), { x: 100, y: 100 });

  assert.equal(pasted.ids.length, 2);
  assert.ok(!pasted.ids.includes('a'));
  assert.deepEqual(pasted.canvas.nodes.slice(1).map((node) => [node.x, node.y]), [[70, 90], [110, 90]]);
  assert.deepEqual(pasteNodes(canvas, 'plain words', { x: 0, y: 0 }).ids, []);
  assert.deepEqual(pasteNodes(canvas, JSON.stringify({ id: 'z', type: 'text', x: 0, y: 0, width: 1, height: 1 }), { x: 0, y: 0 }).ids, []);
});

test('a copy carries the edges between its nodes, and a paste or duplicate rewires them to the new ids', () => {
  const canvas: Canvas = {
    nodes: [box('a', 0, 0, 10), box('b', 40, 0, 10), box('c', 80, 0, 10)],
    edges: [{ id: 'ab', fromNode: 'a', toNode: 'b' }, { id: 'bc', fromNode: 'b', toNode: 'c' }],
  };
  const chosen = new Set(['a', 'b']);
  const pasted = pasteNodes(canvas, copyNodes(canvas, chosen), { x: 0, y: 100 });
  const duplicated = duplicateNodes(canvas, chosen);

  for (const added of [pasted, duplicated]) {
    const edge = added.canvas.edges[2];
    assert.equal(added.canvas.edges.length, 3);
    assert.deepEqual([edge.fromNode, edge.toNode], added.ids);
  }
});

test('a pasted edge to a node left out of the paste is dropped, not the whole paste', () => {
  const fragment = { nodes: [box('a', 0, 0, 10), box('b', 40, 0, 10)], edges: [{ id: 'ab', fromNode: 'a', toNode: 'b' }, { id: 'bc', fromNode: 'b', toNode: 'c' }] };
  const pasted = pasteNodes({ nodes: [], edges: [] }, JSON.stringify(fragment), { x: 0, y: 0 });

  assert.equal(pasted.ids.length, 2);
  assert.equal(pasted.canvas.edges.length, 1);
});

test('removing an edge closes up the ones left on that side', () => {
  const canvas: Canvas = {
    nodes: [box('hub', 0, 0, 10), box('l', -100, 100, 10), box('r', 100, 100, 10)],
    edges: [
      { id: 'l', fromNode: 'hub', fromSide: 'bottom', toNode: 'l', fromOffset: 0.33 },
      { id: 'r', fromNode: 'hub', fromSide: 'bottom', toNode: 'r', fromOffset: 0.67 },
    ],
  };

  assert.deepEqual(removeElements(canvas, new Set(), new Set(['l'])).edges, [{ id: 'r', fromNode: 'hub', fromSide: 'bottom', toNode: 'r' }]);
  assert.deepEqual(removeElements(canvas, new Set(['l']), new Set()).edges, [{ id: 'r', fromNode: 'hub', fromSide: 'bottom', toNode: 'r' }]);
});

test('edges pinned to one side spread evenly in the order their other ends lie', () => {
  const canvas: Canvas = {
    nodes: [box('hub', 0, 0, 10), box('right', 100, 100, 10), box('left', -100, 100, 10)],
    edges: [
      { id: 'r', fromNode: 'hub', fromSide: 'bottom', toNode: 'right', fromOffset: 0.9 },
      { id: 'l', fromNode: 'left', toNode: 'hub', toSide: 'bottom' },
    ],
  };
  const spread = spreadSide(canvas, 'hub', 'bottom').edges;

  assert.deepEqual([spread[0].fromOffset, spread[1].toOffset], [0.67, 0.33]);
  assert.equal('fromOffset' in spreadSide({ ...canvas, edges: [canvas.edges[0]] }, 'hub', 'bottom').edges[0], false);
});

test('pasted svg markup becomes a shape node holding only its path', () => {
  const canvas: Canvas = { nodes: [], edges: [] };
  const markup = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12" height="24px" width="24px" fill="#e3e3e3"><path d="M2,2H22V10H2Z"/></svg>';
  const pasted = pasteNodes(canvas, markup, { x: 0, y: 0 });

  assert.deepEqual(pasted.canvas.nodes.map(({ id: _id, ...node }) => node), [{ type: 'text', text: '', shape: 'M2,2H22V10H2Z', x: -80, y: -40, width: 160, height: 80 }]);
  assert.deepEqual(pasteNodes(canvas, '<svg><circle r="4"/></svg>', { x: 0, y: 0 }).ids, []);
});

test('leaving a group carries what is inside along and clears the wall', () => {
  const canvas: Canvas = {
    nodes: [box('group', 0, 0, 100, 'group'), box('inner', 10, 10, 30, 'group'), box('leaf', 15, 15, 5)],
    edges: [],
  };
  const out = ungroup(canvas, 'inner');
  const [inner, leaf] = [out.nodes[1], out.nodes[2]];

  assert.deepEqual([inner.x, inner.y], [-70, 10]);
  assert.deepEqual([leaf.x - inner.x, leaf.y - inner.y], [5, 5]);
});

test('a preset edit is unsaved, and a preset name cannot be saved over', () => {
  const canvas: Canvas = { nodes: [], edges: [] };
  const fresh = themePanel(canvas);
  assert.equal(named(fresh), 'preset');
  assert.equal(dirty(fresh), false);

  const edited = setTheme(canvas, { ...fresh.live, colors: fresh.live.colors.map((color, slot) => (slot === 1 ? '#000000' : color)) });
  assert.equal(dirty(themePanel(edited)), true);
  assert.equal(saveTheme(edited, themePanel(edited).live), null);

  const name = freshThemeName(edited, fresh.live.name);
  const saved = saveTheme(edited, { name, colors: themePanel(edited).live.colors });
  assert.ok(saved);
  assert.equal(named(themePanel(saved)), 'custom');
  assert.equal(dirty(themePanel(saved)), false);
});

test('a colour is stored as its position, and shows its hex on a theme without that position', () => {
  const twelve = Array.from({ length: 12 }, (_, at) => `#0000${String(at).padStart(2, '0')}`);
  const picked = withPaint({ id: 'a' }, 'color', '8', twelve);

  assert.deepEqual(picked, { id: 'a', color: '8', colorHex: '#000008' });
  assert.equal(paint(picked.color, 2, 12, picked.colorHex), 'var(--slot-8)');
  assert.equal(paint(picked.color, 2, 5, picked.colorHex), '#000008');
  assert.equal(paint('8', 2, 5), 'var(--slot-3)');
  assert.deepEqual(withPaint(picked, 'color', '#123456', twelve), { id: 'a', color: '#123456' });
  assert.deepEqual(withPaint(picked, 'color', undefined, twelve), { id: 'a' });
});

test('a palette grows by its last colour between five and twenty', () => {
  const five = { name: 'x', colors: ['#000000', '#111111', '#222222', '#333333', '#444444'] };

  assert.equal(resized(five, 1)?.colors.at(-1), '#444444');
  assert.equal(resized(five, -1), null);
  assert.equal(clampHex('#12zz34567'), '#1234567');
  assert.equal(clampHex('#12zz3456789'), '#12345678');
  assert.equal(withAlpha('#123456', 50), '#12345680');
  assert.equal(alphaOf(withAlpha('#12345680', 100)), 100);
  assert.equal(alphaOf('#12345680'), 50);
  for (const hex of ['#000000', '#ffffff', '#ff7070', '#12345680', '#00ff0000']) assert.equal(hsvaToHex(hexToHsva(hex)), hex);
  assert.equal(hsvaToHex({ hue: 120, saturation: 1, value: 1, alpha: 100 }), '#00ff00');
});

test('a dropped font goes back to the default with the roles that held it', () => {
  const fonts = withFont(withFont(withFontAdded({}, 'fonts/pixel.ttf'), 0, 'fonts/pixel.ttf'), 1, 'fonts/pixel.ttf');

  assert.equal(fontOf(fonts, 0), 'fonts/pixel.ttf');
  assert.equal(fontOf(withoutFont(fonts, 'fonts/pixel.ttf'), 0), 'JetBrains Mono');
  assert.equal(fontOf(withoutFont(fonts, 'fonts/pixel.ttf'), 1), null);
});

test('a deep path keeps its root and its last, each by its own name', () => {
  assert.deepEqual(crumbs(5), [0, null, 4]);
  assert.deepEqual(crumbs(3), [0, 1, 2]);
  assert.deepEqual(crumbs(2), [0, 1]);

  const path = ['home', 'home_notes', 'home_notes_a_b', 'kitchen'];
  assert.deepEqual(path.map((_, at) => shownName(path, at)), ['home', 'notes', 'a_b', 'kitchen']);
});

test('a door is its name linked, and the board reads the id back out whole', () => {
  const markdown = new MarkdownIt();
  const hrefOf = (text: string): string => String(markdown.parseInline(text, {})[0].children?.[0].attrGet('href') ?? '');

  assert.equal(doorText('a [b]', 'x_a [b]'), '[a \\[b\\]](</s/x_a [b]>)');
  for (const [name, id] of [['notes', 'home_notes'], ['a [b]', 'x_a [b]'], ['<odd>', 'x_<odd>']]) {
    assert.equal(boardOfLink(hrefOf(doorText(name, id))), id, name);
  }
});

test('an inner board starts in its parent theme, and a rename carries only its own children', () => {
  const parent: Canvas = { nodes: [box('a', 0, 0, 10)], edges: [], theme: 'dusk', vars: { a: 1 } };
  const child = childOf('trip', parent);

  assert.deepEqual([child.nodes, child.theme, child.vars], [[], 'dusk', undefined]);
  assert.equal((reparented(child, 'trip', 'tour')?.extboard as { parent: string }).parent, 'tour');
  assert.equal(reparented(child, 'other', 'tour'), null);
});

test('a map fits the board but never blows up a note or shrinks a huge board to dust', () => {
  const wide = mapFit([box('a', -500, 0, 1000)], 100);
  assert.ok(wide && Math.abs(wide(box('a', -500, 0, 1000)).width - 85) < 1e-6);

  const note = mapFit([box('a', 0, 0, 40)], 100);
  assert.equal(note?.(box('a', 0, 0, 40)).width, 10);
});

test('a drop keeps an image ratio', () => {
  assert.deepEqual(fitted({ width: 1280, height: 320 }), { width: 320, height: 80 });
  assert.deepEqual(fitted({ width: 10, height: 20 }), { width: 10, height: 20 });
});

test('only a plain json file is read for data', () => {
  assert.equal(refusal('monday.json'), null);
  assert.ok(refusal('../../.ssh/id_rsa'));
  assert.ok(refusal('notes.md'));
});
