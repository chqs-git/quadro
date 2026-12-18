#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PRESETS = {
  'tokyo-night-dark': ['#1a1b26', '#7aa2f7', '#414868', '#f7768e', '#c0caf5', '#e0af68', '#bb9af7', '#9ece6a'],
  'tokyo-night-light': ['#e6e7ed', '#2959aa', '#c9cbd1', '#8c4351', '#212b42', '#5a3e8e', '#385f0d', '#b15c00'],
  EverForest: ['#171a1c', '#8da06e', '#363e43', '#494841', '#8da06e', '#52796f', '#84a98c', '#6a994e'],
  'dracula-dark': ['#282a36', '#bd93f9', '#44475a', '#ff79c6', '#f8f8f2', '#8be9fd', '#50fa7b', '#ff5555'],
};
const ALIASES = { '': 'tokyo-night-dark', dark: 'tokyo-night-dark', light: 'tokyo-night-light' };
const [BACKGROUND, SECONDARY, TEXT] = [0, 2, 4];
const MIN_CONTRAST = 4.5;

// The app's built-in shapes (src/canvas/shapes.ts); a test keeps the two equal.
export const SHAPES = {
  decision: 'M.5 0 1 .5 .5 1 0 .5Z',
  terminal: 'M.15 0H.85A.15 .5 0 0 1 .85 1H.15A.15 .5 0 0 1 .15 0Z',
  data: 'M.15 0H1L.85 1H0Z',
  document: 'M0 0H1V.85Q.75 .7 .5 .85T0 .85Z',
  database: 'M0 .12A.5 .12 0 0 1 1 .12V.88A.5 .12 0 0 1 0 .88Z M1 .12A.5 .12 0 0 1 0 .12',
  star: 'M.5 0 .612 .345 .976 .345 .682 .559 .794 .905 .5 .691 .206 .905 .318 .559 .024 .345 .388 .345Z',
  user: 'M.3 .22A.2 .2 0 1 1 .7 .22A.2 .2 0 1 1 .3 .22Z M0 1C0 .65 .2 .5 .5 .5S1 .65 1 1Z',
  note: 'M0 0H.8L1 .2V1H0Z M1 .2H.8V0',
  queue: 'M.12 0H.88A.12 .5 0 0 1 .88 1H.12A.12 .5 0 0 1 .12 0Z M.88 1A.12 .5 0 0 1 .88 0',
  topic: 'M0 0H1V1H0Z M.25 0V1 M.5 0V1 M.75 0V1',
  cloud: 'M.25 .9A.22 .22 0 0 1 .2 .47A.25 .25 0 0 1 .55 .25A.22 .22 0 0 1 .85 .45A.2 .2 0 0 1 .8 .9Z',
  gateway: 'M0 1V.4A.5 .4 0 0 1 1 .4V1H.7V.5A.2 .2 0 0 0 .3 .5V1Z',
  lock: 'M.1 .45H.9V1H.1Z M.25 .45V.3A.25 .25 0 0 1 .75 .3V.45H.63V.3A.13 .13 0 0 0 .37 .3V.45Z',
  gear: 'M.988 .393 .988 .607 .864 .61 .835 .679 .921 .77 .77 .921 .679 .835 .61 .864 .607 .988 .393 .988 .39 .864 .321 .835 .23 .921 .079 .77 .165 .679 .136 .61 .012 .607 .012 .393 .136 .39 .165 .321 .079 .23 .23 .079 .321 .165 .39 .136 .393 .012 .607 .012 .61 .136 .679 .165 .77 .079 .921 .23 .835 .321 .864 .39Z M.65 .5A.15 .15 0 0 0 .35 .5A.15 .15 0 0 0 .65 .5Z',
};

// The board's text box, from NodeFrame and Markdown.svelte: 14px JetBrains Mono, 4px 12px padding.
const BASE = 14;
const PAD_X = 12;
const PAD_Y = 4;
const ADVANCE = 0.6;
const LINE = 1.32;
const SPARSE = 0.3;

export function themeColors(canvas) {
  const theme = canvas.theme ?? {};
  if (Array.isArray(theme.colors) && theme.colors.length > 0) return theme.colors;
  const name = ALIASES[theme.name ?? ''] ?? theme.name;

  return PRESETS[name] ?? PRESETS['tokyo-night-dark'];
}

// Mirrors extboard core's default_styles: built from the palette, an accent style per accent slot.
const ACCENT_TINT = 20;

