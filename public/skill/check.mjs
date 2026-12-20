#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, checkEdges, checkPlacement, renderHtml } from './board.mjs';

export * from './board.mjs';

const CHROMES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const ON_PATH = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'chrome'];

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean);

  return CHROMES.find(existsSync) ?? ON_PATH.flatMap((name) => dirs.map((dir) => join(dir, name))).find(existsSync);
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' };

// Image nodes with their files as data: URLs, so the page shows them where file:// is blocked; a missing file keeps its path.
export function inlineImages(canvas, folder) {
  const inline = (node) => {
    const mime = MIME[/\.([a-z]+)$/i.exec(node.file ?? '')?.[1].toLowerCase()];
    if (node.type !== 'file' || !mime) return node;
    try {
      return { ...node, file: `data:${mime};base64,${readFileSync(resolvePath(folder, node.file)).toString('base64')}` };
    } catch {
      return node;
    }
  };

  return { ...canvas, nodes: (canvas.nodes ?? []).map(inline) };
}

// Draws the board with headless Chrome; without one, leaves the page beside the png to open by hand.
export function render(canvas, out, folder) {
  const page = renderHtml(inlineImages(canvas, folder), { folder: pathToFileURL(folder).href });
  const keepPage = (why) => {
    const kept = out.replace(/\.png$/i, '') + '.html';
    writeFileSync(kept, page);
    return `${why}: open ${kept} in a browser instead`;
  };
  const chrome = findChrome();
  if (!chrome) return keepPage('no Chrome, Chromium or Edge found (set CHROME_PATH)');

  const dir = mkdtempSync(join(tmpdir(), 'quadro-render-'));
  const html = join(dir, 'board.html');
  writeFileSync(html, page);
  const [, width, height] = /width="(\d+)" height="(\d+)"/.exec(page);
  try {
    execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${width},${height}`, `--screenshot=${resolvePath(out)}`, pathToFileURL(html).href], { stdio: 'ignore', timeout: 60_000 });
    return null;
  } catch (error) {
    return keepPage(`${chrome} could not draw the board (${error.code ?? error.signal ?? `exit ${error.status}`})`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const args = process.argv.slice(2);
  const renderAt = args.indexOf('--render');
  const out = renderAt === -1 ? null : args.splice(renderAt, 2)[1];
  const [file, ...ids] = args;
  if (!file || (renderAt !== -1 && !out)) {
    console.error('usage: node check.mjs board.canvas [id ...] [--render out.png]');
    process.exit(2);
  }
  const canvas = JSON.parse(readFileSync(file, 'utf8'));
  if (out) {
    const problem = render(canvas, out, dirname(resolvePath(file)));
    console.log(problem ?? `rendered ${out}`);
  }
  const results = check(canvas, ids);
  for (const result of results) {
    const flag = result.issues.length > 0 ? '✗' : '✓';
    console.log(`${flag} ${result.id} "${result.text}" contrast ${result.contrast}:1, ${result.fill}% full (${result.neededWidth}×${result.neededHeight} needed)`);
    for (const issue of result.issues) console.log(`    ${issue}`);
  }
  const placed = checkPlacement(canvas, ids);
  for (const node of placed) {
    console.log(`✗ node ${node.text}`);
    for (const issue of node.issues) console.log(`    ${issue}`);
  }
  const edges = checkEdges(canvas, ids);
  for (const edge of edges.filter((edge) => edge.issues.length > 0)) {
    console.log(`✗ edge ${edge.id} ${edge.fromNode} → ${edge.toNode}`);
    for (const issue of edge.issues) console.log(`    ${issue}`);
  }
  process.exit([...results, ...placed, ...edges].some((result) => result.issues.length > 0) ? 1 : 0);
}
