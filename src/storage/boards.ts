import { rev, format, validate, untitled, childOf, innerId, isSpaceId, reparented } from '../core.ts';
import type { Canvas } from '../canvas/types.ts';
import { parentOf, withGroup } from '../canvas/parent.ts';
import { readFile, writeFile, fileExists, listFileNames, removeFile } from './files.ts';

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
  canvas?: Canvas;
}

export async function listBoardsWithParents(root: FileSystemDirectoryHandle): Promise<ListedBoard[]> {
  return Promise.all(
    (await listBoards(root)).map(async (id) => {
      try {
        const { canvas } = await readBoard(root, id);

        return { id, parent: parentOf(canvas), canvas };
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

// A board called `name` inside `parent`, starting in its parent's themes.
export async function createInnerBoard(root: FileSystemDirectoryHandle, parent: string, name: string): Promise<string> {
  const id = innerId(parent, name);
  if (!isSpaceId(name) || !isSpaceId(id)) throw new Error(`${name} is not a usable name`);
  if (await fileExists(root, boardFile(id))) throw new Error(`${name} already exists here`);

  await writeBoard(root, id, childOf(parent, (await readBoard(root, parent)).canvas));

  return id;
}

// The boards made inside `from` follow it; a link to it elsewhere is left dangling.
export async function renameBoard(root: FileSystemDirectoryHandle, from: string, to: string): Promise<void> {
  if (!isSpaceId(to)) throw new Error(`${to} is not a usable name`);
  if (from === to) return;
  if (await fileExists(root, boardFile(to))) throw new Error(`${to} already exists`);

  const file = await readFile(root, boardFile(from));
  if (!file) throw new Error(`no board ${from}`);

  await writeFile(root, boardFile(to), file);
  await removeFile(root, boardFile(from));

  for (const child of await listBoards(root)) {
    const moved = reparented((await readBoard(root, child)).canvas, from, to);
    if (moved) await writeBoard(root, child, moved);
  }
}

export async function moveToGroup(root: FileSystemDirectoryHandle, id: string, group: string | null): Promise<void> {
  await writeBoard(root, id, withGroup((await readBoard(root, id)).canvas, group));
}

// The boards made inside it go too, rather than surfacing as orphans at the top level.
export async function deleteBoard(root: FileSystemDirectoryHandle, id: string): Promise<string[]> {
  const listed = await listBoardsWithParents(root);
  const doomed = [id];

  for (let at = 0; at < doomed.length; at++) {
    for (const board of listed) if (board.parent === doomed[at] && !doomed.includes(board.id)) doomed.push(board.id);
  }

  for (const board of doomed) await removeFile(root, boardFile(board));

  return doomed;
}

// Root first, ending at `id`; a cycle is the board alone.
export async function boardPath(root: FileSystemDirectoryHandle, id: string): Promise<string[]> {
  const path = [id];

  for (let parent = await parentOfBoard(root, id); parent !== null; parent = await parentOfBoard(root, parent)) {
    if (path.includes(parent)) return [id];

    path.unshift(parent);
  }

  return path;
}

async function parentOfBoard(root: FileSystemDirectoryHandle, id: string): Promise<string | null> {
  try {
    const parent = parentOf((await readBoard(root, id)).canvas);

    return parent !== null && (await fileExists(root, boardFile(parent))) ? parent : null;
  } catch {
    return null;
  }
}