function defaultStyles(colors) {
  const accents = [3, ...colors.keys()].filter((slot, at) => slot < colors.length && (at === 0 || slot >= 5));

  return [
    { name: 'default' },
    { name: 'solid', color: '1', outlineColor: '1', textColor: '0' },
    { name: 'muted', color: '2', outlineColor: '2' },
    { name: 'transparent', colorOpacity: 0, outlineColorOpacity: 0 },
    ...accents.map((slot, nth) => ({ name: nth === 0 ? 'accent' : `accent ${nth + 1}`, color: String(slot), colorTint: ACCENT_TINT, outlineColor: String(slot) })),
  ];
}

// As core reads them: one style without a name and the whole list falls back; the first of a name wins.
export function themeStyles(canvas) {
  const styles = canvas.theme?.styles;
  if (!Array.isArray(styles) || !styles.every((style) => typeof style?.name === 'string')) return defaultStyles(themeColors(canvas));

  return styles.filter((style, at) => styles.findIndex((other) => other.name === style.name) === at);
}

// The node's own keys win over its style's.
export function styled(node, styles) {
  const { name: _name, ...look } = styles.find((style) => style.name === node.style) ?? {};

  return { ...look, ...node };
}

const rgba = (color) => {
  const hex = /^#[0-9a-f]{3}$/i.test(color) ? color.replace(/[0-9a-f]/gi, '$&$&') : color;
  if (!/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) return { r: NaN, g: NaN, b: NaN, a: 1 };
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

  return { r, g, b, a: hex.length === 9 ? Number.parseInt(hex.slice(7), 16) / 255 : 1 };
};

// Mirrors canvas/paint.ts: a position wraps the palette unless a stored hex covers it.
function resolve(colors, node, key, fallbackSlot) {
  const value = node[key];
  let hex = colors[fallbackSlot % colors.length];
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const stored = node[`${key}Hex`];
    hex = Number(value) >= colors.length && typeof stored === 'string' && /^#[0-9a-f]{6,8}$/i.test(stored) ? stored : colors[Number(value) % colors.length];
  } else if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) {
    hex = value;
  }
  const color = rgba(hex);
  const opacity = node[`${key}Opacity`];

  return typeof opacity === 'number' && opacity >= 0 && opacity < 100 ? { ...color, a: (color.a * opacity) / 100 } : color;
}

const over = (top, below) => ({
  r: top.r * top.a + below.r * (1 - top.a),
  g: top.g * top.a + below.g * (1 - top.a),
  b: top.b * top.a + below.b * (1 - top.a),
  a: 1,
});

const luminance = ({ r, g, b }) =>
  [r, g, b]
    .map((channel) => channel / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, at) => sum + c * [0.2126, 0.7152, 0.0722][at], 0);

export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return (light + 0.05) / (dark + 0.05);
}

// Mirrors paint.ts's tinted: `colorTint` percent of the fill over the background, keeping the fill's own alpha.
function fillOf(colors, node) {
  const fill = resolve(colors, node, 'color', SECONDARY);
  const tint = node.colorTint;
  if (typeof tint !== 'number' || tint < 0 || tint >= 100) return fill;

  return { ...over({ ...fill, a: tint / 100 }, rgba(colors[BACKGROUND])), a: fill.a };
}

export function nodeContrast(colors, node) {
  const board = rgba(colors[BACKGROUND]);
  const behind = node.verticalAlign === 'bottom' ? board : over(fillOf(colors, node), board);

  return contrast(over(resolve(colors, node, 'textColor', TEXT), behind), behind);
}

const HEADINGS = [
  { size: 2, margin: 0.67 },
  { size: 1.5, margin: 0.83 },
  { size: 1.17, margin: 1 },
  { size: 1, margin: 1.33 },
  { size: 0.83, margin: 1.67 },
  { size: 0.67, margin: 2.33 },
];

const plain = (line) =>
  line
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();

