import type { CanvasNode, Rect } from '../canvas/types.ts';

// As indices into the path: all of it up to three, past that the root, `null` for the gap, and the last.
export const crumbs = (length: number): (number | null)[] => (length <= 3 ? Array.from({ length }, (_, at) => at) : [0, null, length - 1]);

// The boards walked through to reach `id`; going back to one cuts the trail there.
export function walked(trail: readonly string[], id: string): string[] {
  const at = trail.indexOf(id);

  return at === -1 ? [...trail, id] : trail.slice(0, at + 1);
}

// A board by the name it was given: its id less its parent's `<parent>_`.
export function shownName(path: readonly string[], at: number): string {
  const id = path[at];
  const prefix = at > 0 ? `${path[at - 1]}_` : null;

  return prefix && id.startsWith(prefix) && id.length > prefix.length ? id.slice(prefix.length) : id;
}

const escaped = (text: string, special: string): string => text.replace(/[\\]/g, '\\\\').replace(new RegExp(`[${special}]`, 'g'), '\\$&');

// The door to a new inner board: its name, linked. Text rather than a link node, so it edits like any other.
export const doorText = (name: string, id: string): string => `[${escaped(name, '\\[\\]')}](</s/${escaped(id, '<>')}>)`;

const MAP_SCALE = { min: 0.02, max: 0.25 };
const MAP_FILL = 0.85;

// Canvas to tile pixels: everything, centred, but a lone note is not blown up and a huge board is cropped.
export function mapFit(nodes: readonly CanvasNode[], side: number): ((node: Rect) => Rect) | null {
  if (nodes.length === 0) return null;

  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + node.width));
  const bottom = Math.max(...nodes.map((node) => node.y + node.height));
  const largest = Math.max(1, right - left, bottom - top);
  const scale = Math.min(MAP_SCALE.max, Math.max(MAP_SCALE.min, (side * MAP_FILL) / largest));
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };

  return (node) => ({
    x: (node.x - middle.x) * scale + side / 2,
    y: (node.y - middle.y) * scale + side / 2,
    width: node.width * scale,
    height: node.height * scale,
  });
}
