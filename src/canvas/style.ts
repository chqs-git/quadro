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
