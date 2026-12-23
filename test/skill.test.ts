import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error a plain .mjs served to agents, without types
import { check, checkEdges, checkPlacement, groupContents, inlineImages, render, renderHtml, SHAPES as CHECKER_SHAPES } from '../public/skill/check.mjs';
import { SHAPES } from '../src/canvas/shapes.ts';
import { bundle } from '../scripts/skill.ts';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

test('an id that names no node or edge is reported', () => {
  const [missing] = check({ nodes: [node({ text: 'x' })] }, ['typo']);

  assert.deepEqual(missing.issues, ['no node or edge has this id']);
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

const box = (id: string, x: number, y: number, fields: Record<string, unknown> = {}) => ({ id, type: 'text', text: id, x, y, width: 100, height: 60, ...fields });
const edgeIssues = (canvas: Record<string, unknown>, id = 'e') => checkEdges(canvas).find((edge: { id: string }) => edge.id === id).issues as string[];

test('the checker draws the same built-in shapes as the board', () => {
  assert.deepEqual(CHECKER_SHAPES, SHAPES);
});

test('an edge through a node, or a label on one, is flagged; one around it is not', () => {
  const nodes = [box('a', 0, 0), box('b', 400, 0), box('m', 200, 0)];
  const edges = [{ id: 'e', fromNode: 'a', toNode: 'b', label: 'x' }];

  assert.ok(edgeIssues({ nodes, edges }).some((issue) => issue.startsWith('runs through node m')));
  assert.ok(edgeIssues({ nodes, edges }).some((issue) => issue.startsWith('label sits on node m')));
  assert.deepEqual(edgeIssues({ nodes: [box('a', 0, 0), box('b', 400, 0), box('m', 200, 200)], edges }), []);
});

test('two edges on one side share its midpoint until they are given offsets', () => {
  const nodes = [box('a', 0, 0), box('b', 400, -100), box('c', 400, 100)];
  const edges = [
    { id: 'e', fromNode: 'a', toNode: 'b', fromSide: 'right' },
    { id: 'f', fromNode: 'a', toNode: 'c', fromSide: 'right' },
  ];
  const offset = [{ ...edges[0], fromOffset: 0.25 }, { ...edges[1], fromOffset: 0.75 }];

  assert.ok(edgeIssues({ nodes, edges }).some((issue) => issue.includes('same point as f')));
  assert.deepEqual(edgeIssues({ nodes, edges: offset }), []);
});

test('labels on labels and arrows into a caption are flagged', () => {
  const nodes = [box('a', 0, 0), box('b', 400, 0), box('c', 0, 10), box('d', 400, 10), box('s', 200, 300, { verticalAlign: 'bottom', shape: 'star' })];
  const edges = [
    { id: 'e', fromNode: 'a', toNode: 'b', label: 'one' },
    { id: 'f', fromNode: 'c', toNode: 'd', label: 'two' },
    { id: 'g', fromNode: 'a', toNode: 's', toSide: 'bottom', route: 'square' },
  ];

  assert.ok(edgeIssues({ nodes, edges }).some((issue) => issue === "label overlaps edge f's label"));
  assert.ok(edgeIssues({ nodes, edges }, 'g').some((issue) => issue.includes('where its caption sits')));
});

test('overlapping nodes, a node across a group border and a node on a group label are flagged', () => {
  const group = { id: 'g', type: 'group', label: 'Group', x: 0, y: 0, width: 400, height: 200 };
  const flagged = (nodes: unknown[]) => Object.fromEntries(checkPlacement({ nodes }).map((node: { id: string; issues: string[] }) => [node.id, node.issues]));

  assert.deepEqual(flagged([group, box('a', 20, 20), box('b', 200, 20)]), {});
  assert.match(flagged([box('a', 0, 0), box('b', 50, 20)]).a[0], /overlaps node b/);
  assert.match(flagged([group, box('a', 350, 20)]).a[0], /straddles group g/);
  assert.match(flagged([group, box('a', 0, -50)]).a.at(-1), /covers group g/);
  assert.deepEqual(flagged([{ ...group, id: 'o', width: 600, height: 400 }, { ...group, x: 50, y: 80 }]), {});
});

test('the render page holds every node, shape and edge where the board puts them', () => {
  const page = renderHtml({ nodes: [box('a', 0, 0, { shape: 'gear' }), box('b', 400, 0)], edges: [{ id: 'e', fromNode: 'a', toNode: 'b', label: 'go', fromOffset: 0 }] });

  assert.ok(page.includes(`d="${SHAPES.gear}"`));
  assert.ok(page.includes('M100,0 C'));
  assert.ok(page.includes('>go</text>'));
});

test('a render with a broken Chrome keeps the page and still returns', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'quadro-test-'));
  const previous = process.env.CHROME_PATH;
  process.env.CHROME_PATH = join(dir, 'no-such-chrome');
  try {
    writeFileSync(join(dir, 'pic.png'), 'PNG');
    const image = { id: 'i', type: 'file', file: 'pic.png', x: 0, y: 0, width: 50, height: 50 };
    const problem = await render({ nodes: [box('a', 0, 0), image] }, join(dir, 'out.png'), dir);
    assert.match(problem, /could not draw the board/);
    assert.ok(readFileSync(join(dir, 'out.html'), 'utf8').includes(`href="data:image/png;base64,${btoa('PNG')}"`));
  } finally {
    if (previous === undefined) delete process.env.CHROME_PATH;
    else process.env.CHROME_PATH = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the render takes shape and alignment from the node, as the board does, and caps sides like core', () => {
  const theme = { styles: [{ name: 'cap', verticalAlign: 'bottom', sides: 6 }] };
  const page = renderHtml({ theme, nodes: [box('a', 0, 0, { style: 'cap' }), box('b', 200, 0, { sides: 20 })] });

  assert.ok(!page.includes('y="60" width="100" height="400"'));
  assert.equal(page.match(/d="M([^"]*)Z"/)?.[1].split(' ').length, 20);
});

