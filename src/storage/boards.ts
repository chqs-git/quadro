import { rev, format, validate, untitled } from '../core.ts';
import type { Canvas } from '../canvas/types.ts';
import { parentOf } from '../canvas/parent.ts';
import { readFile, writeFile, fileExists, listFileNames } from './files.ts';

export interface StoredBoard {
  canvas: Canvas;
  rev: string;
}

export type SaveOutcome = { kind: 'saved'; rev: string } | { kind: 'conflict'; theirs: StoredBoard };

const BOARD_SUFFIX = '.canvas';

export const boardFile = (id: string): string => `${id}${BOARD_SUFFIX}`;

export async function listBoards(root: FileSystemDirectoryHandle): Promise<string[]> {
  return (await listFileNames(root))
    .filter((name) => name.endsWith(BOARD_SUFFIX))
    .map((name) => name.slice(0, -BOARD_SUFFIX.length));
}

export interface ListedBoard {
  id: string;
  parent: string | null;
}

export async function listBoardsWithParents(root: FileSystemDirectoryHandle): Promise<ListedBoard[]> {
  return Promise.all(
    (await listBoards(root)).map(async (id) => {
      const text = await (await readFile(root, boardFile(id)))?.text();

      try {
        return { id, parent: text ? parentOf(JSON.parse(text)) : null };
      } catch {
        return { id, parent: null };
      }
    }),
  );
}

export function parseBoard(text: string, id: string): StoredBoard {
  try {
    const parsed = JSON.parse(text) as Partial<Canvas>;
    const canvas: Canvas = { ...parsed, nodes: parsed.nodes ?? [], edges: parsed.edges ?? [] };

    return { canvas, rev: rev(canvas) };
  } catch (error) {
    throw new Error(`${id} is not a canvas: ${(error as Error).message}`);
  }
}

export async function readBoard(root: FileSystemDirectoryHandle, id: string): Promise<StoredBoard> {
  const file = await readFile(root, boardFile(id));
  if (!file) throw new Error(`no board ${id}`);

  return parseBoard(await file.text(), id);
}

export async function boardModifiedAt(root: FileSystemDirectoryHandle, id: string): Promise<number | null> {
  return (await readFile(root, boardFile(id)))?.lastModified ?? null;
}

export async function writeBoard(root: FileSystemDirectoryHandle, id: string, canvas: Canvas): Promise<string> {
  const errors = validate(canvas);
  if (errors.length > 0) throw new Error(`refused the save: ${errors.join('; ')}`);

  await writeFile(root, boardFile(id), format(canvas));

  return rev(canvas);
}

export async function saveBoard(
  root: FileSystemDirectoryHandle,
  id: string,
  canvas: Canvas,
  baseRev: string,
): Promise<SaveOutcome> {
  const current = await readBoard(root, id);
  if (current.rev !== baseRev) return { kind: 'conflict', theirs: current };

  return { kind: 'saved', rev: await writeBoard(root, id, canvas) };
}

export async function createBoard(root: FileSystemDirectoryHandle): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const id = untitled(attempt);

    if (!(await fileExists(root, boardFile(id)))) {
      await writeBoard(root, id, { nodes: [], edges: [] });

      return id;
    }
  }
}
