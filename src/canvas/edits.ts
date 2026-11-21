import type { Canvas, CanvasEdge, CanvasNode, Rect } from './types.ts';

const sameRect = (node: CanvasNode, rect: Rect): boolean =>
  node.x === rect.x && node.y === rect.y && node.width === rect.width && node.height === rect.height;

const roundRect = (rect: Rect): Rect => ({
  x: Math.round(rect.x),
  y: Math.round(rect.y),
  width: Math.max(1, Math.round(rect.width)),
  height: Math.max(1, Math.round(rect.height)),
});

function updateNode(canvas: Canvas, id: string, update: (node: CanvasNode) => CanvasNode): Canvas {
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
