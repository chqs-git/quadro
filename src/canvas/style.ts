const STROKE_SCALES = [0.5, 1, 2] as const;
const FONT_ROLES = ['primary', 'secondary', 'tertiary'] as const;
const DASH_PATTERNS: Record<string, string> = { dashed: '8 6', dotted: '2 4' };
const ALIGNS = ['left', 'center', 'right'] as const;

export type TextAlign = (typeof ALIGNS)[number];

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

const namedColor = (item: Styled, key: string): string | undefined =>
  typeof item[key] === 'string' && item[key] !== '' ? (item[key] as string) : undefined;

export const outlineColor = (item: Styled): string | undefined => namedColor(item, 'outlineColor');

export const textColor = (item: Styled): string | undefined => namedColor(item, 'textColor');

export const STROKE_WEIGHTS = [1, 2, 3] as const;
export const MID_STROKE = 2;
export const DASHES = ['solid', 'dashed', 'dotted'] as const;
export { ALIGNS, FONT_ROLES };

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
export const withDash = <T extends Styled>(item: T, line: string): T => withKey(item, 'lineStyle', line, 'solid');
