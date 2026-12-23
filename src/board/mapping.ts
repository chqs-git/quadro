import { MarkerType, type Edge, type InternalNode, type Node } from '@xyflow/svelte';
import type { Canvas, CanvasEdge, CanvasNode, NodeType, Rect } from '../canvas/types.ts';
import { enclosingGroups, depthOf, stackOrder } from '../canvas/groups.ts';
import { paint, TEXT } from '../canvas/paint.ts';
import { strokeScale, dashPattern, opacityOf, styled, hexKey } from '../canvas/style.ts';

export interface NodeData extends Record<string, unknown> {
  node: CanvasNode;
}

export interface EdgeData extends Record<string, unknown> {
  edge: CanvasEdge;
}

export type FlowNode = Node<NodeData, NodeType>;
export type FlowEdge = Edge<EdgeData, 'canvas'>;

const EDGE_WIDTH = 2;

const selectedIds = (items: readonly { id: string; selected?: boolean }[]): Set<string> =>
  new Set(items.filter((item) => item.selected).map((item) => item.id));

export function toFlowNodes(canvas: Canvas, previous: readonly FlowNode[]): FlowNode[] {
  const parents = enclosingGroups(canvas.nodes);
  const selected = selectedIds(previous);
  const byId = new Map(canvas.nodes.map((node) => [node.id, node]));
  const parentsFirst = [...canvas.nodes].sort((a, b) => depthOf(a.id, parents) - depthOf(b.id, parents));
  const depth = stackOrder(canvas.nodes);

  return parentsFirst.map((node) => {
    const parent = byId.get(parents.get(node.id) ?? '');

    return {
      id: node.id,
      type: node.type,
      position: parent ? { x: node.x - parent.x, y: node.y - parent.y } : { x: node.x, y: node.y },
      width: node.width,
      height: node.height,
      parentId: parent?.id,
      zIndex: depth.get(node.id),
      selected: selected.has(node.id),
      // Held Shift box-selects anywhere but `.nokey`; nodes take no focus, so their keys still reach the flow.
      class: 'nokey',
      data: { node },
    };
  });
}

export function toFlowEdges(canvas: Canvas, slotCount: number, styles: readonly { name: string }[], previous: readonly FlowEdge[]): FlowEdge[] {
  const selected = selectedIds(previous);

  return canvas.edges.map((edge) => {
    const look = styled(edge, styles, null);
    // A line is all outline, so a style draws it in its outline colour unless the edge names its own.
    const key = edge.color === undefined && look.outlineColor !== undefined ? 'outlineColor' : 'color';
    const color = paint(look[key], TEXT, slotCount, look[hexKey(key)], opacityOf(look, key));
    const marker = { type: MarkerType.ArrowClosed, color };
    const dash = dashPattern(look);

    return {
      id: edge.id,
      type: 'canvas',
      source: edge.fromNode,
      target: edge.toNode,
      sourceHandle: edge.fromSide ?? null,
      targetHandle: edge.toSide ?? null,
      selected: selected.has(edge.id),
      markerEnd: edge.toEnd === 'none' ? undefined : marker,
      markerStart: edge.fromEnd === 'arrow' ? marker : undefined,
      style: `stroke: ${color}; stroke-width: ${EDGE_WIDTH * strokeScale(look)}px;${dash ? ` stroke-dasharray: ${dash};` : ''}`,
      data: { edge },
    };
  });
}

export function absoluteRect(internal: InternalNode): Rect {
  return {
    x: internal.internals.positionAbsolute.x,
    y: internal.internals.positionAbsolute.y,
    width: internal.measured.width ?? internal.width ?? 0,
    height: internal.measured.height ?? internal.height ?? 0,
  };
}
