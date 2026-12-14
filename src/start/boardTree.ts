import type { ListedBoard } from '../storage/boards.ts';

export interface BoardBranch {
  id: string;
  inner: BoardBranch[];
}

export function boardTree(boards: readonly ListedBoard[]): BoardBranch[] {
  const ids = new Set(boards.map((board) => board.id));

  const isRoot = (board: ListedBoard): boolean => board.parent === null || board.parent === board.id || !ids.has(board.parent);
  const branch = (id: string, visited: ReadonlySet<string>): BoardBranch => ({
    id,
    inner: boards
      .filter((board) => board.parent === id && !visited.has(board.id))
      .map((board) => branch(board.id, new Set([...visited, board.id]))),
  });

  return boards.filter(isRoot).map((board) => branch(board.id, new Set([board.id])));
}

export interface Group<T> {
  name: string;
  boards: T[];
}

// The start screen's sidebar: one list per group, in name order.
export function byGroup<T>(boards: readonly T[], groupOf: (board: T) => string | null): Group<T>[] {
  const named = new Map<string, T[]>();
  for (const board of boards) {
    const name = groupOf(board);
    if (name) named.set(name, [...(named.get(name) ?? []), board]);
  }

  return [...named].sort(([a], [b]) => a.localeCompare(b)).map(([name, inside]) => ({ name, boards: inside }));
}
