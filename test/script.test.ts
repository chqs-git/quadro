import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyEffects, loadCoreSync, now } from '../src/core.ts';
import { newScriptEngine, type Animator, type Commit } from '../src/script/engine.ts';
import type { Motion } from '../src/script/api.ts';
import type { Canvas } from '../src/canvas/types.ts';

loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));

// kitchen-sink's five, rewritten by hand from Rhai.
const KITCHEN_SINK: Record<string, string> = {
  cast: `set_var("Character-A", "João");\n`,
  clock: `// the wall clock, to the minute. every open client runs its own copy and
// writes the same string, so the document only wakes when the minute does.
every(5, () => set_text("0b7c4d9f1a2e5638", now("### %a %d %b · %H:%M")));
`,
  pingpong: `// TEMPORARY: the two-client sync check. Delete this script and node
// 7e1c0ff5a9d34b62 when done.
//
// The value is a pure function of the slot, never a local toggle: a toggle
// would drift the moment two clients opened the board seconds apart, which
// is the one thing this is here to catch.
every(1, () => {
  if (Math.floor(Number(now("%s")) / 5) % 2 === 0) {
    set_text("7e1c0ff5a9d34b62", "# piiiiing");
    set_color("7e1c0ff5a9d34b62", "primary");
  } else {
    set_text("7e1c0ff5a9d34b62", "# pooooong");
    set_color("7e1c0ff5a9d34b62", "accent-b");
  }
});
`,
  themes: `// change theme to dark/white on click
on_click("f30985754325a595", () => set_theme("dark"));
on_click("6e22b92a829d4781", () => set_theme("light"));
`,
  weather: `const fill = { sunny: "4", windy: "5" };
on_click("a1b2c3d4e5f60718", () => {
  let out = "### Weather\\n\\n";
  for (const day of ["monday.json", "tuesday.json"]) {
    const d = read_json(day);
    out += \`\${d.temperature}°\${d.unit}, \${d.weather}\\n\\n\`;
    set_color("a1b2c3d4e5f60718", fill[d.weather]);
  }
  set_text("a1b2c3d4e5f60718", out);
});
`,
};

const text = (id: string) => ({ id, type: 'text' as const, text: '', x: 0, y: 0, width: 100, height: 60 });

function board(...ids: string[]): { doc: Canvas; commit: Commit; commits: number } {
  const state = { doc: { nodes: ids.map(text), edges: [] } as Canvas, commits: 0, commit: null as unknown as Commit };
  state.commit = (effects) => {
    state.commits += 1;
    const applied = applyEffects(state.doc, effects);
    if (applied.canvas) state.doc = applied.canvas;

    return applied.error;
  };

  return state;
}

const node = (doc: Canvas, id: string) => doc.nodes.find((each) => each.id === id)!;

test('a runaway handler reports an error instead of freezing, and the engine lives on', async () => {
  const engine = await newScriptEngine();
  const b = board('n');
  engine.load({ spin: 'on_click("n", () => { while (true) {} })', ok: 'on_click("n", () => set_text("n", "still here"))' }, b.commit);

  const started = Date.now();
  engine.fire('n', b.commit);

  assert.ok(Date.now() - started < 1000);
  assert.match(engine.errors().spin, /ran past 50 ms/);
  assert.equal(node(b.doc, 'n').text, 'still here');
  engine.dispose();
});

test('a runaway top level is an error too', async () => {
  const engine = await newScriptEngine();
  engine.load({ spin: 'while (true) {}' }, board().commit);

  assert.match(engine.errors().spin, /ran past/);
  engine.dispose();
});

test('effects queue until the handler returns, then land as one change', async () => {
  const engine = await newScriptEngine();
  const b = board('n');
  engine.load({ main: 'on_click("n", () => { set_text("n", "a"); set_text("n", "b"); throw new Error("late") })' }, b.commit);

  engine.fire('n', b.commit);

  assert.equal(b.commits, 1);
  assert.equal(node(b.doc, 'n').text, 'b');
  assert.match(engine.errors().main, /late \(line 1\)/);
  engine.dispose();
});

