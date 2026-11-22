import type { Canvas } from '../canvas/types.ts';
import { readBoard, saveBoard, type StoredBoard } from '../storage/boards.ts';
import { announceWrite, watchBoard } from '../storage/watch.ts';
import { UndoHistory } from './history.ts';

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'conflict' | 'failed';

const SAVE_DELAY_MS = 500;

export class BoardSession {
  canvas: Canvas = $state.raw({ nodes: [], edges: [] });
  status: SaveStatus = $state('saved');
  conflict: StoredBoard | null = $state.raw(null);
  error = $state('');

  readonly id: string;
  // Without a root the board is a view: edits stay in memory, never saved, never undone.
  readonly readOnly: boolean;
  private readonly root: FileSystemDirectoryHandle | null;
  private baseRev: string;
  private history = new UndoHistory();
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private stopWatching: () => void;
  private coalescing: string | null = null;
  // Not `status`: an edit during a save sets that back to 'pending' while the write is still in flight.
  private saving: Promise<void> | null = null;

  constructor(root: FileSystemDirectoryHandle | null, id: string, stored: StoredBoard) {
    this.root = root;
    this.readOnly = root === null;
    this.id = id;
    this.canvas = stored.canvas;
    this.baseRev = stored.rev;

    this.stopWatching = root ? watchBoard(root, id, () => void this.checkOutside()) : () => undefined;
  }

  // Applies sharing a `coalesce` key in a row are one undo step: a drag, not every frame of it.
  apply(edit: (canvas: Canvas) => Canvas, coalesce: string | null = null): void {
    const edited = edit(this.canvas);
    if (edited === this.canvas) return;

    if (!this.readOnly && (coalesce === null || coalesce !== this.coalescing)) this.history.record(this.canvas);
    this.coalescing = coalesce;
    this.replace(edited);
  }

  // The gesture is over, so the next apply is a step of its own even under the same key.
  settle(): void {
    this.coalescing = null;
  }

  undo(): void {
    this.coalescing = null;
    const previous = this.history.undo(this.canvas);
    if (previous) this.replace(previous);
  }

  redo(): void {
    this.coalescing = null;
    const next = this.history.redo(this.canvas);
    if (next) this.replace(next);
  }

  takeTheirs(): void {
    if (!this.conflict) return;

    this.adopt(this.conflict);
  }

  keepMine(): void {
    if (!this.conflict) return;

    this.baseRev = this.conflict.rev;
    this.conflict = null;

    this.scheduleSave();
  }

  dispose(): void {
    this.stopWatching();

    if (this.status === 'pending') void this.save();
    clearTimeout(this.saveTimer);
  }

  private replace(canvas: Canvas): void {
    this.canvas = canvas;
    this.scheduleSave();
  }

  adopt(stored: StoredBoard): void {
    clearTimeout(this.saveTimer);

    this.canvas = stored.canvas;
    this.baseRev = stored.rev;
    this.conflict = null;
    this.status = 'saved';
  }

  private scheduleSave(): void {
    if (this.conflict || this.readOnly) return;

    this.status = 'pending';
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), SAVE_DELAY_MS);
  }

  // One save at a time; edits that land meanwhile are picked up when it finishes.
  private save(): Promise<void> {
    this.saving ??= this.write().finally(() => (this.saving = null));

    return this.saving;
  }

  private async write(): Promise<void> {
    if (!this.root) return;

    this.status = 'saving';
    const saving = this.canvas;

    try {
      const outcome = await saveBoard(this.root, this.id, saving, this.baseRev);

      if (outcome.kind === 'conflict') {
        this.conflict = outcome.theirs;
        this.status = 'conflict';

        return;
      }

      this.baseRev = outcome.rev;
      this.error = '';
      this.status = this.canvas === saving ? 'saved' : 'pending';

      announceWrite(this.id);
      if (this.status === 'pending') this.scheduleSave();
    } catch (error) {
      this.error = (error as Error).message;
      this.status = 'failed';
    }
  }

  private async checkOutside(): Promise<void> {
    if (!this.root || this.saving || this.conflict) return;

    const base = this.baseRev;
    const theirs = await readBoard(this.root, this.id).catch(() => null);
    // A save that started or finished during the read makes what it read stale.
    if (!theirs || theirs.rev === this.baseRev || this.saving || this.baseRev !== base) return;

    if (this.status === 'pending' || this.status === 'failed') {
      this.conflict = theirs;
      this.status = 'conflict';

      return;
    }

    this.adopt(theirs);
  }
}

export async function openSession(root: FileSystemDirectoryHandle, id: string, readOnly = false): Promise<BoardSession> {
  return new BoardSession(readOnly ? null : root, id, await readBoard(root, id));
}
