import type { ResolvedTheme, Style } from '../core.ts';
import { bytesOf } from '../storage/assets.ts';
import { isFontFile } from '../storage/transfer.ts';
import { DEFAULT_FONT } from '../canvas/palette.ts';

export interface BoardTheme {
  colors: string[];
  fonts: (string | null)[];
  pixelFonts: ReadonlySet<string>;
  styles: Style[];
}

const PIXEL_FONT_BYTES = 75 * 1024;

const loadedFontBytes = new Map<string, number>();

async function loadFontFile(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  if (loadedFontBytes.has(path)) return;

  const bytes = await bytesOf(root, path);
  if (!bytes) return;

  const face = await new FontFace(path, bytes).load();
  document.fonts.add(face);
  loadedFontBytes.set(path, bytes.byteLength);
}

export async function loadBoardTheme(root: FileSystemDirectoryHandle, resolved: ResolvedTheme): Promise<BoardTheme> {
  const files = resolved.library.filter(isFontFile);

  await Promise.all(files.map((path) => loadFontFile(root, path).catch((error) => console.warn('font', path, error))));
  const pixelFonts = new Set(files.filter((path) => (loadedFontBytes.get(path) ?? Infinity) < PIXEL_FONT_BYTES));

  return { colors: resolved.colors, fonts: resolved.fonts, pixelFonts, styles: resolved.styles };
}

export const fontStack = (name: string | null | undefined): string =>
  name && name !== DEFAULT_FONT ? `"${name}", "${DEFAULT_FONT}", monospace` : `"${DEFAULT_FONT}", monospace`;

export const fontOfRole = (theme: BoardTheme, role: number): string => theme.fonts[role] ?? DEFAULT_FONT;

export function slotVariables(colors: readonly string[]): string {
  return colors.map((color, slot) => `--slot-${slot}: ${color};`).join(' ');
}