test('a refused write lands on the script that asked for it', async () => {
  const engine = await newScriptEngine();
  const b = board('n');
  engine.load({ bad: 'on_click("n", () => set_color("n", "chartreuse"))', good: 'on_click("n", () => set_text("n", "ok"))' }, b.commit);

  engine.fire('n', b.commit);

  assert.ok(engine.errors().bad);
  assert.equal(engine.errors().good, undefined);
  assert.equal(node(b.doc, 'n').text, 'ok');
  engine.dispose();
});

test('a broken edit keeps the handlers that were working', async () => {
  const engine = await newScriptEngine();
  const b = board('n');
  engine.load({ main: 'on_click("n", () => set_text("n", "old"))' }, b.commit);
  engine.load({ main: 'on_click("n", () => set_text("n", "new")); oops(' }, b.commit);

  engine.fire('n', b.commit);

  assert.match(engine.errors().main, /SyntaxError/);
  assert.equal(node(b.doc, 'n').text, 'old');
  engine.dispose();
});

test('the sandbox has no fetch, timers or DOM', async () => {
  const engine = await newScriptEngine();
  engine.load({ main: 'if (typeof fetch + typeof setTimeout + typeof document !== "undefinedundefinedundefined") throw new Error("leak")' }, board().commit);

  assert.deepEqual(engine.errors(), {});
  engine.dispose();
});

test("kitchen-sink's five behave as they did in Rhai", async () => {
  const engine = await newScriptEngine();
  const b = board('0b7c4d9f1a2e5638', '7e1c0ff5a9d34b62', 'f30985754325a595', '6e22b92a829d4781', 'a1b2c3d4e5f60718');
  engine.host.env.data = new Map([
    ['monday.json', { temperature: 21, unit: 'C', weather: 'sunny' }],
    ['tuesday.json', { temperature: 14, unit: 'C', weather: 'windy' }],
  ]);
  engine.load(KITCHEN_SINK, b.commit);
  assert.deepEqual(engine.errors(), {});
  assert.deepEqual(b.doc.vars, { 'Character-A': 'João' });

  engine.fire('6e22b92a829d4781', b.commit);
  assert.equal((b.doc.theme as { name: string }).name, 'light');

  engine.fire('a1b2c3d4e5f60718', b.commit);
  assert.equal(node(b.doc, 'a1b2c3d4e5f60718').text, '### Weather\n\n21°C, sunny\n\n14°C, windy\n\n');
  assert.equal(node(b.doc, 'a1b2c3d4e5f60718').color, '5');

  // A slot of 5 s that pingpong reads as ping, an hour on so every timer is due.
  const at = Math.floor(Date.now() / 1000 / 10) * 10 + 3600;
  engine.tick(at, b.commit);
  assert.deepEqual(engine.errors(), {});
  assert.equal(node(b.doc, '0b7c4d9f1a2e5638').text, now('### %a %d %b · %H:%M', at));
  assert.equal(node(b.doc, '7e1c0ff5a9d34b62').text, '# piiiiing');
  assert.equal(node(b.doc, '7e1c0ff5a9d34b62').color, '1');

  const commits = b.commits;
  assert.equal(engine.due(at), false);
  engine.tick(at + 5, b.commit);
  assert.equal(node(b.doc, '7e1c0ff5a9d34b62').text, '# pooooong');
  assert.ok(b.commits > commits);
  engine.dispose();
});

// Motions land only when the test says so, and `.then` work commits to `b`.
function recorder(commit: () => Commit = () => () => null) {
  const played: [string, Motion][] = [];
  const cleared: string[] = [];
  const landers: (() => void)[] = [];
  const animator: Animator = {
    play: (script, motion) => {
      played.push([script, motion]);

      return new Promise((done) => landers.push(done));
    },
    clear: (script) => void cleared.push(script),
    resume: (run) => run(commit()),
  };
  // Lands the `at`th motion played, then lets the engine's `.then` run.
  const land = async (at: number): Promise<void> => {
    landers[at]();
    await new Promise((done) => setTimeout(done));
  };

  return { ...animator, played, cleared, land };
}

