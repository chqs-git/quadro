import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyEffects, loadCoreSync, now } from '../src/core.ts';
import { newScriptEngine, type Commit } from '../src/script/engine.ts';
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
