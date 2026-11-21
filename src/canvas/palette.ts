import type { Fonts, Theme, ThemePanelState } from '../core.ts';

export const MIN_COLORS = 5;
export const MAX_COLORS = 20;
export const DEFAULT_FONT = 'JetBrains Mono';
const ROLES = ['background', 'primary', 'secondary', 'accent', 'text'];
const FONT_ROLE_COUNT = 3;
const PRESET_SLOTS = 6;
const ALIASES: Record<string, string> = { '': 'tokyo-night-dark', dark: 'tokyo-night-dark', light: 'tokyo-night-light' };

export const roleName = (slot: number): string =>
  ROLES[slot] ?? `accent-${String.fromCharCode('b'.charCodeAt(0) + slot - ROLES.length)}`;

// Inside the spec's six slots the index is what makes a retheme move the node; past them it is the hex.
export const slotValue = (colors: readonly string[], slot: number): string =>
  slot >= 1 && slot <= PRESET_SLOTS ? String(slot) : (colors[slot] ?? '');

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

export const clampHex = (typed: string): string => `#${[...typed.replace(/^#/, '')].filter((c) => /[0-9a-f]/i.test(c)).slice(0, 6).join('')}`;

export const isHex = (color: string): boolean => /^#[0-9a-f]{6}$/i.test(color);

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
