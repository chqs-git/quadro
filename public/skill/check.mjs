#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PRESETS = {
  'tokyo-night-dark': ['#1a1b26', '#7aa2f7', '#414868', '#f7768e', '#c0caf5', '#e0af68', '#bb9af7', '#9ece6a'],
  'tokyo-night-light': ['#e6e7ed', '#2959aa', '#c9cbd1', '#8c4351', '#212b42', '#5a3e8e', '#385f0d', '#b15c00'],
  EverForest: ['#171a1c', '#8da06e', '#363e43', '#494841', '#8da06e', '#52796f', '#84a98c', '#6a994e'],
  'dracula-dark': ['#282a36', '#bd93f9', '#44475a', '#ff79c6', '#f8f8f2', '#8be9fd', '#50fa7b', '#ff5555'],
};
const ALIASES = { '': 'tokyo-night-dark', dark: 'tokyo-night-dark', light: 'tokyo-night-light' };
const [BACKGROUND, SECONDARY, TEXT] = [0, 2, 4];
const MIN_CONTRAST = 4.5;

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
    .filter((id) => !edgeIds.has(id) && !nodes.some((node) => node.id === id && node.type === 'text'))
    .map((id) => ({ id, text: '', contrast: NaN, fill: 0, neededWidth: 0, neededHeight: 0, issues: ['no text node has this id'] }));

  return nodes
    .filter((node) => node.type === 'text')
    .map((node) => {
      const ratio = nodeContrast(colors, styled(node, styles));
      const fit = textFit(node);
      const issues = [];
      const caption = node.verticalAlign === 'bottom';
      if (!Number.isFinite(ratio)) issues.push('a colour is not #rgb or #rrggbb, so contrast is unknown');
      if (ratio < MIN_CONTRAST) issues.push(`contrast ${ratio.toFixed(2)}:1 is under ${MIN_CONTRAST}:1, pick another style or change its colours in the theme`);
      if (fit.neededWidth > node.width) issues.push(`a word is wider than the node: width to ${fit.neededWidth}`);
      if (fit.fill > 1 && !caption) issues.push(`text overflows: height to ${fit.neededHeight} or width up`);
      if (fit.fill < SPARSE && !caption && (node.text ?? '').trim()) issues.push(`mostly empty: height could be ${fit.neededHeight}`);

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

// A curve needs room to bend: ends on one side flatten it along the nodes, a side facing away loops it back through its node.
export function checkEdges(canvas, ids = []) {
  const nodes = new Map((canvas.nodes ?? []).map((node) => [node.id, node]));

  return (canvas.edges ?? [])
    .filter((edge) => ids.length === 0 || ids.includes(edge.id) || ids.includes(edge.fromNode) || ids.includes(edge.toNode))
    .map((edge) => {
      const [from, to] = [nodes.get(edge.fromNode), nodes.get(edge.toNode)];
      const issues = [];
      if (!from || !to) issues.push('an end names no node');
      else if (edge.route !== 'square') {
        if (edge.fromSide && edge.fromSide === edge.toSide) issues.push(`both ends on the ${edge.fromSide} side flatten the curve: set "route": "square"`);
        else if ((edge.fromSide && !faces(from, edge.fromSide, to)) || (edge.toSide && !faces(to, edge.toSide, from)))
          issues.push('an end leaves its node facing away from the other, so the curve loops back: set "route": "square" or pick sides that face each other');
      }

      return { id: edge.id, fromNode: edge.fromNode, toNode: edge.toNode, issues };
    });
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const [file, ...ids] = process.argv.slice(2);
  if (!file) {
    console.error('usage: node check.mjs board.canvas [node-id ...]');
    process.exit(2);
  }
  const results = check(JSON.parse(readFileSync(file, 'utf8')), ids);
  for (const result of results) {
    const flag = result.issues.length > 0 ? '✗' : '✓';
    console.log(`${flag} ${result.id} "${result.text}" contrast ${result.contrast}:1, ${result.fill}% full (${result.neededWidth}×${result.neededHeight} needed)`);
    for (const issue of result.issues) console.log(`    ${issue}`);
  }
  const edges = checkEdges(JSON.parse(readFileSync(file, 'utf8')), ids);
  for (const edge of edges.filter((edge) => edge.issues.length > 0)) {
    console.log(`✗ edge ${edge.id} ${edge.fromNode} → ${edge.toNode}`);
    for (const issue of edge.issues) console.log(`    ${issue}`);
  }
  process.exit([...results, ...edges].some((result) => result.issues.length > 0) ? 1 : 0);
}
