import variant from '@jitl/quickjs-wasmfile-release-sync';
import {
  memoizePromiseFactory,
  newQuickJSWASMModuleFromVariant,
  type QuickJSContext,
  type QuickJSHandle,
  type QuickJSRuntime,
  type QuickJSWASMModule,
  type VmCallResult,
} from 'quickjs-emscripten-core';
import type { Canvas } from '../canvas/types.ts';
import { disposePanel, installApi, LANDING, slot, type Effect, type Host, type Landing, type Motion, type Registry, type Value, type Widget } from './api.ts';

// A handler runs on the page's thread, so `while (true) {}` would freeze the tab without this.
export const DEADLINE_MS = 50;
const MEMORY_LIMIT = 32 * 1024 * 1024;
const STACK_LIMIT = 512 * 1024;

// Applies one script's effects to the document and says why it refused, if it did.
export type Commit = (effects: Effect[]) => string | null;

// Plays what scripts ask to see, off the document; `clear` undoes everything one script showed.
export interface Animator {
  // Settles once the motion lands; never, if it is cleared or loops.
  play(script: string, motion: Motion): Promise<void>;
  clear(script: string): void;
  // Runs a landed motion's `.then` inside a commit, the way a click handler runs.
  resume(run: (commit: Commit) => void): void;
}

const still: Animator = { play: () => new Promise(() => {}), clear() {}, resume() {} };

interface Run extends Registry {
  vm: QuickJSContext;
}

interface Loaded {
  source: string;
  // Why `source` is not what runs; it stays until an edit compiles, whatever the old handlers do.
  broken: string | null;
  error: string | null;
  run: Run | null;
}

const quickjs = memoizePromiseFactory(() => newQuickJSWASMModuleFromVariant(variant));

export const newScriptEngine = async (animator = still): Promise<ScriptEngine> => new ScriptEngine(await quickjs(), animator);

const nowSecs = (): number => Math.floor(Date.now() / 1000);

function drop(run: Run | null): void {
  if (!run) return;

  for (const handler of [...run.clicks.values()].flat()) handler.dispose();
  for (const timer of run.timers) timer.handler.dispose();
  for (const landing of run.landings.values()) for (const { callback } of landing.waiters) callback?.dispose();
  for (const panel of run.panels.values()) disposePanel(panel);
  run.vm.dispose();
}

function landingOf(run: Run, value: QuickJSHandle): Landing | undefined {
  if (run.vm.typeof(value) !== 'object' || run.vm.dump(value) === null) return undefined;

  return run.vm.getProp(value, LANDING).consume((id) => (run.vm.typeof(id) === 'number' ? run.landings.get(run.vm.getNumber(id)) : undefined));
}

function describe(name: string, thrown: { name?: string; message?: string; stack?: string } | unknown): string {
  if (typeof thrown !== 'object' || thrown === null) return `${name}: ${String(thrown)}`;

  const { name: kind = 'Error', message = '', stack = '' } = thrown as { name?: string; message?: string; stack?: string };
  if (message === 'interrupted') return `${name}: ran past ${DEADLINE_MS} ms`;

  const line = /:(\d+)(?::\d+)?\)?\s*$/m.exec(stack)?.[1];

  return `${name}: ${kind}: ${message}${line ? ` (line ${line})` : ''}`;
}

// One runtime per open board; each script gets its own context, so a broken one disables only itself.
export class ScriptEngine {
  readonly host: Host = { effects: [], retired: [], motions: [], env: { at: 0, colors: [], data: new Map(), vars: {} } };
  private readonly runtime: QuickJSRuntime;
  private readonly scripts = new Map<string, Loaded>();
  private readonly animator: Animator;
  private deadline = 0;

  constructor(module: QuickJSWASMModule, animator: Animator) {
    this.animator = animator;
    this.runtime = module.newRuntime();
    this.runtime.setMemoryLimit(MEMORY_LIMIT);
    this.runtime.setMaxStackSize(STACK_LIMIT);
    this.runtime.setInterruptHandler(() => Date.now() > this.deadline);
  }

