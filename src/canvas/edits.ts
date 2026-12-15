import { freshId, validate } from '../core.ts';
import { enclosingGroups, withDescendants } from './groups.ts';
import { customPath, storedShape } from './shapes.ts';
import type { Canvas, CanvasEdge, CanvasNode, Rect } from './types.ts';

const sameRect = (node: CanvasNode, rect: Rect): boolean =>
  node.x === rect.x && node.y === rect.y && node.width === rect.width && node.height === rect.height;

const roundRect = (rect: Rect): Rect => ({
  x: Math.round(rect.x),
  y: Math.round(rect.y),
  width: Math.max(1, Math.round(rect.width)),
  height: Math.max(1, Math.round(rect.height)),
});

export function updateNode(canvas: Canvas, id: string, update: (node: CanvasNode) => CanvasNode): Canvas {
  return { ...canvas, nodes: canvas.nodes.map((node) => (node.id === id ? update(node) : node)) };
}

function withOptionalText<T extends object>(item: T, key: string, text: string): T {
  const { [key]: _removed, ...rest } = item as Record<string, unknown>;

  return (text.length > 0 ? { ...rest, [key]: text } : rest) as T;
}

export function placeNodes(canvas: Canvas, rects: ReadonlyMap<string, Rect>): Canvas {
  let changed = false;

  const nodes = canvas.nodes.map((node) => {
    const placed = rects.get(node.id);
    if (!placed) return node;

    const rounded = roundRect(placed);
    if (sameRect(node, rounded)) return node;

    changed = true;

    return { ...node, ...rounded };
  });

  return changed ? { ...canvas, nodes } : canvas;
}

export const setNodeText = (canvas: Canvas, id: string, text: string): Canvas =>
  updateNode(canvas, id, (node) => ({ ...node, text }));

export const setGroupLabel = (canvas: Canvas, id: string, label: string): Canvas =>
  updateNode(canvas, id, (node) => withOptionalText(node, 'label', label));

export const setEdgeLabel = (canvas: Canvas, id: string, label: string): Canvas => ({
  ...canvas,
  edges: canvas.edges.map((edge) => (edge.id === id ? withOptionalText(edge, 'label', label) : edge)),
});

export const addNode = (canvas: Canvas, node: CanvasNode): Canvas => ({ ...canvas, nodes: [...canvas.nodes, node] });

export const addEdge = (canvas: Canvas, edge: CanvasEdge): Canvas => ({ ...canvas, edges: [...canvas.edges, edge] });

export function removeElements(canvas: Canvas, nodeIds: ReadonlySet<string>, edgeIds: ReadonlySet<string>): Canvas {
  const touchesRemovedNode = (edge: CanvasEdge): boolean => nodeIds.has(edge.fromNode) || nodeIds.has(edge.toNode);

  return {
    ...canvas,
    nodes: canvas.nodes.filter((node) => !nodeIds.has(node.id)),
    edges: canvas.edges.filter((edge) => !edgeIds.has(edge.id) && !touchesRemovedNode(edge)),
  };
}

export const updateEdge = (canvas: Canvas, id: string, update: (edge: CanvasEdge) => CanvasEdge): Canvas => ({
  ...canvas,
  edges: canvas.edges.map((edge) => (edge.id === id ? update(edge) : edge)),
});

export const RECT_SIDES = 4;
export const MIN_SIDES = 3;
export const CIRCLE_SIDES = 10;

export function sidesOf(node: CanvasNode): number {
  const sides = node.sides;

  return typeof sides === 'number' && sides >= MIN_SIDES ? Math.min(sides, CIRCLE_SIDES) : RECT_SIDES;
}

// Four is written as no key: the spec already spells that rectangle.
export const setSides = (canvas: Canvas, id: string, sides: number): Canvas =>
  updateNode(canvas, id, (node) => {
    const { sides: _removed, shape: _shape, ...rest } = node;
    const clamped = Math.round(Math.min(CIRCLE_SIDES, Math.max(MIN_SIDES, sides)));

    return clamped === RECT_SIDES ? rest : { ...rest, sides: clamped };
  });

// A symbol name or path data replaces the polygon, and no shape is the plain rectangle.
export const setShape = (canvas: Canvas, id: string, shape: string | undefined): Canvas =>
  updateNode(canvas, id, (node) => {
    const { sides: _sides, shape: _removed, ...rest } = node;
    const stored = storedShape(shape);

    return stored === undefined ? rest : { ...rest, shape: stored };
  });

export type Depth = 'back' | 'behind' | 'ahead' | 'front';