test('animation never writes the document; a timed move hands over its one write', async () => {
  const animator = recorder();
  const engine = await newScriptEngine(animator);
  const b = board('n');
  engine.load(
    {
      main: `pulse("n");
tween("n", { opacity: 0.5, color: "primary" }, 300, { easing: "ease-in", repeat: Infinity, alternate: true });
on_click("n", () => move_node("n", 40, 80, { ms: 200 }));`,
    },
    b.commit,
  );
  engine.fire('n', b.commit);

  assert.deepEqual(engine.errors(), {});
  assert.equal(b.commits, 0);
  assert.deepEqual(
    animator.played.map(([, motion]) => motion.to),
    [{ scale: 1.08 }, { opacity: 0.5, color: '1' }, { x: 40, y: 80 }],
  );
  assert.equal(animator.played[1][1].iterations, Infinity);
  assert.deepEqual(animator.played[2][1].then, { kind: 'move', node: 'n', x: 40, y: 80 });

  engine.fire('n', b.commit);
  engine.load({ main: 'move_node("n", 1, 2)' }, b.commit);
  assert.equal(node(b.doc, 'n').x, 1);
  assert.deepEqual(animator.cleared, ['main', 'main']);
  engine.load({}, b.commit);
  assert.deepEqual(animator.cleared, ['main', 'main', 'main']);
  engine.dispose();
});

test('zoom_to is a camera move to chain on: an id, a list, or the whole board', async () => {
  const animator = recorder();
  const engine = await newScriptEngine(animator);
  const b = board('n', 'm');
  engine.load({ main: 'zoom_to("n"); zoom_to(["n", "m"], { ms: 0 }); zoom_to().then(() => {}); zoom_to(3)' }, b.commit);

  assert.match(engine.errors().main, /nodes must be an id or a list of ids/);
  engine.load({ main: 'zoom_to("n", { ms: Infinity })' }, b.commit);
  assert.match(engine.errors().main, /ms and delay must be finite/);
  engine.load({ main: 'zoom_to("n"); zoom_to(["n", "m"], { ms: 0 }); zoom_to().then(() => {}); zoom_to(undefined, { ms: 200 })' }, b.commit);
  assert.deepEqual(engine.errors(), {});
  assert.deepEqual(animator.played.map(([, motion]) => [motion.view, motion.ms]), [[['n'], 600], [['n', 'm'], 0], [[], 600], [[], 200]]);
  assert.equal(b.commits, 0);
  engine.dispose();
});

test('a bad tween is an error, and shows nothing', async () => {
  const animator = recorder();
  const engine = await newScriptEngine(animator);
  engine.load({ main: 'tween("n", { width: 3 }, 100)' }, board('n').commit);

  assert.match(engine.errors().main, /width is not x, y, opacity, scale, color or draw/);
  assert.deepEqual(animator.played, []);
  engine.dispose();
});

test('.then runs once a motion lands, and a returned motion holds the next link until it lands too', async () => {
  const b = board('a', 'c');
  const animator = recorder(() => b.commit);
  const engine = await newScriptEngine(animator);
  engine.load(
    {
      main: `on_click("a", () => tween("a", { opacity: 0 }, 100)
  .then(() => { add_node({ id: "n", type: "text", text: "New", x: 0, y: 0, width: 10, height: 10 }); return tween("n", { opacity: 1 }, 100); })
  .then(() => add_edge({ id: "e", fromNode: "a", toNode: "n" }))
  .then(() => { remove_edge("e"); remove_node("c"); }));`,
    },
    b.commit,
  );
  engine.fire('a', b.commit);
  assert.equal(animator.played.length, 1);

  await animator.land(0);
  assert.equal(node(b.doc, 'n').text, 'New');
  // The add's own fade: hidden at once, then shown; the callback's tween comes after.
  assert.deepEqual(
    animator.played.slice(1).map(([, motion]) => [motion.to, motion.ms]),
    [
      [{ opacity: 0, scale: 0.9 }, 0],
      [{ opacity: 1, scale: 1 }, 300],
      [{ opacity: 1 }, 100],
    ],
  );
  assert.equal(b.doc.edges.length, 0);

  await animator.land(3);
  assert.equal(b.doc.edges.length, 1);
  assert.deepEqual(
    animator.played.slice(4).map(([, motion]) => motion.to),
    [{ draw: 0 }, { draw: 1 }],
  );
  // `add_edge` returned its fade, so the last link waits for it.
  await animator.land(5);
  assert.deepEqual(engine.errors(), {});
  assert.deepEqual(b.doc.edges, []);
  assert.deepEqual(b.doc.nodes.map((each) => each.id), ['a', 'n']);
  engine.dispose();
});

