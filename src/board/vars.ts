import type { Canvas } from '../canvas/types.ts';
import { textOf } from '../storage/assets.ts';

export interface DataVars {
  vars: Record<string, unknown>;
  errors: string[];
}

const isPlainFile = (file: string): boolean => !['', '.', '..'].includes(file) && !/[/\\]/.test(file);

const objectOr = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export const dataFiles = (canvas: Canvas): [string, string][] =>
  Object.entries(objectOr(canvas.data)).filter((entry): entry is [string, string] => typeof entry[1] === 'string');

// On a shared board `data` is someone else's input: only a plain .json file beside the boards is read.
export function refusal(file: string): string | null {
  if (!isPlainFile(file)) return `${file} is not a file in the boards folder`;
  if (!file.toLowerCase().endsWith('.json')) return `${file} is not .json`;

  return null;
}

async function loadOne(root: FileSystemDirectoryHandle, name: string, file: string): Promise<[string, unknown]> {
  const refused = refusal(file);
  if (refused) throw new Error(`data ${name}: ${refused}`);

  const text = await textOf(root, file);
  if (text === null) throw new Error(`data ${name}: no file ${file}`);

  try {
    return [name, JSON.parse(text)];
  } catch (error) {
    throw new Error(`data ${name} (${file}): ${(error as Error).message}`);
  }
}

export async function loadDataVars(root: FileSystemDirectoryHandle, canvas: Canvas): Promise<DataVars> {
  const loaded = await Promise.allSettled(dataFiles(canvas).map(([name, file]) => loadOne(root, name, file)));

  return {
    vars: Object.fromEntries(loaded.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))),
    errors: loaded.flatMap((result) => (result.status === 'rejected' ? [(result.reason as Error).message] : [])),
  };
}

// A data entry shadows a var of the same name.
export const boardVars = (canvas: Canvas, data: Record<string, unknown>): Record<string, unknown> => ({
  ...objectOr(canvas.vars),
  ...data,
});