// Depth is array position, so a step swaps with the neighbour and an end moves to it.
export function restack(canvas: Canvas, id: string, depth: Depth): Canvas {
  const at = canvas.nodes.findIndex((node) => node.id === id);
  if (at === -1) return canvas;

  const last = canvas.nodes.length - 1;
  const want = { back: 0, behind: Math.max(0, at - 1), ahead: Math.min(last, at + 1), front: last }[depth];
  if (want === at) return canvas;

  const nodes = [...canvas.nodes];
  nodes.splice(want, 0, ...nodes.splice(at, 1));

  return { ...canvas, nodes };
}

export interface Added {
  canvas: Canvas;
  ids: string[];
}

// One id at a time: `freshId` reads the canvas, so each copy is in it before the next is named.
function addAll(canvas: Canvas, nodes: readonly CanvasNode[], dx: number, dy: number): Added {
  const ids: string[] = [];

  for (const node of nodes) {
    const id = freshId(canvas);
    canvas = addNode(canvas, { ...node, id, x: node.x + dx, y: node.y + dy });
    ids.push(id);
  }

  return { canvas, ids };
}

const GRID = 10;

export const duplicateNodes = (canvas: Canvas, ids: ReadonlySet<string>): Added =>
  addAll(canvas, canvas.nodes.filter((node) => ids.has(node.id)), GRID, GRID);

export const copyNodes = (canvas: Canvas, ids: ReadonlySet<string>): string =>
  JSON.stringify(canvas.nodes.filter((node) => ids.has(node.id)), null, 2);

const isNode = (value: unknown): value is CanvasNode =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as CanvasNode).type === 'string' &&
  ['x', 'y', 'width', 'height'].every((key) => Number.isFinite((value as Record<string, unknown>)[key]));

function parsedNodes(json: string): CanvasNode[] {
  try {
    const parsed: unknown = JSON.parse(json);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    // Core is the judge of a node: one it cannot read would throw out of every later call.
    return list.every(isNode) && validate({ nodes: list, edges: [] }).length === 0 ? list : [];
  } catch {
    return [];
  }
}

const SVG_SIZE = 160;
const VIEW_BOX = /viewBox\s*=\s*["'][^"']*?([\d.]+)[\s,]+([\d.]+)\s*["']/i;

// Pasted svg markup becomes one shape node: its paths kept, the svg's size, fill and other attributes dropped.
function svgNode(markup: string): CanvasNode | null {
  const path = /<svg[\s>]/i.test(markup) ? customPath(markup) : null;
  if (!path) return null;

  const [, width, height] = VIEW_BOX.exec(markup)?.map(Number) ?? [0, 1, 1];
  const scale = SVG_SIZE / Math.max(width, height) || 1;

  return { id: '', type: 'text', text: '', shape: storedShape(path), x: 0, y: 0, width: Math.round(width * scale), height: Math.round(height * scale) };
}

// Centred on `at`, under fresh ids; nothing at all for text that is neither canvas nodes nor svg.
export function pasteNodes(canvas: Canvas, json: string, at: { x: number; y: number }): Added {
  const svg = svgNode(json);
  const nodes = svg ? [svg] : parsedNodes(json);
  if (nodes.length === 0) return { canvas, ids: [] };

  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + node.width));
  const bottom = Math.max(...nodes.map((node) => node.y + node.height));

  return addAll(canvas, nodes, Math.round(at.x - (left + right) / 2), Math.round(at.y - (top + bottom) / 2));
}

export const nudgeNodes = (canvas: Canvas, ids: ReadonlySet<string>, dx: number, dy: number): Canvas => ({
  ...canvas,
  nodes: canvas.nodes.map((node) => (ids.has(node.id) ? { ...node, x: node.x + dx, y: node.y + dy } : node)),
});

const UNGROUP_GAP = 40;

// The shortest way out of the innermost group, contents and all.
export function ungroup(canvas: Canvas, id: string): Canvas {
  const group = canvas.nodes.find((node) => node.id === enclosingGroups(canvas.nodes).get(id));
  const node = canvas.nodes.find((candidate) => candidate.id === id);
  if (!group || !node) return canvas;

  const shifts = [
    { x: group.x - UNGROUP_GAP - (node.x + node.width), y: 0 },
    { x: group.x + group.width + UNGROUP_GAP - node.x, y: 0 },
    { x: 0, y: group.y - UNGROUP_GAP - (node.y + node.height) },
    { x: 0, y: group.y + group.height + UNGROUP_GAP - node.y },
  ];
  const shift = shifts.reduce((best, next) => (Math.abs(next.x) + Math.abs(next.y) < Math.abs(best.x) + Math.abs(best.y) ? next : best));

  return nudgeNodes(canvas, withDescendants(canvas.nodes, new Set([id])), shift.x, shift.y);
}
