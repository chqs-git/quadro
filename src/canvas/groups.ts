import type { CanvasNode, Rect } from './types.ts';

const area = (rect: Rect): number => rect.width * rect.height;

const holds = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

export function enclosingGroups(nodes: readonly CanvasNode[]): Map<string, string> {
  const groups = nodes.filter((node) => node.type === 'group').sort((a, b) => area(a) - area(b));
  const parents = new Map<string, string>();

  for (const node of nodes) {
    const smallest = groups.find((group) => group.id !== node.id && area(group) > area(node) && holds(group, node));
    if (smallest) parents.set(node.id, smallest.id);
  }

  return parents;
}

export function depthOf(id: string, parents: ReadonlyMap<string, string>): number {
  let depth = 0;
  for (let parent = parents.get(id); parent !== undefined; parent = parents.get(parent)) depth++;

  return depth;
}

export function withDescendants(nodes: readonly CanvasNode[], ids: ReadonlySet<string>): Set<string> {
  const parents = enclosingGroups(nodes);
  const removed = new Set(ids);

  const isInsideRemoved = (id: string): boolean => {
    for (let parent = parents.get(id); parent !== undefined; parent = parents.get(parent)) {
      if (ids.has(parent)) return true;
    }

    return false;
  };

  for (const node of nodes) if (isInsideRemoved(node.id)) removed.add(node.id);

  return removed;
}

export function joiningGroup(
  placed: readonly CanvasNode[],
  dragged: ReadonlySet<string>,
  currentParents: ReadonlyMap<string, string>,
): string | null {
  const parents = enclosingGroups(placed);

  for (const id of dragged) {
    const parent = parents.get(id);
    if (parent !== undefined && !dragged.has(parent) && parent !== currentParents.get(id)) return parent;
  }

  return null;
}

// The group a drag is taking a node out of: its new place is not inside the group it had.
export function leavingGroup(
  placed: readonly CanvasNode[],
  dragged: ReadonlySet<string>,
  currentParents: ReadonlyMap<string, string>,
): string | null {
  const parents = enclosingGroups(placed);

  for (const id of dragged) {
    const from = currentParents.get(id);
    if (from === undefined || dragged.has(from)) continue;

    let at = parents.get(id);
    while (at !== undefined && at !== from) at = parents.get(at);
    if (at === undefined) return from;
  }

  return null;
}

const MIN_SCALED = 20;

// Where each node inside a group lands when the group's rectangle goes from one to the other.
export function scaledInside(inside: readonly (Rect & { id: string })[], from: Rect, to: Rect): Map<string, Rect> {
  const sx = to.width / from.width;
  const sy = to.height / from.height;

  return new Map(
    inside.map((node) => [
      node.id,
      {
        x: Math.round(to.x + (node.x - from.x) * sx),
        y: Math.round(to.y + (node.y - from.y) * sy),
        // Never below the resizer's own minimum, or below what the node already was.
        width: Math.max(Math.min(node.width, MIN_SCALED), Math.round(node.width * sx)),
        height: Math.max(Math.min(node.height, MIN_SCALED), Math.round(node.height * sy)),
      },
    ]),
  );
}

// Groups that held something before an edit and hold nothing after it.
export function emptiedGroups(before: readonly CanvasNode[], after: readonly CanvasNode[]): string[] {
  const held = new Set(enclosingGroups(before).values());
  const holding = new Set(enclosingGroups(after).values());

  return after.filter((node) => node.type === 'group' && held.has(node.id) && !holding.has(node.id)).map((node) => node.id);
}

// Depth is document order with groups under every other node; the flow lifts a child over its parent.
export const stackOrder = (nodes: readonly CanvasNode[]): Map<string, number> =>
  new Map(nodes.map((node, at) => [node.id, node.type === 'group' ? at - nodes.length : at]));
