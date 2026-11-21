export const BACKGROUND = 0;
export const PRIMARY = 1;
export const SECONDARY = 2;
export const ACCENT = 3;
export const TEXT = 4;

const HEX = /^#[0-9a-f]{6}$/i;
const SLOT = /^\d+$/;

export const slotVariable = (slot: number, slotCount: number): string => `var(--slot-${slot % Math.max(1, slotCount)})`;

export function paint(color: unknown, fallbackSlot: number, slotCount: number): string {
  if (typeof color === 'string' && SLOT.test(color)) return slotVariable(Number(color), slotCount);
  if (typeof color === 'string' && HEX.test(color)) return color;

  return slotVariable(fallbackSlot, slotCount);
}