test('a throw inside .then is the script\'s error, and adds and removes are idempotent', async () => {
  const b = board('a');
  const animator = recorder(() => b.commit);
  const engine = await newScriptEngine(animator);
  engine.load(
    {
      main: `remove_node("gone"); remove_edge("gone");
add_node({ id: "a", type: "text", text: "replaced", x: 0, y: 0, width: 10, height: 10 }, { ms: 0 });
tween("a", { scale: 2 }, 10).then(() => { throw new Error("after") });`,
    },
    b.commit,
  );
  assert.deepEqual(engine.errors(), {});
  assert.equal(node(b.doc, 'a').text, 'replaced');

  // `{ ms: 0 }` plays no fade, so the tween is the second motion.
  assert.deepEqual(animator.played[0][1].to, {});
  await animator.land(1);
  assert.match(engine.errors().main, /after/);
  engine.dispose();
});

test('a bound slider writes its var, and the tween reads it back for its duration', async () => {
  const played: Motion[] = [];
  const animator: Animator = { play: (_, motion) => (played.push(motion), new Promise(() => {})), clear() {}, resume() {} };
  const engine = await newScriptEngine(animator);
  const b = board('n');
  engine.load(
    {
      ui: `panel("Motion", [
  { type: "slider", label: "Speed", min: 100, max: 2000, value: 600, bind: "speed" },
  { type: "button", label: "Go", on_click: () => tween("n", { scale: 2 }, Number(get_var("speed"))) },
]);`,
    },
    b.commit,
  );

  const [{ script, title, widgets }] = engine.panels();
  assert.deepEqual(widgets.map((widget) => widget.type), ['slider', 'button']);

  engine.act(script, title, 0, 1500, b.commit);
  assert.deepEqual(b.doc.vars, { speed: '1500' });

  engine.host.env.vars = b.doc.vars as Record<string, unknown>;
  engine.act(script, title, 1, true, b.commit);
  assert.equal(played.at(-1)?.ms, 1500);
  engine.dispose();
});

test('a bad widget is an error row, on_change gets the value, and the same title replaces the panel', async () => {
  const engine = await newScriptEngine();
  const b = board('n');
  engine.load(
    {
      ui: `const draw = (label) => panel("P", [
  { type: "dial" },
  { type: "slider", step: 0 },
  "nope",
  { type: "row", children: [{ type: "text", text: label }, { type: "input", on_change: (v) => draw(v) }] },
]);
draw("first");`,
    },
    b.commit,
  );

  const widgets = () => engine.panels()[0].widgets;
  assert.equal(engine.panels().length, 1);
  assert.deepEqual(
    widgets().slice(0, 3).map((widget) => widget.type === 'error' && widget.message),
    ['dial is not text, button, slider, toggle, input, select, row or column', 'step must be above 0', 'a widget must be an object'],
  );

  // The input's own handler replaces the panel it lives in, which must not free it mid-call.
  engine.act('ui', 'P', 0, 'second', b.commit);
  const row = widgets()[3];
  assert.ok(row.type === 'row' && row.children[0].type === 'text' && row.children[0].text === 'second');
  assert.equal(engine.panels().length, 1);
  assert.deepEqual(engine.errors(), {});
  engine.dispose();
});
