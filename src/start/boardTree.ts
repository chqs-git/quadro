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
