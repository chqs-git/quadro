import type { Canvas } from './types.ts';

export function parentOf(canvas: Partial<Canvas>): string | null {
  const extboard = canvas.extboard as { parent?: unknown } | undefined;

  return typeof extboard?.parent === 'string' ? extboard.parent : null;
}
