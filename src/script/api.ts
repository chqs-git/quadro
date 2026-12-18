import type { QuickJSContext, QuickJSHandle } from 'quickjs-emscripten-core';
import { now, slotNamed } from '../core.ts';

// The whole of what a handler can write. Each is a write the API would accept from you anyway.
export type Effect =
  | { kind: 'theme'; name: string }
  | { kind: 'move'; node: string; x: number; y: number }
  | { kind: 'resize'; node: string; width: number; height: number }
  | { kind: 'color'; node: string; color: string }
  | { kind: 'text'; node: string; text: string }
  | { kind: 'var'; name: string; value: string }
  | { kind: 'add_node'; node: Record<string, unknown> }
  | { kind: 'remove_node'; node: string }
  | { kind: 'add_edge'; edge: Record<string, unknown> }
  | { kind: 'remove_edge'; edge: string };

// How a node looks over what the document says; `color` is a slot or `#rrggbb`, `draw` how much of an edge is drawn.
export interface Visual {
  x?: number;
  y?: number;
  opacity?: number;
  scale?: number;
  color?: string;
  draw?: number;
}

export interface Motion {
  node: string;
  to: Visual;
  ms: number;
  delay: number;
  easing: string;
  iterations: number;
  alternate: boolean;
  // The one document write a timed `move_node` makes once it lands.
  then?: Effect;
  // A camera move instead: the nodes to frame, all of them when empty.
  view?: string[];
}

export interface Env {
  // Epoch seconds `now()` answers: a timer's slot start, never a second read of the clock.
  at: number;
  colors: string[];
  // By file name, as the data block declares it; `undefined` until it has loaded.
  data: Map<string, unknown>;
  vars: Record<string, unknown>;
}

export interface Timer {
  every: number;
  fired: number;
  handler: QuickJSHandle;
}

// What a motion's `.then` waits on: each callback runs when it lands, then hands on to `next`.
export interface Landing {
  id: number;
  waiters: { callback: QuickJSHandle | null; next: Landing }[];
}

export type Value = string | number | boolean;

interface Field {
  label: string;
  bind: string | null;
  // Into its panel's `actions`.
  action: number;
}

export type Widget =
  | { type: 'text'; text: string }
  | { type: 'button'; label: string; action: number }
  | (Field & { type: 'slider'; min: number; max: number; step: number; value: number })
  | (Field & { type: 'toggle'; value: boolean })
  | (Field & { type: 'input'; value: string })
  | (Field & { type: 'select'; options: string[]; value: string })
  | { type: 'row' | 'column'; children: Widget[] }
  | { type: 'error'; message: string };

export interface Action {
  bind: string | null;
  handler: QuickJSHandle | null;
}

export interface Panel {
  widgets: Widget[];
  actions: Action[];
}

// What one script registered while its top level ran.
export interface Registry {
  clicks: Map<string, QuickJSHandle[]>;
  timers: Timer[];
  landings: Map<number, Landing>;
  // By title, in the order they were first made.
  panels: Map<string, Panel>;
}

export interface Host {
  effects: Effect[];
  // Panels a call replaced, freed once it returns: the handler still running may be one of theirs.
  retired: Panel[];
  motions: { motion: Motion; landing: Landing }[];
  env: Env;
}

export const LANDING = '__landing';

