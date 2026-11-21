import type { Canvas } from '../canvas/types.ts';
import { textOf } from '../storage/assets.ts';

const isPlainFile = (file: string): boolean => !['', '.', '..'].includes(file) && !/[/\\]/.test(file);

const objectOr = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export async function loadDataVars(root: FileSystemDirectoryHandle, canvas: Canvas): Promise<Record<string, unknown>> {
  const entries = Object.entries(objectOr(canvas.data)).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string' && isPlainFile(entry[1]),
  );

  const loaded = await Promise.all(
    entries.map(async ([name, file]) => {
      const text = await textOf(root, file).catch(() => null);

      try {
        return text === null ? null : ([name, JSON.parse(text)] as const);
      } catch {
        return null;
      }
    }),
  );

  return Object.fromEntries(loaded.filter((entry) => entry !== null));
}

export const boardVars = (canvas: Canvas, data: Record<string, unknown>): Record<string, unknown> => ({
  ...objectOr(canvas.vars),
  ...data,
});