// Splits markdown into blocks of { text lines, px font size, margin em, indent px, pre }.
function blocks(markdown) {
  const found = [];
  let paragraph = null;
  let fence = null;
  for (const raw of markdown.split('\n')) {
    if (fence) {
      if (/^\s*```/.test(raw)) fence = null;
      else fence.lines.push(raw);
      continue;
    }
    if (/^\s*```/.test(raw)) {
      paragraph = null;
      fence = { lines: [], size: BASE, margin: 1, indent: 0, pre: true };
      found.push(fence);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(raw);
    const item = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    const quote = /^>\s?(.*)$/.exec(raw);
    if (raw.trim() === '') {
      paragraph = null;
    } else if (heading) {
      const style = HEADINGS[heading[1].length - 1];
      found.push({ lines: [plain(heading[2])], size: BASE * style.size, margin: style.margin, indent: 0 });
      paragraph = null;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(raw)) {
      found.push({ lines: [], size: BASE, margin: 0.5, indent: 0, rule: true });
      paragraph = null;
    } else if (item) {
      const indent = 40 * (1 + Math.floor(item[1].length / 2));
      paragraph = { lines: [plain(item[2])], size: BASE, margin: paragraph?.list ? 0 : 1, indent, list: true };
      found.push(paragraph);
    } else if (/^\s*\|/.test(raw)) {
      if (!/^\s*\|[\s:|-]+\|\s*$/.test(raw)) found.push({ lines: [plain(raw.replace(/\|/g, ' '))], size: BASE, margin: 0, indent: 6, extra: 5 });
      paragraph = null;
    } else if (paragraph && Boolean(quote) === Boolean(paragraph.quote)) {
      paragraph.lines[0] += ` ${plain(quote ? quote[1] : raw)}`;
    } else {
      paragraph = { lines: [plain(quote ? quote[1] : raw)], size: BASE, margin: 1, indent: quote ? 80 : 0, quote: Boolean(quote) };
      found.push(paragraph);
    }
  }

  return found;
}

// Greedy word wrap in a monospace font; a word longer than the line breaks anywhere, as overflow-wrap does.
function wrappedLines(text, perLine) {
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const need = used === 0 ? word.length : used + 1 + word.length;
    if (need <= perLine) {
      used = need;
    } else if (word.length <= perLine) {
      lines += used === 0 ? 0 : 1;
      used = word.length;
    } else {
      lines += Math.ceil(word.length / perLine) - (used === 0 ? 1 : 0);
      used = word.length % perLine || perLine;
    }
  }

  return lines;
}

export function textFit(node) {
  const width = node.width - 2 * PAD_X;
  let height = 2 * PAD_Y;
  let previousMargin = 0;
  let longestWord = 0;
  blocks(node.text ?? '').forEach((block, at) => {
    const margin = block.margin * block.size;
    height += at === 0 ? 0 : Math.max(previousMargin, margin);
    previousMargin = margin;
    if (block.rule) {
      height += 2;
      return;
    }
    const advance = block.size * ADVANCE;
    const perLine = Math.max(1, Math.floor((width - block.indent) / advance));
    for (const line of block.lines) {
      if (!block.pre) longestWord = Math.max(longestWord, ...line.split(/\s+/).map((word) => block.indent + word.length * advance));
      const count = block.pre ? Math.max(1, Math.ceil(line.length / perLine)) : wrappedLines(line, perLine);
      height += count * (block.size * LINE + (block.extra ?? 0));
    }
  });
  height += previousMargin;

  return {
    neededHeight: Math.ceil(height),
    neededWidth: Math.ceil(longestWord + 2 * PAD_X),
    fill: height / node.height,
  };
}

export function check(canvas, ids = []) {
  const colors = themeColors(canvas);
  const styles = themeStyles(canvas);
  const nodes = (canvas.nodes ?? []).filter((node) => ids.length === 0 || ids.includes(node.id));
  const edgeIds = new Set((canvas.edges ?? []).map((edge) => edge.id));
  const missing = ids
    .filter((id) => !edgeIds.has(id) && !nodes.some((node) => node.id === id))
    .map((id) => ({ id, text: '', contrast: NaN, fill: 0, neededWidth: 0, neededHeight: 0, issues: ['no node or edge has this id'] }));

  return nodes
    .filter((node) => node.type === 'text')
    .map((node) => {
      const ratio = nodeContrast(colors, styled(node, styles));
      const fit = textFit(node);
      const issues = [];
      const caption = node.verticalAlign === 'bottom';
      // A drawing scales to the node's width, so text fit says nothing about it.
      const drawing = /^\s*(?:```|~~~)\s*(?:mermaid|chart)\b/m.test(node.text ?? '');
      const unmeasured = caption || drawing;
      if (!Number.isFinite(ratio)) issues.push('a colour is not #rgb or #rrggbb, so contrast is unknown');
      if (ratio < MIN_CONTRAST) issues.push(`contrast ${ratio.toFixed(2)}:1 is under ${MIN_CONTRAST}:1, pick another style or change its colours in the theme`);
      if (fit.neededWidth > node.width && !drawing) issues.push(`a word is wider than the node: width to ${fit.neededWidth}`);
      if (fit.fill > 1 && !unmeasured) issues.push(`text overflows: height to ${fit.neededHeight} or width up`);
      if (fit.fill < SPARSE && !unmeasured && (node.text ?? '').trim()) issues.push(`mostly empty: height could be ${fit.neededHeight}`);

      return { id: node.id, text: (node.text ?? '').slice(0, 40).replace(/\n/g, ' '), contrast: Number(ratio.toFixed(2)), ...fit, fill: Math.round(fit.fill * 100), issues };
    })
    .concat(missing);
}

const centre = (node) => ({ x: node.x + node.width / 2, y: node.y + node.height / 2 });

// Whether leaving `node` from `side` heads toward `other` rather than back across `node`.
function faces(node, side, other) {
  const { x, y } = centre(other);

  return { top: y < node.y, bottom: y > node.y + node.height, left: x < node.x, right: x > node.x + node.width }[side] ?? true;
}

const SIDES = ['top', 'right', 'bottom', 'left'];
const DIRECTION = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

// Mirrors core's side_facing, integer centres included: half-extents normalise the offset, so tall neighbours join side to side.
export function sideFacing(from, to) {
  const half = (node) => ({ x: node.x + Math.trunc(node.width / 2), y: node.y + Math.trunc(node.height / 2) });
  const [dx, dy] = [half(to).x - half(from).x, half(to).y - half(from).y];
  const [hx, hy] = [(from.width + to.width) / 2, (from.height + to.height) / 2];
  if (Math.abs(dx / hx) >= Math.abs(dy / hy)) return dx >= 0 ? 'right' : 'left';

  return dy >= 0 ? 'bottom' : 'top';
}

// A point on `side`, `offset` of the way from its top or left end; the midpoint without one.
export function anchor(node, side, offset) {
  const along = typeof offset === 'number' && offset >= 0 && offset <= 1 ? offset : 0.5;
  const [x, y] = [node.x + node.width * along, node.y + node.height * along];

  return { top: { x, y: node.y }, bottom: { x, y: node.y + node.height }, left: { x: node.x, y }, right: { x: node.x + node.width, y } }[side];
}

const controlOffset = (distance) => (distance >= 0 ? 0.5 * distance : 0.25 * 25 * Math.sqrt(-distance));

function control(end, other) {
  const { x, y } = end;

  return {
    left: { x: x - controlOffset(x - other.x), y },
    right: { x: x + controlOffset(other.x - x), y },
    top: { x, y: y - controlOffset(y - other.y) },
    bottom: { x, y: y + controlOffset(other.y - y) },
  }[end.side];
}

// xyflow's getBezierPath: each control point sits half the gap out from its side, the label at t = 0.5.
function bezier(from, to) {
  const [a, b] = [control(from, to), control(to, from)];
  const at = (t) => {
    const u = 1 - t;
    const weights = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
    const point = (axis) => [from, a, b, to].reduce((sum, p, i) => sum + p[axis] * weights[i], 0);

    return { x: point('x'), y: point('y') };
  };

  return {
    points: Array.from({ length: 33 }, (_, i) => at(i / 32)),
    label: at(0.5),
    d: `M${from.x},${from.y} C${a.x},${a.y} ${b.x},${b.y} ${to.x},${to.y}`,
  };
}

const STEP_GAP = 20;
const shift = (point, by) => ({ x: point.x + by.x, y: point.y + by.y });

// xyflow's getPoints for getSmoothStepPath (offset 20, step at the middle), without the rounded corners.
function square(from, to) {
  const [sd, td] = [DIRECTION[from.side], DIRECTION[to.side]];
  const sg = shift(from, { x: sd.x * STEP_GAP, y: sd.y * STEP_GAP });
  const tg = shift(to, { x: td.x * STEP_GAP, y: td.y * STEP_GAP });
  const axis = from.side === 'left' || from.side === 'right' ? 'x' : 'y';
  const cross = axis === 'x' ? 'y' : 'x';
  const current = sg[axis] < tg[axis] ? 1 : -1;
  const sourceGap = { x: 0, y: 0 };
  const targetGap = { x: 0, y: 0 };
  let points;
  let label;
  if (sd[axis] * td[axis] === -1) {
    label = { x: (sg.x + tg.x) / 2, y: (sg.y + tg.y) / 2 };
    const vertical = [{ x: label.x, y: sg.y }, { x: label.x, y: tg.y }];
    const horizontal = [{ x: sg.x, y: label.y }, { x: tg.x, y: label.y }];
    points = (sd[axis] === current) === (axis === 'x') ? vertical : horizontal;
  } else {
    const sourceTarget = [{ x: sg.x, y: tg.y }];
    const targetSource = [{ x: tg.x, y: sg.y }];
    points = (sd[axis] === current) === (axis === 'x') ? targetSource : sourceTarget;
    if (from.side === to.side) {
      const diff = Math.abs(from[axis] - to[axis]);
      const gap = Math.min(STEP_GAP - 1, STEP_GAP - diff);
      if (diff <= STEP_GAP && sd[axis] === current) sourceGap[axis] = (sg[axis] > from[axis] ? -1 : 1) * gap;
      else if (diff <= STEP_GAP) targetGap[axis] = (tg[axis] > to[axis] ? -1 : 1) * gap;
    } else {
      const same = sd[axis] === td[cross];
      const [above, below] = [sg[cross] > tg[cross], sg[cross] < tg[cross]];
      const flip = sd[axis] === 1 ? (!same && above) || (same && below) : (!same && below) || (same && above);
      if (flip) points = axis === 'x' ? sourceTarget : targetSource;
    }
    const [sp, tp, [corner]] = [shift(sg, sourceGap), shift(tg, targetGap), points];
    const wide = Math.max(Math.abs(sp.x - corner.x), Math.abs(tp.x - corner.x)) >= Math.max(Math.abs(sp.y - corner.y), Math.abs(tp.y - corner.y));
    label = wide ? { x: (sp.x + tp.x) / 2, y: corner.y } : { x: corner.x, y: (sp.y + tp.y) / 2 };
  }
  const path = [from, shift(sg, sourceGap), ...points, shift(tg, targetGap), to];

  return { points: path, label, d: `M${path.map((p) => `${p.x},${p.y}`).join(' L')}` };
}

// Where an edge runs and where its label sits, as the board draws it.
export function edgeGeometry(edge, from, to) {
  const fromSide = SIDES.includes(edge.fromSide) ? edge.fromSide : sideFacing(from, to);
  const toSide = SIDES.includes(edge.toSide) ? edge.toSide : sideFacing(to, from);
  const ends = { from: { ...anchor(from, fromSide, edge.fromOffset), side: fromSide }, to: { ...anchor(to, toSide, edge.toOffset), side: toSide } };

  return { ...ends, ...(edge.route === 'square' ? square(ends.from, ends.to) : bezier(ends.from, ends.to)) };
}

// CanvasEdge's .label (12px UI sans, 2px 6px padding) and GroupNode's (20px, above the top-left corner, 4px under it).
const EDGE_LABEL = { size: 12, padX: 6, padY: 2 };
const GROUP_LABEL = { size: 20, gap: 4, minWidth: 80 };
const UI_LINE = 1.2;

export function edgeLabelBox(text, at) {
  const width = text.length * EDGE_LABEL.size * ADVANCE + 2 * EDGE_LABEL.padX;
  const height = EDGE_LABEL.size * UI_LINE + 2 * EDGE_LABEL.padY;

  return { x: at.x - width / 2, y: at.y - height / 2, width, height };
}

export function groupLabelBox(group) {
  const height = GROUP_LABEL.size * UI_LINE + GROUP_LABEL.gap;

  return { x: group.x, y: group.y - height, width: Math.max(GROUP_LABEL.minWidth, (group.label ?? '').length * GROUP_LABEL.size * ADVANCE), height };
}

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const contains = (outer, inner) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
const inset = (rect, by) => ({ x: rect.x + by, y: rect.y + by, width: rect.width - 2 * by, height: rect.height - 2 * by });

// Liang–Barsky: whether segment a→b enters the rect.
function segmentHits(a, b, rect) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  let [enter, leave] = [0, 1];
  for (const [p, q] of [[-dx, a.x - rect.x], [dx, rect.x + rect.width - a.x], [-dy, a.y - rect.y], [dy, rect.y + rect.height - a.y]]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) enter = Math.max(enter, t);
    else leave = Math.min(leave, t);
    if (enter > leave) return false;
  }

  return true;
}

const pathHits = (points, rect) => points.slice(1).some((point, at) => segmentHits(points[at], point, rect));
const named = (node) => `${node.id}${node.text || node.label ? ` "${(node.text || node.label).slice(0, 30).replace(/\n/g, ' ')}"` : ''}`;
const solid = (node) => node.type !== 'group';
const captioned = (node) => node.type === 'text' && node.verticalAlign === 'bottom' && (node.text ?? '').trim() !== '';
// A caption hangs under its node, so it takes room there too.
const footprint = (node) => (captioned(node) ? { ...node, height: node.height + textFit(node).neededHeight } : node);

// Lines and labels: a curve that can't bend, a line through a node, a label on a node or another label, ends sharing one point.
export function checkEdges(canvas, ids = []) {
  const all = canvas.nodes ?? [];
  const nodes = new Map(all.map((node) => [node.id, node]));
  const drawn = (canvas.edges ?? []).map((edge) => {
    const [from, to] = [nodes.get(edge.fromNode), nodes.get(edge.toNode)];
    const geometry = from && to ? edgeGeometry(edge, from, to) : null;
    const label = geometry && edge.label ? edgeLabelBox(edge.label, geometry.label) : null;

    return { edge, from, to, geometry, label };
  });
  const groupLabels = all.filter((node) => node.type === 'group' && node.label).map((group) => ({ group, box: groupLabelBox(group) }));
  const anchors = new Map();
  for (const { edge, geometry } of drawn.filter((line) => line.geometry)) {
    for (const [node, end] of [[edge.fromNode, geometry.from], [edge.toNode, geometry.to]]) {
      const key = `${node} ${end.side} ${Math.round(end.x)} ${Math.round(end.y)}`;
      anchors.set(key, [...(anchors.get(key) ?? []), edge.id]);
    }
  }

  return drawn
    .filter(({ edge }) => ids.length === 0 || ids.includes(edge.id) || ids.includes(edge.fromNode) || ids.includes(edge.toNode))
    .map(({ edge, from, to, geometry, label }) => {
      const issues = [];
      if (!from || !to) return { id: edge.id, fromNode: edge.fromNode, toNode: edge.toNode, issues: ['an end names no node'] };
      if (edge.route !== 'square') {
        if (edge.fromSide && edge.fromSide === edge.toSide) issues.push(`both ends on the ${edge.fromSide} side flatten the curve: set "route": "square"`);
        else if ((edge.fromSide && !faces(from, edge.fromSide, to)) || (edge.toSide && !faces(to, edge.toSide, from)))
          issues.push('an end leaves its node facing away from the other, so the curve loops back: set "route": "square" or pick sides that face each other');
      }
      for (const node of all.filter((node) => solid(node) && node !== from && node !== to)) {
        if (pathHits(geometry.points, inset(footprint(node), 2))) issues.push(`runs through node ${named(node)}: move it, pick other sides, or set "route": "square"`);
      }
      if (label) {
        for (const node of all.filter(solid)) if (overlaps(label, footprint(node))) issues.push(`label sits on node ${named(node)}`);
        for (const other of drawn) if (other.label && other.edge !== edge && overlaps(label, other.label)) issues.push(`label overlaps edge ${other.edge.id}'s label`);
        for (const { group, box } of groupLabels) if (overlaps(label, box)) issues.push(`label overlaps group ${named(group)}'s label`);
      }
      for (const [node, end] of [[from, geometry.from], [to, geometry.to]]) {
        if (captioned(node) && end.side === 'bottom') issues.push(`meets ${named(node)} on its bottom, where its caption sits: pick another side`);
      }
      for (const [node, end, key] of [[edge.fromNode, geometry.from, 'fromOffset'], [edge.toNode, geometry.to, 'toOffset']]) {
        const sharing = anchors.get(`${node} ${end.side} ${Math.round(end.x)} ${Math.round(end.y)}`).filter((id) => id !== edge.id);
        if (sharing.length > 0) issues.push(`meets ${node}'s ${end.side} side at the same point as ${sharing.join(', ')}: give each a different "${key}" (0–1 along the side)`);
      }

      return { id: edge.id, fromNode: edge.fromNode, toNode: edge.toNode, issues };
    });
}

// Nodes on nodes, nodes half in a group, nodes under a group's label.
export function checkPlacement(canvas, ids = []) {
  const all = canvas.nodes ?? [];
  const groups = all.filter((node) => node.type === 'group');

  return all
    .filter((node) => ids.length === 0 || ids.includes(node.id) || (node.type === 'group' && all.some((other) => ids.includes(other.id) && overlaps(node, other))))
    .map((node) => {
      const issues = [];
      if (solid(node)) for (const other of all) if (other !== node && solid(other) && overlaps(footprint(node), footprint(other))) issues.push(`overlaps node ${named(other)}`);
      for (const group of groups) {
        if (group !== node && overlaps(inset(footprint(node), 2), group) && !contains(group, inset(footprint(node), 2)) && !contains(node, group)) issues.push(`straddles group ${named(group)}'s border: move it fully inside or outside`);
        if (group !== node && group.label && !contains(node, group) && overlaps(footprint(node), groupLabelBox(group))) issues.push(`covers group ${named(group)}'s label, which sits ${Math.ceil(groupLabelBox(group).height)}px above the group`);
      }

      return { id: node.id, text: named(node), issues };
    })
    .filter((result) => result.issues.length > 0);
}

const css = ({ r, g, b, a }) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+a.toFixed(3)})`;
const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif)$/i;
const STROKE_PX = [1, 2, 4];
// Core's sides_polygon clamps here; more sides would read as a circle anyway.
const CIRCLE_SIDES = 10;

function nodeOutline(node) {
  if (typeof node.shape === 'string' && SHAPES[node.shape]) return SHAPES[node.shape];
  if (typeof node.shape === 'string' && /^\s*[Mm]/.test(node.shape)) return node.shape;
  if (typeof node.sides !== 'number' || node.sides < 3 || node.sides === 4) return null;
  const sides = Math.min(CIRCLE_SIDES, Math.round(node.sides));
  const turn = (2 * Math.PI) / sides;
  const start = Math.PI / 2 + (sides % 2 === 0 ? turn / 2 : 0);

  return `M${Array.from({ length: sides }, (_, i) => `${Math.cos(start + turn * i).toFixed(4)} ${(-Math.sin(start + turn * i)).toFixed(4)}`).join(' ')}Z`;
}

function markdownHtml(text) {
  return text
    .split('\n')
    .map((line) => {
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) return `<b style="font-size:${HEADINGS[heading[1].length - 1].size}em">${escape(plain(heading[2]))}</b>`;

      return escape(line.replace(/^\s*[-*+]\s+/, '• ').replace(/[*_`]/g, ''));
    })
    .join('\n');
}

