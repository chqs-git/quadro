import { getContext, setContext } from 'svelte';
import type { VisualLayer } from './layer.svelte.ts';
import type { BoardTheme } from './theme.ts';

export interface BoardContext {
  readonly root: FileSystemDirectoryHandle;
  readonly theme: BoardTheme;
  readonly vars: Record<string, unknown>;
  readonly freshNodeId: string | null;
  readonly dropTargetId: string | null;
  readonly readOnly: boolean;
  readonly shift: boolean;
  readonly layer: VisualLayer;
  setNodeText(id: string, text: string): void;
  setGroupLabel(id: string, label: string): void;
  setEdgeLabel(id: string, label: string): void;
  commitGeometry(): void;
  openBoard(id: string): void;
}

const KEY = Symbol('board');

export const provideBoard = (context: BoardContext): void => {
  setContext(KEY, context);
};

export const useBoard = (): BoardContext => getContext<BoardContext>(KEY);
