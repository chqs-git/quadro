const STROKE_SCALES = [0.5, 1, 2] as const;
const FONT_ROLES = ['primary', 'secondary', 'tertiary'] as const;
const DASH_PATTERNS: Record<string, string> = { dashed: '8 6', dotted: '2 4' };
const ALIGNS = ['left', 'center', 'right'] as const;
const VERTICAL_ALIGNS = ['start', 'center', 'bottom'] as const;

export type TextAlign = (typeof ALIGNS)[number];
export type VerticalAlign = (typeof VERTICAL_ALIGNS)[number];

type Styled = Record<string, unknown>;

export function strokeScale(item: Styled): number {
  const weight = item.strokeWidth;

  return typeof weight === 'number' && Number.isInteger(weight) && weight >= 1 && weight <= STROKE_SCALES.length
    ? STROKE_SCALES[weight - 1]
    : 1;
}

export const dashPattern = (item: Styled): string | undefined =>
  typeof item.lineStyle === 'string' ? DASH_PATTERNS[item.lineStyle] : undefined;

export function fontRole(item: Styled): number {
  const role = FONT_ROLES.indexOf(item.font as (typeof FONT_ROLES)[number]);

  return role === -1 ? 0 : role;
}

export const textAlign = (item: Styled): TextAlign =>
  ALIGNS.includes(item.textAlign as TextAlign) ? (item.textAlign as TextAlign) : 'left';

export const verticalAlign = (item: Styled): VerticalAlign =>
  VERTICAL_ALIGNS.includes(item.verticalAlign as VerticalAlign) ? (item.verticalAlign as VerticalAlign) : 'start';

const namedColor = (item: Styled, key: string): string | undefined =>
  typeof item[key] === 'string' && item[key] !== '' ? (item[key] as string) : undefined;

export const outlineColor = (item: Styled): string | undefined => namedColor(item, 'outlineColor');

export const textColor = (item: Styled): string | undefined => namedColor(item, 'textColor');

const PAINT_KEYS = ['color', 'outlineColor', 'textColor'];
export const LOOK_KEYS = [...PAINT_KEYS.flatMap((key) => [key, `${key}Hex`, `${key}Opacity`]), 'colorTint'];

// The node's own keys win over its style's.
export function styled<T extends Styled>(item: T, styles: readonly { name: string }[]): T {
  const style = styles.find((style) => style.name === item.style);
  if (!style) return item;

  const { name: _name, ...look } = style;

  return { ...look, ...item };
}

// A style replaces the node's own colours, so picking one is all it takes to see it.
export function withStyle<T extends Styled>(item: T, name: string | undefined): T {
  const bare = Object.fromEntries(Object.entries(item).filter(([key]) => !LOOK_KEYS.includes(key))) as T;

  return withKey(bare, 'style', name, undefined);
}

export const STROKE_WEIGHTS = [1, 2, 3] as const;
export const MID_STROKE = 2;
export const DASHES = ['solid', 'dashed', 'dotted'] as const;
export { ALIGNS, VERTICAL_ALIGNS, FONT_ROLES };

export function strokeWeight(item: Styled): number {
  const weight = item.strokeWidth;

  return typeof weight === 'number' && STROKE_WEIGHTS.includes(weight as 1) ? weight : MID_STROKE;
}

export const dash = (item: Styled): (typeof DASHES)[number] =>
  DASHES.includes(item.lineStyle as 'solid') ? (item.lineStyle as (typeof DASHES)[number]) : 'solid';

export function withKey<T extends Styled>(item: T, key: string, value: unknown, unset: unknown): T {
  const { [key]: _removed, ...rest } = item;

  return (value === unset || value === undefined || value === '' ? rest : { ...rest, [key]: value }) as T;
}

export const hexKey = (key: string): string => `${key}Hex`;

// Beside the colour rather than in it: the spec's hex has no alpha, and a theme position has none either.
export const opacityKey = (key: string): string => `${key}Opacity`;

export const FULL_OPACITY = 100;

