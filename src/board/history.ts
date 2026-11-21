import type { Canvas } from '../canvas/types.ts';

const DEPTH = 50;

export class UndoHistory {
  private past: Canvas[] = [];
  private future: Canvas[] = [];

  record(before: Canvas): void {
    this.past.push(before);
    if (this.past.length > DEPTH) this.past.shift();

    this.future = [];
  }

  undo(current: Canvas): Canvas | null {
    const previous = this.past.pop();
    if (!previous) return null;

    this.future.push(current);

    return previous;
  }

  redo(current: Canvas): Canvas | null {
    const next = this.future.pop();
    if (!next) return null;

    this.past.push(current);

    return next;
  }
}