// `every(0, ..)` would write the document on every check; a clock to the minute needs no finer.
const MIN_EVERY = 1;
const EASINGS = new Set(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out']);
const PAINTABLE = /^(\d+|#[0-9a-f]{6})$/i;
const PULSE = { scale: 1.08, ms: 160 };
const APPEAR = { ms: 300, scale: 0.9 };
const VIEW_MS = 600;
const SLIDER = { min: 0, max: 100, step: 1 };
// A `length` the host loops over outside the deadline.
const MAX_WIDGETS = 200;

export const disposePanel = (panel: Panel): void => panel.actions.forEach((action) => action.handler?.dispose());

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
  const object = (handle: QuickJSHandle | undefined, what: string): Record<string, unknown> => {
    const value: unknown = handle === undefined ? undefined : vm.dump(handle);
    if (value === undefined) return {};
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${what} must be an object`);

    // `dump` goes through JSON, which turns `Infinity` into `null`.
    const fields = value as Record<string, unknown>;
    for (const key of Object.keys(fields)) {
      if (fields[key] === null) vm.getProp(handle!, key).consume((prop) => vm.typeof(prop) === 'number' && (fields[key] = vm.getNumber(prop)));
    }

    return fields;
  };
  const number = (value: unknown, what: string, min = -Infinity): number => {
    if (typeof value !== 'number' || Number.isNaN(value) || value < min) throw new TypeError(`${what} must be a number of at least ${min}`);

    return value;
  };
  const visual = (handle: QuickJSHandle): Visual => {
    const to: Visual = {};
    for (const [key, value] of Object.entries(object(handle, 'props'))) {
      if (key === 'color') {
        const slot = typeof value === 'string' ? slotNamed(value) : '';
        if (!PAINTABLE.test(slot)) throw new TypeError(`tween: ${String(value)} is not a colour`);
        to.color = slot;
      } else if (key === 'x' || key === 'y' || key === 'opacity' || key === 'scale' || key === 'draw') {
        if (!Number.isFinite(value)) throw new TypeError(`tween: ${key} must be a finite number`);
        to[key] = value as number;
      } else throw new TypeError(`tween: ${key} is not x, y, opacity, scale, color or draw`);
    }

    return to;
  };
  const timing = (ms: unknown, options: Record<string, unknown>) => {
    const { easing = 'ease', repeat = 0, alternate = false, delay = 0 } = options;
    if (typeof easing !== 'string' || !EASINGS.has(easing)) throw new TypeError(`easing must be one of ${[...EASINGS].join(', ')}`);
    if (typeof alternate !== 'boolean') throw new TypeError('alternate must be true or false');

    return {
      ms: number(ms, 'ms', 0),
      delay: number(delay, 'delay', 0),
      easing,
      iterations: 1 + number(repeat, 'repeat', 0),
      alternate,
    };
  };

  // Not a Promise: QuickJS would swallow a throw inside one, and a script's errors have to show.
  const landing = (): [Landing, QuickJSHandle] => {
    const made: Landing = { id: registry.landings.size, waiters: [] };
    while (registry.landings.has(made.id)) made.id += 1;
    registry.landings.set(made.id, made);

    const handle = vm.newObject();
    vm.newNumber(made.id).consume((id) => vm.setProp(handle, LANDING, id));
    vm.newFunction('then', (callback) => {
      const [next, chained] = landing();
      made.waiters.push({ callback: fn(callback), next });

      return chained;
    }).consume((then) => vm.setProp(handle, 'then', then));

    return [made, handle];
  };
  const animate = (motion: Motion): QuickJSHandle => {
    const [made, handle] = landing();
    host.motions.push({ motion, landing: made });

    return handle;
  };
  const record = (handle: QuickJSHandle, what: string): Record<string, unknown> => {
    const fields = object(handle, what);
    if (typeof fields.id !== 'string') throw new TypeError(`${what} needs a string id`);

    return fields;
  };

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

  define('tween', (node, props, ms, options) => {
    return animate({ node: str(node, 'node'), to: visual(props), ...timing(ms && vm.dump(ms), object(options, 'options')) });
  });

  // Out and back once, so it ends where it started and a loop of them never drifts.
  define('pulse', (node) => {
    return animate({ node: str(node, 'node'), to: { scale: PULSE.scale }, ms: PULSE.ms, delay: 0, easing: 'ease-out', iterations: 2, alternate: true });
  });

  // Only this viewer's view moves; the board is not written.
  define('zoom_to', (nodes, options) => {
    const value: unknown = nodes === undefined ? undefined : vm.dump(nodes);
    const view = value === undefined || value === null ? [] : typeof value === 'string' ? [value] : value;
    if (!Array.isArray(view) || !view.every((id) => typeof id === 'string')) throw new TypeError('zoom_to: nodes must be an id or a list of ids');

    const { ms = VIEW_MS, delay = 0 } = object(options, 'options');
    const timed = timing(ms, { delay });
    if (!Number.isFinite(timed.ms) || !Number.isFinite(timed.delay)) throw new RangeError('zoom_to: ms and delay must be finite');

    return animate({ node: '', to: {}, view, ...timed });
  });

  define('move_node', (node, x, y, options) => {
    const move: Effect = { kind: 'move', node: str(node, 'node'), x: int(x, 'x'), y: int(y, 'y') };
    const { ms, easing = 'ease', delay = 0 } = object(options, 'options');
    if (ms === undefined) return void host.effects.push(move);

    return animate({ node: move.node, to: { x: move.x, y: move.y }, ...timing(ms, { easing, delay }), then: move });
  });

  effect('set_theme', (name) => ({ kind: 'theme', name: str(name, 'theme') }));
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
  // Hidden before it is first drawn, then faded in; `{ ms: 0 }` just shows it.
  const appear = (id: string, hidden: Visual, shown: Visual, options: QuickJSHandle | undefined): QuickJSHandle => {
    const { ms = APPEAR.ms, easing = 'ease-out', delay = 0 } = object(options, 'options');
    const fade = { ...timing(ms, { easing, delay }), node: id };
    if (fade.ms === 0 && fade.delay === 0) return animate({ ...fade, to: {} });

    host.motions.push({ motion: { ...fade, to: hidden, ms: 0, delay: 0 }, landing: { id: -1, waiters: [] } });

    return animate({ ...fade, to: shown });
  };

  // Adding what exists replaces it and removing what is gone does nothing, so a scene can reset itself.
  define('add_node', (node, options) => {
    const fields = record(node, 'node');
    host.effects.push({ kind: 'add_node', node: fields });

    return appear(fields.id as string, { opacity: 0, scale: APPEAR.scale }, { opacity: 1, scale: 1 }, options);
  });
  define('add_edge', (edge, options) => {
    const fields = record(edge, 'edge');
    host.effects.push({ kind: 'add_edge', edge: fields });

    return appear(fields.id as string, { draw: 0 }, { draw: 1 }, options);
  });
  define('get_var', (name) => {
    const value = host.env.vars[str(name, 'var')];

    return value === undefined ? vm.undefined : vm.unwrapResult(vm.evalCode(`(${JSON.stringify(value)})`));
  });

  const isObject = (handle: QuickJSHandle): boolean => vm.typeof(handle) === 'object' && !vm.sameValue(handle, vm.null);
  // A bad widget becomes an error row in place, so one typo never takes the rest of the panel with it.
  const widget = (handle: QuickJSHandle, made: Panel & { left: number }): Widget => {
    try {
      if (!isObject(handle)) throw new TypeError('a widget must be an object');

      // One prop at a time: dumping a row would dump everything under it.
      const read = (key: string): unknown => vm.getProp(handle, key).consume((prop) => vm.dump(prop));
      const text = (key: string, fallback?: string): string => {
        const value = read(key) ?? fallback;
        if (typeof value !== 'string') throw new TypeError(`${key} must be a string`);

        return value;
      };
      const field = (callback: string): Field => {
        const bind = read('bind') === undefined ? null : text('bind');
        const label = text('label', '');
        const handler = vm.getProp(handle, callback).consume((prop) => (vm.typeof(prop) === 'undefined' ? null : fn(prop)));
        made.actions.push({ bind, handler });

        return { label, bind, action: made.actions.length - 1 };
      };
      const type = read('type');

      switch (type) {
        case 'text':
          return { type, text: text('text') };
        case 'button': {
          const { label, action } = field('on_click');

          return { type, label, action };
        }
        case 'slider': {
          const range = {
            min: number(read('min') ?? SLIDER.min, 'min'),
            max: number(read('max') ?? SLIDER.max, 'max'),
            step: number(read('step') ?? SLIDER.step, 'step', 0),
          };
          if (!Object.values(range).every(Number.isFinite)) throw new RangeError('min, max and step must be finite');
          if (range.max < range.min) throw new RangeError('max must be at least min');
          if (range.step === 0) throw new RangeError('step must be above 0');

          return { type, ...range, value: number(read('value') ?? range.min, 'value'), ...field('on_change') };
        }
        case 'toggle': {
          const value = read('value') ?? false;
          if (typeof value !== 'boolean') throw new TypeError('value must be true or false');

          return { type, value, ...field('on_change') };
        }
        case 'input':
          return { type, value: text('value', ''), ...field('on_change') };
        case 'select': {
          const options = read('options');
          if (!Array.isArray(options) || options.length === 0 || !options.every((option) => typeof option === 'string')) {
            throw new TypeError('options must be a list of strings');
          }

          return { type, options, value: text('value', options[0]), ...field('on_change') };
        }
        case 'row':
        case 'column':
          return { type, children: vm.getProp(handle, 'children').consume((children) => list(children, made)) };
        default:
          throw new TypeError(`${String(type)} is not text, button, slider, toggle, input, select, row or column`);
      }
    } catch (error) {
      return { type: 'error', message: (error as Error).message };
    }
  };
  // The walk runs outside the deadline, so a list that shares one row many times over is cut off.
  const list = (handle: QuickJSHandle, made: Panel & { left: number }): Widget[] => {
    const length = isObject(handle) ? vm.getLength(handle) : undefined;
    if (length === undefined) return [{ type: 'error', message: 'widgets must be a list' }];
    if (length > made.left) return [{ type: 'error', message: `more than ${MAX_WIDGETS} widgets in one panel` }];

    made.left -= length;

    return Array.from({ length }, (_, index) => vm.getProp(handle, index).consume((child) => widget(child, made)));
  };

  define('panel', (title, widgets = vm.undefined) => {
    const name = str(title, 'title');
    const made = { widgets: [] as Widget[], actions: [] as Action[], left: MAX_WIDGETS };
    made.widgets = list(widgets, made);

    const old = registry.panels.get(name);
    if (old) host.retired.push(old);
    registry.panels.set(name, { widgets: made.widgets, actions: made.actions });
  });

  effect('remove_node', (node) => ({ kind: 'remove_node', node: str(node, 'node') }));
  effect('remove_edge', (edge) => ({ kind: 'remove_edge', edge: str(edge, 'edge') }));
}
