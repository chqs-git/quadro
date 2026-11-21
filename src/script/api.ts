import type { QuickJSContext, QuickJSHandle } from 'quickjs-emscripten-core';
import { now } from '../core.ts';

// The whole of what a handler can write. Each is a write the API would accept from you anyway.
export type Effect =
  | { kind: 'theme'; name: string }
  | { kind: 'move'; node: string; x: number; y: number }
  | { kind: 'resize'; node: string; width: number; height: number }
  | { kind: 'color'; node: string; color: string }
  | { kind: 'text'; node: string; text: string }
  | { kind: 'var'; name: string; value: string };

export interface Env {
  // Epoch seconds `now()` answers: a timer's slot start, never a second read of the clock.
  at: number;
  colors: string[];
  // By file name, as the data block declares it; `undefined` until it has loaded.
  data: Map<string, unknown>;
}

export interface Timer {
  every: number;
  fired: number;
  handler: QuickJSHandle;
}

// What one script registered while its top level ran.
export interface Registry {
  clicks: Map<string, QuickJSHandle[]>;
  timers: Timer[];
}

export interface Host {
  effects: Effect[];
  env: Env;
}

// `every(0, ..)` would write the document on every check; a clock to the minute needs no finer.
const MIN_EVERY = 1;

export const slot = (every: number, at: number): number => Math.floor(at / every);

export function installApi(vm: QuickJSContext, registry: Registry, host: Host): void {
  const str = (handle: QuickJSHandle, what: string): string => {
    if (vm.typeof(handle) !== 'string') throw new TypeError(`${what} must be a string`);

    return vm.getString(handle);
  };
  const int = (handle: QuickJSHandle, what: string): number => {
    const value = vm.typeof(handle) === 'number' ? vm.getNumber(handle) : NaN;
    if (!Number.isSafeInteger(value)) throw new TypeError(`${what} must be a whole number`);

    return value;
  };
  const fn = (handle: QuickJSHandle): QuickJSHandle => {
    if (vm.typeof(handle) !== 'function') throw new TypeError('handler must be a function');

    return handle.dup();
  };
  const define = (name: string, body: (...args: QuickJSHandle[]) => QuickJSHandle | void): void =>
    vm.newFunction(name, body).consume((handle) => vm.setProp(vm.global, name, handle));
  const effect = (name: string, make: (...args: QuickJSHandle[]) => Effect): void =>
    define(name, (...args) => void host.effects.push(make(...args)));

  define('on_click', (node, handler) => {
    const id = str(node, 'node');
    registry.clicks.set(id, [...(registry.clicks.get(id) ?? []), fn(handler)]);
  });

  // Every open client runs its own timer on the same wall-clock slots, so they agree on what to write.
  define('every', (secs, handler) => {
    const every = Math.max(MIN_EVERY, int(secs, 'seconds'));
    registry.timers.push({ every, fired: slot(every, Date.now() / 1000), handler: fn(handler) });
  });

  define('now', (format) => vm.newString(now(str(format, 'format'), host.env.at)));

  define('theme_color', (index) => {
    const { colors } = host.env;
    const at = int(index, 'slot');
    if (at < 0 || colors.length === 0) throw new RangeError(`theme_color: no colour in slot ${at}`);

    return vm.newString(colors[at % colors.length]);
  });

  define('read_json', (file) => {
    const name = str(file, 'file');
    if (!host.env.data.has(name)) throw new Error(`read_json: ${name} is not in the data block`);

    const value = host.env.data.get(name);
    if (value === undefined) throw new Error(`read_json: ${name} has not loaded`);

    return vm.unwrapResult(vm.evalCode(`(${JSON.stringify(value)})`));
  });

  effect('set_theme', (name) => ({ kind: 'theme', name: str(name, 'theme') }));
  effect('move_node', (node, x, y) => ({ kind: 'move', node: str(node, 'node'), x: int(x, 'x'), y: int(y, 'y') }));
  effect('resize_node', (node, width, height) => ({
    kind: 'resize',
    node: str(node, 'node'),
    width: int(width, 'width'),
    height: int(height, 'height'),
  }));
  // `""` clears the colour; anything not a role, a preset or `#rrggbb` is refused by the write.
  effect('set_color', (node, color) => ({ kind: 'color', node: str(node, 'node'), color: str(color, 'color') }));
  effect('set_text', (node, text) => ({ kind: 'text', node: str(node, 'node'), text: str(text, 'text') }));
  effect('set_var', (name, value) => ({ kind: 'var', name: str(name, 'var'), value: str(value, 'value') }));
}