test('a narrow caption still warns about a wide word; a drawing in any fence skips fit', () => {
  const [caption] = check({ nodes: [node({ text: 'Authentication', width: 60, verticalAlign: 'bottom' })] });
  const [drawing] = check({ nodes: [node({ text: '~~~mermaid\n' + 'flowchart LR\n  A --> B\n'.repeat(20) + '~~~', height: 40 })] });

  assert.ok(caption.issues.some((issue: string) => issue.startsWith('a word is wider')));
  assert.ok(!drawing.issues.some((issue: string) => issue.startsWith('text overflows')));
});

test('the browser module renders a crop, tags nodes by id, and resolves images against a base or keeps data: URLs', async () => {
  for (const file of ['board.mjs', 'markdown.mjs']) {
    const source = readFileSync(new URL(`../public/skill/${file}`, import.meta.url), 'utf8');
    assert.ok(!/^import(?! .* from '\.\/[\w.-]+\.mjs';$)|\bimport\(|\bprocess\./m.test(source), `${file} reaches past the skill folder`);
  }

  const group = { id: 'g', type: 'group', x: 0, y: 0, width: 400, height: 200 };
  const image = (id: string, x: number, file: string) => ({ id, type: 'file', file, x, y: 20, width: 50, height: 50 });
  const canvas = { nodes: [group, image('in', 20, 'my pic.png'), image('data', 100, 'data:image/png;base64,AA'), box('out', 900, 900)], edges: [{ id: 'e', fromNode: 'in', toNode: 'out' }] };
  const page = renderHtml(canvas, { folder: 'https://host/files', group: 'g' });

  assert.ok(page.includes('data-node-id="in"') && page.includes('data-node-id="g"'));
  assert.ok(!page.includes('data-node-id="out"') && !page.includes('marker-end'));
  assert.ok(page.includes('href="https://host/files/my%20pic.png"'));
  assert.ok(renderHtml({ nodes: [image('h', 0, 'fig#1.png')] }, 'https://host/files').includes('href="https://host/files/fig%231.png"'));
  assert.ok(page.includes('href="data:image/png;base64,AA"'));
  assert.ok(renderHtml(canvas, { nodes: ['out'] }).includes('viewBox="860 860 '));
  assert.deepEqual(groupContents(canvas, 'g'), ['g', 'in', 'data']);
  assert.equal(groupContents(canvas, 'in'), null);
});

test('text nodes draw their tables and charts, in the theme colours the page defines', () => {
  const text = '| a | b |\n|---|---|\n| 1 | 2 |\n\n```chart\nmonth, signups:bar\nJan, 3\n```';
  const page = renderHtml({ nodes: [node({ text, height: 300 })] });

  assert.ok(page.includes('<td>1</td>'));
  assert.ok(page.includes('<svg class="chart"') && page.includes('var(--slot-'));
  assert.ok(page.includes('--slot-0:#1a1b26;'));
});

test('the skill markdown bundle is the one `npm run skill` builds from src', async () => {
  const [built] = (await bundle(false)) as { output: { code: string }[] }[];

  assert.equal(readFileSync(new URL('../public/skill/markdown.mjs', import.meta.url), 'utf8'), built.output[0].code, 'run `npm run skill`');
});

test('inlineImages base64s what `read` hands back, past one chunk, and keeps the path when it hands back null', async () => {
  const big = Uint8Array.from({ length: 0x8000 + 3 }, (_, at) => at % 256);
  const image = (id: string, file: string) => ({ id, type: 'file', file, x: 0, y: 0, width: 1, height: 1 });
  const canvas = { nodes: [image('a', 'a.png'), image('b', 'gone.jpg'), image('c', 'broken.gif'), image('d', 'notes.md')] };
  const read = (file: string) => {
    if (file === 'broken.gif') throw new Error('unreadable');
    return file === 'a.png' ? Promise.resolve(big.buffer) : null;
  };
  const { nodes } = await inlineImages(canvas, read);

  assert.equal(nodes[0].file, `data:image/png;base64,${Buffer.from(big).toString('base64')}`);
  assert.deepEqual(nodes.slice(1), canvas.nodes.slice(1));
});

test('a mermaid node carries its colours for diagram.js, which is inlined only when a node needs it', () => {
  const canvas = { nodes: [node({ text: '```mermaid\nflowchart LR\n  A --> B\n```' })] };
  const page = renderHtml(canvas, { diagramScript: 'draw("</script>")' });

  assert.match(page, /<pre class="diagram" data-colors="\[&quot;#1a1b26&quot;/);
  assert.ok(page.includes('<script>draw("<\\/script>")</script>'));
  assert.ok(!renderHtml({ nodes: [node({ text: 'plain' })] }, { diagramScript: 'draw()' }).includes('draw()'));
});

test('theme colours reach the page and mermaid as full hex, short hex expanded and anything else gray', () => {
  const theme = { colors: ['#111', '#7aa2f7', 'red', '#414868', '#c0caf5'] };
  const page = renderHtml({ theme, nodes: [node({ text: '```mermaid\nflowchart LR\n  A --> B\n```' })] });

  assert.ok(page.includes('--slot-0:#111111;--slot-1:#7aa2f7;--slot-2:#808080;'));
  assert.ok(page.includes('data-colors="[&quot;#111111&quot;,&quot;#7aa2f7&quot;,&quot;#808080&quot;'));
});