const edgeLook = (edge, styles) => {
  const look = styled(edge, styles);

  return { look, key: edge.color === undefined && look.outlineColor !== undefined ? 'outlineColor' : 'color' };
};

// A standalone page that draws the board: close to the app's look, exact in where things sit.
export function renderHtml(canvas, folder = '.') {
  const colors = themeColors(canvas);
  const styles = themeStyles(canvas);
  const all = canvas.nodes ?? [];
  const nodes = new Map(all.map((node) => [node.id, node]));
  const lines = (canvas.edges ?? []).flatMap((edge) => {
    const [from, to] = [nodes.get(edge.fromNode), nodes.get(edge.toNode)];
    return from && to ? [{ edge, geometry: edgeGeometry(edge, from, to) }] : [];
  });
  const boxes = [
    ...all,
    ...all.filter((node) => node.type === 'group' && node.label).map(groupLabelBox),
    ...lines.flatMap(({ edge, geometry }) => [...geometry.points.map((p) => ({ ...p, width: 0, height: 0 })), ...(edge.label ? [edgeLabelBox(edge.label, geometry.label)] : [])]),
  ];
  const margin = 40;
  const [left, top] = [Math.min(0, ...boxes.map((b) => b.x)) - margin, Math.min(0, ...boxes.map((b) => b.y)) - margin];
  const width = Math.max(1, ...boxes.map((b) => b.x + b.width)) + margin - left;
  const height = Math.max(1, ...boxes.map((b) => b.y + b.height)) + margin - top;
  const scale = Math.min(1, 4000 / Math.max(width, height));
  const background = rgba(colors[BACKGROUND]);
  const ordered = [...all.filter((node) => node.type === 'group'), ...all.filter(solid)];

  const drawnNodes = ordered.map((node) => {
    // As NodeFrame: only colours come from the style; shape, stroke and alignment are the node's own.
    const look = styled(node, styles);
    const group = node.type === 'group';
    const fill = group ? { ...fillOf(colors, look), a: fillOf(colors, look).a * 0.15 } : fillOf(colors, look);
    const outline = resolve(colors, look, 'outlineColor', 1);
    const stroke = STROKE_PX[[1, 2, 3].indexOf(node.strokeWidth) === -1 ? 1 : node.strokeWidth - 1];
    const dash = { dashed: '8 6', dotted: '2 4' }[node.lineStyle] ?? '';
    const paint = `fill="${css(fill)}" stroke="${css(outline)}" stroke-width="${stroke}" stroke-dasharray="${dash}"`;
    const path = nodeOutline(node);
    const shape = path
      ? `<path data-fit="${node.x} ${node.y} ${node.width} ${node.height}" d="${escape(path)}" ${paint} vector-effect="non-scaling-stroke"/>`
      : `<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${group ? 8 : 4}" ${paint}/>`;
    if (group) {
      const label = node.label ? `<text x="${node.x}" y="${node.y - GROUP_LABEL.gap}" font-size="${GROUP_LABEL.size}" fill="${css(rgba(colors[TEXT]))}">${escape(node.label)}</text>` : '';
      return shape + label;
    }
    if (node.type === 'file' && IMAGE.test(node.file ?? '')) {
      return `<image href="${pathToFileURL(resolvePath(folder, node.file))}" x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}"/>`;
    }
    const ink = css(over(resolve(colors, look, 'textColor', TEXT), background));
    const caption = node.verticalAlign === 'bottom';
    const justify = { center: 'center', bottom: 'flex-start' }[node.verticalAlign] ?? 'flex-start';
    const text = node.type === 'text' ? markdownHtml(node.text ?? '') : escape(node.file ?? node.url ?? '');
    const y = caption ? node.y + node.height : node.y;

    return `${shape}<foreignObject x="${node.x}" y="${y}" width="${node.width}" height="${caption ? 400 : node.height}"><div xmlns="http://www.w3.org/1999/xhtml" class="text" style="color:${ink};text-align:${node.textAlign ?? 'left'};justify-content:${justify}">${text}</div></foreignObject>`;
  });

  const drawnEdges = lines.map(({ edge, geometry }, at) => {
    const { look, key } = edgeLook(edge, styles);
    const color = css(resolve(colors, look, key, TEXT));
    const width = 2 * [0.5, 1, 2][[1, 2, 3].indexOf(look.strokeWidth) === -1 ? 1 : look.strokeWidth - 1];
    const dash = { dashed: '8 6', dotted: '2 4' }[look.lineStyle] ?? '';
    const marker = `<marker id="m${at}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="${color}"/></marker>`;
    const ends = `${edge.toEnd === 'none' ? '' : ` marker-end="url(#m${at})"`}${edge.fromEnd === 'arrow' ? ` marker-start="url(#m${at})"` : ''}`;
    const line = `<path d="${geometry.d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dash}"${ends}/>`;
    if (!edge.label) return marker + line;
    const box = edgeLabelBox(edge.label, geometry.label);
    const label = `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="4" fill="${css(background)}"/><text x="${geometry.label.x}" y="${geometry.label.y}" font-size="${EDGE_LABEL.size}" text-anchor="middle" dominant-baseline="central" fill="${css(rgba(colors[TEXT]))}">${escape(edge.label)}</text>`;

    return marker + line + label;
  });

  return `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:${css(background)}}
svg{display:block;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
.text{box-sizing:border-box;height:100%;padding:${PAD_Y}px ${PAD_X}px;display:flex;flex-direction:column;white-space:pre-wrap;overflow-wrap:anywhere;font:${BASE}px/${LINE} 'JetBrains Mono',ui-monospace,monospace}
</style>
<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(width * scale)}" height="${Math.ceil(height * scale)}" viewBox="${left} ${top} ${width} ${height}">
${drawnNodes.join('\n')}
${drawnEdges.join('\n')}
</svg>
<script>
for (const path of document.querySelectorAll('path[data-fit]')) {
  const [x, y, w, h] = path.dataset.fit.split(' ').map(Number);
  const box = path.getBBox();
  path.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + w / (box.width || 1) + ' ' + h / (box.height || 1) + ') translate(' + -box.x + ' ' + -box.y + ')');
}
</script>`;
}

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

// Draws the board with headless Chrome; without one, leaves the page beside the png to open by hand.
export function render(canvas, out, folder) {
  const page = renderHtml(canvas, folder);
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
