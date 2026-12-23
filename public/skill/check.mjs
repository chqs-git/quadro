#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, checkEdges, checkPlacement, groupContents, inlineImages, renderHtml } from './board.mjs';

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

// Mermaid's bundle, when it was downloaded beside this file; without it diagrams stay code.
const diagramScript = () => readBeside(dirname(fileURLToPath(import.meta.url)))('diagram.js')?.toString();

const readBeside = (folder) => (file) => {
  try {
    return readFileSync(resolvePath(folder, file));
  } catch {
    return null;
  }
};

// Draws the board with headless Chrome; without one, leaves the page beside the png to open by hand.
// `crop` is renderHtml's `group` and `nodes`, to draw part of the board.
export async function render(canvas, out, folder, crop = {}) {
  const page = renderHtml(await inlineImages(canvas, readBeside(folder)), { folder: pathToFileURL(folder).href, diagramScript: diagramScript(), ...crop });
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
    execFileSync(chrome, ['--headless=new', '--virtual-time-budget=15000', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${width},${height}`, `--screenshot=${resolvePath(out)}`, pathToFileURL(html).href], { stdio: 'ignore', timeout: 60_000 });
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
  const groupAt = args.indexOf('--group');
  const group = groupAt === -1 ? undefined : args.splice(groupAt, 2)[1];
  const [file, ...picked] = args;
  if (!file || (renderAt !== -1 && !out) || (groupAt !== -1 && !group)) {
    console.error('usage: node check.mjs board.canvas [id ...] [--group id] [--render out.png]');
    process.exit(2);
  }
  const canvas = JSON.parse(readFileSync(file, 'utf8'));
  const members = group === undefined ? [] : groupContents(canvas, group);
  if (!members) {
    console.error(`no group ${group} in ${file}`);
    process.exit(2);
  }
  const ids = [...picked, ...members];
  if (group !== undefined) console.log(`group ${group}: ${members.slice(1).join(' ') || 'empty'}`);
  if (out) {
    const problem = await render(canvas, out, dirname(resolvePath(file)), { group, nodes: picked.length > 0 ? picked : undefined });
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
