import { getContext, setContext } from 'svelte';
import type { VisualLayer } from './layer.svelte.ts';
import type { BoardTheme } from './theme.ts';

export interface BoardContext {
  readonly root: FileSystemDirectoryHandle;
  readonly theme: BoardTheme;
  readonly vars: Record<string, unknown>;
  readonly freshNodeId: string | null;
  readonly dropTargetId: string | null;
  // The group whose label is being typed, from a double-click, a menu or a fresh group.
  readonly labelling: string | null;
  readonly readOnly: boolean;
  readonly shift: boolean;
  readonly layer: VisualLayer;
  setNodeText(id: string, text: string): void;
  setGroupLabel(id: string, label: string): void;
  editLabel(id: string | null): void;
  setEdgeLabel(id: string, label: string): void;
  readonly leavingId: string | null;
  readonly fading: ReadonlySet<string>;
  commitGeometry(): void;
  // A group's resize scales everything inside it along with it.
  startResize(id: string): void;
  resize(id: string, size: { x: number; y: number; width: number; height: number }): void;
  endResize(): void;
  openBoard(id: string): void;
}

const KEY = Symbol('board');

export const provideBoard = (context: BoardContext): void => {
  setContext(KEY, context);
};

export const useBoard = (): BoardContext => getContext<BoardContext>(KEY);
