import initWasm, * as wasm from '../core-wasm/pkg/core_wasm.js';
import type { Canvas, Rect, Side } from './canvas/types.ts';

export interface ResolvedTheme {
  colors: string[];
  fonts: (string | null)[];
  library: string[];
}

export interface EdgeEnds {
  from: { x: number; y: number; side: Side };
  to: { x: number; y: number; side: Side };
}

export async function loadCore(): Promise<void> {
  await initWasm();
}

export function loadCoreSync(bytes: BufferSource): void {
  wasm.initSync({ module: bytes });
}

export const rev = (canvas: Canvas): string => wasm.rev(JSON.stringify(canvas));

export const format = (canvas: Canvas): string => wasm.format(JSON.stringify(canvas));

export const validate = (canvas: Canvas): string[] => wasm.validate(JSON.stringify(canvas));

export const freshId = (canvas: Canvas): string =>
  wasm.fresh_id(JSON.stringify(canvas), crypto.randomUUID());

export const interpolate = (text: string, vars: Record<string, unknown>): string =>
  wasm.interpolate(text, JSON.stringify(vars));

export const isImage = (file: string): boolean => wasm.is_image(file);

export const isSpaceId = (id: string): boolean => wasm.is_space_id(id);

export const boardOfLink = (href: string): string | null => wasm.space_path(decodeURI(href)) ?? null;

export const untitled = (attempt: number): string => wasm.untitled(attempt);

export const nthName = (name: string, attempt: number): string => wasm.nth_name(name, attempt);

export function sidesPolygon(sides: number): [number, number][] {
  const flat = wasm.sides_polygon(sides);

  return Array.from({ length: flat.length / 2 }, (_, corner) => [flat[corner * 2], flat[corner * 2 + 1]]);
}

export const sidesInset = (sides: number | undefined): number => wasm.sides_inset(sides);

export const resolveTheme = (canvas: Canvas): ResolvedTheme => JSON.parse(wasm.theme(JSON.stringify(canvas)));

const rectList = (rect: Rect): Float64Array => Float64Array.of(rect.x, rect.y, rect.width, rect.height);

export function edgeEnds(from: Rect, fromSide: Side | undefined, to: Rect, toSide: Side | undefined): EdgeEnds {
  const resolvedFromSide = fromSide ?? (wasm.side_facing(rectList(from), rectList(to)) as Side);
  const resolvedToSide = toSide ?? (wasm.side_facing(rectList(to), rectList(from)) as Side);

  const [fromX, fromY, toX, toY] = wasm.edge_ends(rectList(from), resolvedFromSide, rectList(to), resolvedToSide);

  return {
    from: { x: fromX, y: fromY, side: resolvedFromSide },
    to: { x: toX, y: toY, side: resolvedToSide },
  };
}

export const now = (format: string, at: number): string => wasm.now(format, at);

export function applyEffects(canvas: Canvas, effects: unknown[]): { canvas: Canvas | null; error: string | null } {
  return JSON.parse(wasm.apply_effects(JSON.stringify(canvas), JSON.stringify(effects)));
}