// Percent of the fill over the board's background; a full fill is no tint at all.
export function tintOf(item: Styled): number {
  const tint = item.colorTint;

  return typeof tint === 'number' && tint >= 0 && tint <= FULL_OPACITY ? tint : FULL_OPACITY;
}

export const withTint = <T extends Styled>(item: T, tint: number): T => withKey(item, 'colorTint', tint, FULL_OPACITY);

// Core's accent styles use this; the tinted row of fills offers the same.
export const TINT = 20;

export function opacityOf(item: Styled, key: string): number {
  const opacity = item[opacityKey(key)];

  return typeof opacity === 'number' && opacity >= 0 && opacity <= FULL_OPACITY ? opacity : FULL_OPACITY;
}

export const withOpacity = <T extends Styled>(item: T, key: string, opacity: number): T => withKey(item, opacityKey(key), opacity, FULL_OPACITY);

// A position follows the theme; the hex beside it is kept for a theme that lacks the position.
export function withPaint<T extends Styled>(item: T, key: string, value: string | undefined, colors: readonly string[]): T {
  const hex = value !== undefined && /^\d+$/.test(value) ? colors[Number(value)] : undefined;

  return withKey(withKey(item, key, value, undefined), hexKey(key), hex, undefined);
}

// Each default is written as no key, as core's style setters do.
export const withStrokeWidth = <T extends Styled>(item: T, weight: number): T => withKey(item, 'strokeWidth', weight, MID_STROKE);
export const withOutlineColor = <T extends Styled>(item: T, color: string | undefined): T => withKey(item, 'outlineColor', color, undefined);
export const withTextColor = <T extends Styled>(item: T, color: string | undefined): T => withKey(item, 'textColor', color, undefined);
export const withFontRole = <T extends Styled>(item: T, role: number): T => withKey(item, 'font', FONT_ROLES[role], FONT_ROLES[0]);
export const withAlign = <T extends Styled>(item: T, align: TextAlign): T => withKey(item, 'textAlign', align, 'left');
export const withVerticalAlign = <T extends Styled>(item: T, align: VerticalAlign): T => withKey(item, 'verticalAlign', align, 'start');
export const ROUTES = ['curved', 'square'] as const;
export type Route = (typeof ROUTES)[number];
export const route = (item: Styled): Route => (item.route === 'square' ? 'square' : 'curved');
export const withRoute = <T extends Styled>(item: T, to: Route): T => withKey(item, 'route', to, 'curved');
export const withDash = <T extends Styled>(item: T, line: string): T => withKey(item, 'lineStyle', line, 'solid');

// Where a style paints from: a palette slot, `null` for nothing at all, `'hex'` for a colour of its own.
export function lookSlot(look: Styled, key: string, fallback: number): number | null | 'hex' {
  if (opacityOf(look, key) === 0) return null;
  if (typeof look[key] !== 'string') return fallback;

  return /^\d+$/.test(look[key]) ? Number(look[key]) : 'hex';
}

// A translucent colour keeps its opacity across a new slot; only 'none' comes back to full.
export function withLookSlot<T extends Styled>(look: T, key: string, slot: number | null): T {
  const painted = withKey(withKey(look, hexKey(key), undefined, undefined), key, slot === null ? undefined : String(slot), undefined);
  const opacity = slot === null ? 0 : opacityOf(look, key) === 0 ? FULL_OPACITY : opacityOf(look, key);

  return withOpacity(painted, key, opacity);
}

// Written over a style, so opacity, hex and tint are explicit: the style's own would otherwise show through.
export function withOwnSlot<T extends Styled>(item: T, look: Styled, key: string, slot: number | null, colors: readonly string[], tint?: number): T {
  const painted = withLookSlot(look, key, slot);
  const own = withKey(withKey(item, hexKey(key), slot === null ? undefined : colors[slot], undefined), key, painted[key], undefined);
  const opaque = { ...own, [opacityKey(key)]: opacityOf(painted, key) };
  if (tint === undefined) return opaque;

  return tint === FULL_OPACITY && tintOf(look) < FULL_OPACITY ? { ...opaque, colorTint: tint } : withTint(opaque, tint);
}