  // `force` reruns every top level, which is how one that read a file before it landed recovers.
  load(wanted: Record<string, string>, commit: Commit, force = false): void {
    for (const [name, loaded] of this.scripts) {
      if (name in wanted) continue;

      drop(loaded.run);
      this.animator.clear(name);
      this.scripts.delete(name);
    }

    for (const [name, source] of Object.entries(wanted).sort()) {
      const loaded = this.scripts.get(name);
      if (force || loaded?.source !== source) this.compile(name, source, loaded?.run ?? null, commit);
    }
  }

  handles(node: string): boolean {
    return [...this.scripts.values()].some((loaded) => loaded.run?.clicks.has(node));
  }

  fire(node: string, commit: Commit): void {
    const at = nowSecs();

    for (const [name, loaded] of this.scripts) {
      const handlers = loaded.run?.clicks.get(node);
      if (handlers) loaded.error = this.runHandlers(name, loaded.run!, handlers.map((handler) => [at, handler]), commit);
    }
  }

  panels(): { script: string; title: string; widgets: Widget[] }[] {
    return [...this.scripts].flatMap(([script, loaded]) =>
      [...(loaded.run?.panels ?? [])].map(([title, { widgets }]) => ({ script, title, widgets })),
    );
  }

  // A bound widget writes its var, then its callback runs; both land as one change.
  act(script: string, title: string, action: number, value: Value, commit: Commit): void {
    const loaded = this.scripts.get(script);
    const run = loaded?.run;
    const wired = run?.panels.get(title)?.actions[action];
    if (!run || !wired) return;

    if (wired.bind !== null) this.host.effects.push({ kind: 'var', name: wired.bind, value: String(value) });
    loaded.error = this.runHandlers(script, run, wired.handler ? [[nowSecs(), wired.handler, value]] : [], commit);
  }

  // Asked without running anything, so a quiet check leaves the document alone.
  due(at: number): boolean {
    return [...this.scripts.values()].some((loaded) => loaded.run?.timers.some((timer) => slot(timer.every, at) !== timer.fired));
  }

  tick(at: number, commit: Commit): void {
    for (const [name, loaded] of this.scripts) {
      if (!loaded.run) continue;

      const due: [number, QuickJSHandle][] = [];
      for (const timer of loaded.run.timers) {
        const current = slot(timer.every, at);
        if (current === timer.fired) continue;

        timer.fired = current;
        due.push([current * timer.every, timer.handler]);
      }
      if (due.length > 0) loaded.error = this.runHandlers(name, loaded.run, due, commit);
    }
  }

  errors(): Record<string, string> {
    return Object.fromEntries(
      [...this.scripts].flatMap(([name, loaded]) => {
        const shown = loaded.broken ?? loaded.error;

        return shown ? [[name, shown]] : [];
      }),
    );
  }

  // `on_click` on a deleted node compiles and silently does nothing, so the editor has to say so.
  dangling(name: string, nodes: ReadonlySet<string>): string[] {
    return [...(this.scripts.get(name)?.run?.clicks.keys() ?? [])].filter((id) => !nodes.has(id)).sort();
  }

  dispose(): void {
    for (const loaded of this.scripts.values()) drop(loaded.run);
    this.scripts.clear();
    this.runtime.dispose();
  }

  // The old handlers stay live until the new top level runs clean and its effects apply.
  private compile(name: string, source: string, old: Run | null, commit: Commit): void {
    this.host.env.at = nowSecs();
    const vm = this.runtime.newContext();
    const run: Run = { vm, clicks: new Map(), timers: [], landings: new Map(), panels: new Map() };
    installApi(vm, run, this.host);

    const error = this.call(name, vm, () => vm.evalCode(source, name)) ?? this.flush(commit);
    const [kept, dropped] = error ? [old, run] : [run, old];
    drop(dropped);
    if (error) this.host.motions.length = 0;
    else {
      this.animator.clear(name);
      this.play(name, run);
    }
    this.scripts.set(name, { source, broken: error, error: null, run: kept });
  }

