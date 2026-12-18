import { flushSync, tick } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { Effect, Motion, Visual } from '../script/api.ts';
import type { Animator, Commit } from '../script/engine.ts';

// What a node or edge draws with: it plays `visual` itself, or returns nothing when it is not drawn.
export interface Target {
  animate: (visual: Visual, timing: KeyframeAnimationOptions) => Animation[];
  // The element whose `translate` says where the thing is drawn.
  element: () => Element | undefined;
}

interface Playing {
  script: string;
  node: string;
  to: Visual;
  animations: Animation[];
  cancelled: boolean;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const moves = (motion: Motion): boolean => motion.to.x !== undefined || motion.to.y !== undefined;

function translateOf(element: Element): { x: number; y: number } {
  const value = getComputedStyle(element).translate;
  const [x = 0, y = 0] = value === 'none' ? [] : value.split(' ').map(parseFloat);

  return { x, y };
}

// xyflow draws a new edge a frame or more after the write that adds it.
const ATTACH_FRAMES = 10;
const nextFrame = (): Promise<number> => new Promise((done) => requestAnimationFrame(done));

const never = (): Promise<never> => new Promise(() => {});
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

// What scripts show over the document. Never written to it, so a pulse loop leaves `rev` alone.
export class VisualLayer implements Animator {
  private readonly overrides = new SvelteMap<string, { script: string; visual: Visual }>();
  private readonly targets = new Map<string, Target>();
  private readonly playing = new Set<Playing>();
  private readonly views = new Set<{ script: string; cancelled: boolean }>();
  // Where each shifted node is drawn right now, so its edges can follow it mid-slide.
  private readonly offsets = new SvelteMap<string, { x: number; y: number }>();
  private frame = 0;
  private readonly write: (effect: Effect) => void;
  readonly resume: (run: (commit: Commit) => void) => void;
  private readonly camera: (nodes: string[], ms: number) => void;

  constructor(write: (effect: Effect) => void, resume: (run: (commit: Commit) => void) => void, camera: (nodes: string[], ms: number) => void) {
    this.write = write;
    this.resume = resume;
    this.camera = camera;
  }

  get(node: string): Visual | undefined {
    return this.overrides.get(node)?.visual;
  }

  offset(node: string): { x: number; y: number } | undefined {
    return this.offsets.get(node);
  }

  // Where a sliding node is headed, so a camera move started beside the slide frames where it lands.
  destination(node: string): { x?: number; y?: number } | undefined {
    for (const entry of this.playing) if (entry.node === node && !entry.cancelled && (entry.to.x !== undefined || entry.to.y !== undefined)) return entry.to;
  }

  attach(node: string, target: Target): () => void {
    this.targets.set(node, target);

    return () => {
      if (this.targets.get(node) === target) this.targets.delete(node);
    };
  }

  async play(script: string, motion: Motion): Promise<void> {
    if (motion.view) return this.view(script, motion.view, motion);
    // An instant set lands before the next render, so a node a script has just added never flashes.
    if (motion.ms === 0 && motion.delay === 0 && !motion.then) return this.settle(script, motion);

    const entry: Playing = { script, node: motion.node, to: motion.to, animations: [], cancelled: false };
    this.playing.add(entry);

    try {
      await tick();
      const reduced = matchMedia(REDUCED_MOTION).matches;
      const timing: KeyframeAnimationOptions = {
        duration: motion.ms,
        delay: motion.delay,
        easing: motion.easing,
        iterations: motion.iterations,
        direction: motion.alternate ? 'alternate' : 'normal',
        fill: 'forwards',
      };

      // What was added in the same write may take a few frames to be drawn and attach.
      for (let frame = 0; !reduced && frame < ATTACH_FRAMES; frame += 1) {
        if (entry.cancelled) return never();

        entry.animations = this.targets.get(motion.node)?.animate({ ...this.get(motion.node), ...motion.to }, timing) ?? [];
        if (entry.animations.length > 0) break;
        await nextFrame();
      }
      if (entry.cancelled) return never();

      if (entry.animations.length === 0) {
        // Off screen it still takes its time, so what waits on it keeps its place; a loop is not shown.
        if (!Number.isFinite(motion.iterations)) return never();
        if (!reduced) await sleep(motion.delay + motion.ms * motion.iterations);
        if (entry.cancelled) return never();
      } else {
        if (moves(motion)) this.follow();
        await Promise.all(entry.animations.map((animation) => animation.finished));
      }

      this.settle(script, motion);
      // The static style takes over before the animation lets go, so nothing jumps.
      flushSync();
      for (const animation of entry.animations) animation.cancel();
      if (moves(motion)) this.measure();
    } finally {
      this.playing.delete(entry);
      this.follow();
    }
  }

  // Lands on time even if the viewer grabs the board mid-move, so a chain never stalls.
  private async view(script: string, nodes: string[], motion: Motion): Promise<void> {
    const entry = { script, cancelled: false };
    this.views.add(entry);

    try {
      const reduced = matchMedia(REDUCED_MOTION).matches;
      await tick();
      if (!reduced) await sleep(motion.delay);
      if (entry.cancelled) return never();

      this.camera(nodes, reduced ? 0 : motion.ms);
      if (!reduced) await sleep(motion.ms);
      if (entry.cancelled) return never();
    } finally {
      this.views.delete(entry);
    }
  }

  clear(script: string): void {
    this.drop((owner) => owner === script);
    for (const view of this.views) if (view.script === script) view.cancelled = true;
  }

  // A deleted node or edge takes its overrides, and any move still on its way, with it.
  keep(ids: ReadonlySet<string>): void {
    this.drop((_, id) => !ids.has(id));
  }

  private drop(match: (script: string, node: string) => boolean): void {
    for (const entry of this.playing) {
      if (!match(entry.script, entry.node)) continue;

      entry.cancelled = true;
      for (const animation of entry.animations) animation.cancel();
    }
    this.follow();
    for (const [node, { script }] of this.overrides) if (match(script, node)) this.overrides.delete(node);
  }

  // Measures every frame while something slides, then once more so a node at rest reads true.
  private follow(): void {
    if (this.frame) return;

    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.measure();
      if ([...this.playing].some((entry) => entry.animations.length > 0 && !entry.cancelled)) this.follow();
    });
  }

  private measure(): void {
    const shifted = new Set([...this.offsets.keys(), ...[...this.playing].map((entry) => entry.node)]);
    for (const [node, { visual }] of this.overrides) if (visual.x !== undefined || visual.y !== undefined) shifted.add(node);

    for (const node of shifted) {
      const element = this.targets.get(node)?.element();
      const { x, y } = element ? translateOf(element) : { x: 0, y: 0 };
      const known = this.offsets.get(node);

      if (x === 0 && y === 0) this.offsets.delete(node);
      else if (known?.x !== x || known?.y !== y) this.offsets.set(node, { x, y });
    }
  }

  private settle(script: string, motion: Motion): void {
    const backAtStart = motion.alternate && motion.iterations % 2 === 0;
    const visual = { ...this.get(motion.node), ...(backAtStart ? {} : motion.to) };

    if (motion.then) {
      this.write(motion.then);
      delete visual.x;
      delete visual.y;
    }
    this.overrides.set(motion.node, { script, visual });
  }
}
