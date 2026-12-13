import type { Canvas } from '../canvas/types.ts';
import { readBoard, saveBoard, type StoredBoard } from '../storage/boards.ts';
import { announceWrite, watchBoard } from '../storage/watch.ts';
import { hasUnsent, pullBoard, pushBoard } from '../storage/share.ts';
import { UndoHistory } from './history.ts';

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'conflict' | 'failed';

const SAVE_DELAY_MS = 500;
const PUSH_DELAY_MS = 3000;
const PULL_MS = 5000;

export class BoardSession {
  canvas: Canvas = $state.raw({ nodes: [], edges: [] });
  status: SaveStatus = $state('saved');
  conflict: StoredBoard | null = $state.raw(null);
  error = $state('');
  // Viewers are behind; the local save is fine.
  pushError = $state('');

  readonly id: string;
  // A view: edits stay in memory, never saved, never undone. It still follows what lands in `root`.
  readonly readOnly: boolean;
  private readonly root: FileSystemDirectoryHandle | null;
  private baseRev: string;
  private history = new UndoHistory();
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private stopWatching: () => void;
  private coalescing: string | null = null;
  // Not `status`: an edit during a save sets that back to 'pending' while the write is still in flight.
  private saving: Promise<void> | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | undefined;
  // Pulls ride the same chain, so a pull never lands while our own snapshot is on its way.
  private pushing: Promise<void> = Promise.resolve();
  // Saved here but not yet on the share: someone else's edit arriving now is a conflict.
  private unpushed = false;
  private pullTimer: ReturnType<typeof setInterval> | undefined;
  private readonly retryPush = (): void => {
    if (this.pushError) this.pushSoon();
  };

  constructor(root: FileSystemDirectoryHandle | null, id: string, stored: StoredBoard, readOnly = root === null) {
    this.root = root;
    this.readOnly = readOnly;
    this.id = id;
    this.canvas = stored.canvas;
    this.baseRev = stored.rev;

    this.stopWatching = root ? watchBoard(root, id, () => void this.checkOutside()) : () => undefined;
    if (!readOnly) addEventListener('online', this.retryPush);
    if (root && !readOnly) {
      this.pullTimer = setInterval(() => document.visibilityState === 'visible' && this.pull(), PULL_MS);
      // Sent before anything is pulled, so someone else's newer version meets them as a conflict, not an overwrite.
      this.pushing = hasUnsent(root, id).then((unsent) => void (unsent && this.sendNow()), () => undefined);
    }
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
    this.pushSoon();
  }

  keepMine(): void {
    if (!this.conflict) return;

    this.baseRev = this.conflict.rev;
    this.conflict = null;

    this.scheduleSave();
  }

  // Waits out the pending save, for a step that moves the file from under it.
  async flush(): Promise<void> {
    clearTimeout(this.saveTimer);
    if (this.status === 'pending') await this.save();
    else await this.saving;
  }

  dispose(): void {
    this.stopWatching();
    if (!this.readOnly) removeEventListener('online', this.retryPush);
    clearInterval(this.pullTimer);
    if (this.pushTimer !== undefined) this.push();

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

  private pushSoon(): void {
    if (this.readOnly) return;

    this.unpushed = true;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.push(), PUSH_DELAY_MS);
  }

  private push(): void {
    clearTimeout(this.pushTimer);
    this.pushTimer = undefined;
    const root = this.root!;

    this.pushing = this.pushing
      .then(() => pushBoard(root, this.id))
      .then(
        (accepted) => {
          this.pushError = '';
          if (!accepted) return this.takeIn().catch(() => undefined);

          this.unpushed = this.pushTimer !== undefined;
        },
        (error: Error) => void (this.pushError = error.message),
      );
  }

  private sendNow(): void {
    this.unpushed = true;
    this.push();
  }

  private pull(): void {
    this.pushing = this.pushing.then(() => this.takeIn()).catch(() => undefined);
  }

  // Someone else's edit lands on disk; over edits of ours the share has not seen, it is a conflict.
  private async takeIn(): Promise<void> {
    if (!this.root || this.conflict || this.saving) return;

    const theirs = await pullBoard(this.root, this.id);
    if (!theirs) return;

    announceWrite(this.id);
    if (this.status === 'saved' && !this.unpushed) return this.adopt(theirs);

    this.conflict = theirs;
    this.status = 'conflict';
  }

  private async write(): Promise<void> {
    if (!this.root || this.readOnly) return;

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
      this.pushSoon();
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
    this.pushSoon();
  }
}

export async function openSession(root: FileSystemDirectoryHandle, id: string, readOnly = false): Promise<BoardSession> {
  return new BoardSession(root, id, await readBoard(root, id), readOnly);
}
