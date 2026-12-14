import type { Canvas } from './types.ts';

export function parentOf(canvas: Partial<Canvas>): string | null {
  const extboard = canvas.extboard as { parent?: unknown } | undefined;

  return typeof extboard?.parent === 'string' ? extboard.parent : null;
}

export function groupOf(canvas: Partial<Canvas>): string | null {
  const extboard = canvas.extboard as { group?: unknown } | undefined;

  return typeof extboard?.group === 'string' && extboard.group !== '' ? extboard.group : null;
}

export function withGroup(canvas: Canvas, group: string | null): Canvas {
  const { group: _had, ...extboard } = (canvas.extboard ?? {}) as Record<string, unknown>;

  return { ...canvas, extboard: group ? { ...extboard, group } : extboard };
}
