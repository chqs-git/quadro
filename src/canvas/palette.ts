import type { Fonts, Theme, ThemePanelState } from '../core.ts';

export const MIN_COLORS = 5;
export const MAX_COLORS = 20;
export const DEFAULT_FONT = 'JetBrains Mono';
const ROLES = ['background', 'primary', 'secondary', 'accent', 'text'];
const FONT_ROLE_COUNT = 3;
const ALIASES: Record<string, string> = { '': 'tokyo-night-dark', dark: 'tokyo-night-dark', light: 'tokyo-night-light' };

export const roleName = (slot: number): string =>
  ROLES[slot] ?? `accent-${String.fromCharCode('b'.charCodeAt(0) + slot - ROLES.length)}`;

export type Named = 'preset' | 'custom' | 'new';

const presetOf = (state: ThemePanelState, name: string): Theme | undefined =>
  state.presets.find((preset) => preset.name === (ALIASES[name] ?? name));

export function named(state: ThemePanelState): Named {
  if (presetOf(state, state.live.name)) return 'preset';

  return state.saved.some((saved) => saved.name === state.live.name) ? 'custom' : 'new';
}

const sameColors = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((color, slot) => color === b[slot]);

// The board draws something the library does not have.
export function dirty(state: ThemePanelState): boolean {
  const kept = presetOf(state, state.live.name) ?? state.saved.find((saved) => saved.name === state.live.name);

  return !kept || !sameColors(kept.colors, state.live.colors);
}

export const themeRows = (state: ThemePanelState): Theme[] => [...state.presets, ...state.saved];

export const pickTheme = (state: ThemePanelState, name: string): Theme | undefined =>
  presetOf(state, name) ?? state.saved.find((saved) => saved.name === name);

// A new slot repeats the last colour: a swatch you cannot see is a slot you cannot find.
export function resized(theme: Theme, by: 1 | -1): Theme | null {
  if (by === 1 && theme.colors.length < MAX_COLORS) return { ...theme, colors: [...theme.colors, theme.colors.at(-1) ?? '#000000'] };
  if (by === -1 && theme.colors.length > MIN_COLORS) return { ...theme, colors: theme.colors.slice(0, -1) };

  return null;
}

export const clampHex = (typed: string): string => `#${[...typed.replace(/^#/, '')].filter((c) => /[0-9a-f]/i.test(c)).slice(0, 8).join('')}`;

// A theme colour may carry alpha as #rrggbbaa; the colour picker only ever sees the #rrggbb part.
export const isHex = (color: string): boolean => /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color);

export const rgbOf = (color: string): string => color.slice(0, 7);

export const alphaOf = (color: string): number => (color.length === 9 ? Math.round((Number.parseInt(color.slice(7), 16) / 255) * 100) : 100);

export const withAlpha = (color: string, percent: number): string =>
  percent >= 100 ? rgbOf(color) : `${rgbOf(color)}${Math.round((percent / 100) * 255).toString(16).padStart(2, '0')}`;

export interface Hsva {
  hue: number;
  saturation: number;
  value: number;
  alpha: number;
}

export function hexToHsva(hex: string): Hsva {
  const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const max = Math.max(red, green, blue);
  const spread = max - Math.min(red, green, blue);
  const sector = spread === 0 ? 0 : max === red ? ((green - blue) / spread) % 6 : max === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;

  return { hue: (sector * 60 + 360) % 360, saturation: max === 0 ? 0 : spread / max, value: max, alpha: alphaOf(hex) };
}

export function hsvaToHex({ hue, saturation, value, alpha }: Hsva): string {
  const channel = (offset: number): string => {
    const at = (offset + hue / 60) % 6;
    const level = value - value * saturation * Math.max(0, Math.min(at, 4 - at, 1));

    return Math.round(level * 255).toString(16).padStart(2, '0');
  };

  return withAlpha(`#${channel(5)}${channel(3)}${channel(1)}`, alpha);
}

export const withColor = (theme: Theme, slot: number, color: string): Theme => ({
  ...theme,
  colors: theme.colors.map((had, at) => (at === slot ? color : had)),
});

const library = (fonts: Fonts): string[] => fonts.fonts ?? [];

// The embedded font for the primary text, nothing for the others, unless the library has what they name.
export function fontOf(fonts: Fonts, role: number): string | null {
  const name = fonts.text?.[role];
  if (name === DEFAULT_FONT || (name && library(fonts).includes(name))) return name;

  return role === 0 ? DEFAULT_FONT : null;
}

export function withFont(fonts: Fonts, role: number, name: string): Fonts {
  const text = Array.from({ length: FONT_ROLE_COUNT }, (_, at) => fonts.text?.[at] ?? '');
  text[role] = name;

  return { ...fonts, text };
}

export const withFontAdded = (fonts: Fonts, name: string): Fonts =>
  library(fonts).includes(name) ? fonts : { ...fonts, fonts: [...library(fonts), name] };

// The roles pointing at it come back to the default with it; the file stays on disk.
export const withoutFont = (fonts: Fonts, name: string): Fonts => ({
  fonts: library(fonts).filter((had) => had !== name),
  text: fonts.text?.map((text) => (text === name ? '' : text)),
});

export const fontLabel = (name: string): string => (name.split('/').at(-1) ?? name).replace(/\.[^.]*$/, '');
