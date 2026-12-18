export const BACKGROUND = 0;
export const PRIMARY = 1;
export const SECONDARY = 2;
export const ACCENT = 3;
export const TEXT = 4;

const HEX = /^#[0-9a-f]{6}$/i;
// What a theme position showed, which may carry alpha.
const SHOWN_HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;
const SLOT = /^\d+$/;

export const slotVariable = (slot: number, slotCount: number): string => `var(--slot-${slot % Math.max(1, slotCount)})`;

// `hex` is what the position showed when it was picked, for a theme too short to have it.
export function paint(color: unknown, fallbackSlot: number, slotCount: number, hex?: unknown, opacity?: unknown): string {
  const solid = solidPaint(color, fallbackSlot, slotCount, hex);

  return typeof opacity === 'number' && opacity >= 0 && opacity < 100 ? `color-mix(in srgb, ${solid} ${opacity}%, transparent)` : solid;
}

function solidPaint(color: unknown, fallbackSlot: number, slotCount: number, hex: unknown): string {
  if (typeof color === 'string' && SLOT.test(color)) {
    return Number(color) >= slotCount && typeof hex === 'string' && SHOWN_HEX.test(hex) ? hex : slotVariable(Number(color), slotCount);
  }
  if (typeof color === 'string' && HEX.test(color)) return color;

  return slotVariable(fallbackSlot, slotCount);
}

// A fill that is `tint` percent of its colour over the board's background.
export const tinted = (fill: string, tint: unknown, slotCount: number): string =>
  typeof tint === 'number' && tint >= 0 && tint < 100 ? `color-mix(in srgb, ${fill} ${tint}%, ${slotVariable(BACKGROUND, slotCount)})` : fill;

export const GRAPH_PALETTE_SIZE = 12;

// Graphs take theme slots in this order: the accents, then primary and secondary, so a five-colour theme still has several.
export function graphSlots(slotCount: number): number[] {
  const accents = Array.from({ length: Math.max(0, slotCount - TEXT - 1) }, (_, at) => TEXT + 1 + at);
  const cycle = [ACCENT, ...accents, PRIMARY, SECONDARY];

  return Array.from({ length: GRAPH_PALETTE_SIZE }, (_, at) => cycle[at % cycle.length]);
}
