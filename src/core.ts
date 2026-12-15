import initWasm, * as wasm from '../core-wasm/pkg/core_wasm.js';
import type { Canvas, Rect, Side } from './canvas/types.ts';

// A node's look by name: the same style keys a node carries.
export interface Style {
  name: string;
  [key: string]: unknown;
}

export interface ResolvedTheme {
  colors: string[];
  styles: Style[];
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

// A malformed escape (a stray `%`) is no board, not a crash.
export function boardOfLink(href: string, origin: string | undefined = globalThis.location?.origin): string | null {
  try {
    return wasm.space_path(decodeURI(href)) ?? appBoard(href, origin);
  } catch {
    return null;
  }
}

// This app's own address for a board, pasted in: `<origin>/#/<board>`.
function appBoard(href: string, origin: string | undefined): string | null {
  if (!origin || !URL.canParse(href, origin)) return null;

  const url = new URL(href, origin);
  const id = url.origin === origin && url.hash.startsWith('#/') ? decodeURIComponent(url.hash.slice(2)) : '';

  return id && wasm.is_space_id(id) ? id : null;
}

export const untitled = (attempt: number): string => wasm.untitled(attempt);

export const nthName = (name: string, attempt: number): string => wasm.nth_name(name, attempt);

export function sidesPolygon(sides: number): [number, number][] {
  const flat = wasm.sides_polygon(sides);

  return Array.from({ length: flat.length / 2 }, (_, corner) => [flat[corner * 2], flat[corner * 2 + 1]]);
}

export const resolveTheme = (canvas: Canvas): ResolvedTheme => JSON.parse(wasm.theme(JSON.stringify(canvas)));

export const innerId = (parent: string, name: string): string => wasm.inner_id(parent, name);

export const childOf = (parentId: string, parent: Canvas): Canvas => JSON.parse(wasm.child_of(parentId, JSON.stringify(parent)));

export function reparented(canvas: Canvas, from: string, to: string): Canvas | null {
  const moved = wasm.reparented(JSON.stringify(canvas), from, to);

  return moved === undefined ? null : JSON.parse(moved);
}

export interface Theme {
  name: string;
  colors: string[];
}

export interface Fonts {
  fonts?: string[];
  text?: string[];
}

export interface ThemePanelState {
  live: Theme;
  presets: Theme[];
  saved: Theme[];
  fonts: Fonts;
  styles: Style[];
}

export const themePanel = (canvas: Canvas): ThemePanelState => JSON.parse(wasm.theme_panel(JSON.stringify(canvas)));

export const setTheme = (canvas: Canvas, theme: Theme): Canvas =>
  JSON.parse(wasm.set_theme(JSON.stringify(canvas), JSON.stringify(theme)));

export function saveTheme(canvas: Canvas, theme: Theme): Canvas | null {
  const saved = wasm.save_theme(JSON.stringify(canvas), JSON.stringify(theme));

  return saved === undefined ? null : JSON.parse(saved);
}

export const freshThemeName = (canvas: Canvas, from: string): string => wasm.fresh_theme_name(JSON.stringify(canvas), from);

export const setFonts = (canvas: Canvas, fonts: Fonts): Canvas =>
  JSON.parse(wasm.set_fonts(JSON.stringify(canvas), JSON.stringify(fonts)));

export const setStyles = (canvas: Canvas, styles: Style[]): Canvas =>
  JSON.parse(wasm.set_styles(JSON.stringify(canvas), JSON.stringify(styles)));

const rectList = (rect: Rect): Float64Array => Float64Array.of(rect.x, rect.y, rect.width, rect.height);

export interface EdgeOffsets {
  from?: unknown;
  to?: unknown;
}

// A fraction along the side, from its top or left end; anything else keeps the midpoint.
function alongSide(rect: Rect, side: Side, offset: unknown, midpoint: { x: number; y: number }): { x: number; y: number } {
  if (typeof offset !== 'number' || !(offset >= 0 && offset <= 1)) return midpoint;

  return side === 'top' || side === 'bottom' ? { x: rect.x + rect.width * offset, y: midpoint.y } : { x: midpoint.x, y: rect.y + rect.height * offset };
}

export function edgeEnds(from: Rect, fromSide: Side | undefined, to: Rect, toSide: Side | undefined, offsets: EdgeOffsets = {}): EdgeEnds {
  const resolvedFromSide = fromSide ?? (wasm.side_facing(rectList(from), rectList(to)) as Side);
  const resolvedToSide = toSide ?? (wasm.side_facing(rectList(to), rectList(from)) as Side);

  const [fromX, fromY, toX, toY] = wasm.edge_ends(rectList(from), resolvedFromSide, rectList(to), resolvedToSide);

  return {
    from: { ...alongSide(from, resolvedFromSide, offsets.from, { x: fromX, y: fromY }), side: resolvedFromSide },
    to: { ...alongSide(to, resolvedToSide, offsets.to, { x: toX, y: toY }), side: resolvedToSide },
  };
}

export const now = (format: string, at: number): string => wasm.now(format, at);

export const slotNamed = (color: string): string => wasm.slot_named(color);

export function applyEffects(canvas: Canvas, effects: unknown[]): { canvas: Canvas | null; error: string | null } {
  return JSON.parse(wasm.apply_effects(JSON.stringify(canvas), JSON.stringify(effects)));
}
