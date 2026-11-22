import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCoreSync } from '../src/core.ts';
import type { Canvas } from '../src/canvas/types.ts';

// The runes are compile-time in Svelte; outside it they are plain values.
Object.assign(globalThis, { $state: Object.assign((value: unknown) => value, { raw: (value: unknown) => value }) });
loadCoreSync(readFileSync('core-wasm/pkg/core_wasm_bg.wasm'));
const { BoardSession } = await import('../src/board/session.svelte.ts');

const board = (text: string): Canvas => ({ nodes: [{ id: 'a', type: 'text', x: 0, y: 0, width: 10, height: 10, text }], edges: [] });

test('a read-only session keeps edits in memory and never saves or undoes them', async () => {
  const session = new BoardSession(null, 'shared', { canvas: board('before'), rev: 'r0' });

  session.apply(() => board('after'));
  session.undo();
  await new Promise((resolve) => setTimeout(resolve, 600));

  assert.equal(session.readOnly, true);
  assert.equal(session.canvas.nodes[0].text, 'after');
  assert.equal(session.status, 'saved');

  session.adopt({ canvas: board('theirs'), rev: 'r1' });
  assert.equal(session.canvas.nodes[0].text, 'theirs');
  session.dispose();
});