  private runHandlers(name: string, run: Run, calls: [number, QuickJSHandle, Value?][], commit: Commit): string | null {
    let failed: string | null = null;
    const { vm } = run;

    for (const [at, handler, value] of calls) {
      this.host.env.at = at;
      const args = value === undefined ? [] : [typeof value === 'string' ? vm.newString(value) : typeof value === 'number' ? vm.newNumber(value) : value ? vm.true : vm.false];
      failed = this.call(name, vm, () => vm.callFunction(handler, vm.undefined, ...args)) ?? failed;
      for (const arg of args) arg.dispose();
    }
    const applied = this.flush(commit);
    this.play(name, run);

    return failed ?? applied;
  }

  private call(name: string, vm: QuickJSContext, run: () => VmCallResult<QuickJSHandle>): string | null {
    this.deadline = Date.now() + DEADLINE_MS;
    const result = run();
    this.retire();

    if (!result.error) {
      result.value.dispose();

      return null;
    }

    const thrown = vm.dump(result.error);
    result.error.dispose();

    return describe(name, thrown);
  }

  private play(name: string, run: Run): void {
    for (const { motion, landing } of this.host.motions.splice(0)) {
      this.animator.play(name, motion).then(
        () => this.land(name, run, landing),
        () => {},
      );
    }
  }

  private land(name: string, run: Run, landing: Landing): void {
    this.animator.resume((commit) => {
      const loaded = this.scripts.get(name);
      if (loaded?.run !== run) return;

      const failed = this.runWaiters(name, run, landing);
      const applied = this.flush(commit);
      this.play(name, run);
      loaded.error = failed ?? applied;
    });
  }

  // A callback that returns another landing passes its own `next` on to wait for that one.
  private runWaiters(name: string, run: Run, landing: Landing): string | null {
    run.landings.delete(landing.id);
    let failed: string | null = null;

    for (const { callback, next } of landing.waiters.splice(0)) {
      if (!callback) {
        failed = this.runWaiters(name, run, next) ?? failed;
        continue;
      }

      this.deadline = Date.now() + DEADLINE_MS;
      const result = run.vm.callFunction(callback, run.vm.undefined);
      callback.dispose();
      this.retire();
      if (result.error) {
        failed = describe(name, run.vm.dump(result.error));
        result.error.dispose();
        continue;
      }

      const chained = result.value.consume((value) => landingOf(run, value));
      if (chained) chained.waiters.push({ callback: null, next });
      else failed = this.runWaiters(name, run, next) ?? failed;
    }

    return failed;
  }

  private retire(): void {
    for (const panel of this.host.retired.splice(0)) disposePanel(panel);
  }

  // Effects land after the handler returns, as one document change per script.
  private flush(commit: Commit): string | null {
    const effects = this.host.effects.splice(0);

    return effects.length > 0 ? commit(effects) : null;
  }
}

const objectOr = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

// Scripts live under `extboard.scripts`, a top-level key Obsidian leaves alone.
export const scriptsOf = (canvas: Canvas): Record<string, string> =>
  Object.fromEntries(
    Object.entries(objectOr(objectOr(canvas.extboard).scripts)).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );

export function withScript(canvas: Canvas, name: string, source: string): Canvas {
  const extboard = objectOr(canvas.extboard);

  return { ...canvas, extboard: { ...extboard, scripts: { ...objectOr(extboard.scripts), [name]: source } } };
}

export function freshScriptName(canvas: Canvas): string {
  const taken = scriptsOf(canvas);
  let n = 1;
  while (`script-${n}` in taken) n += 1;

  return `script-${n}`;
}
