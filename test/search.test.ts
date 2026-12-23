import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNodes } from '../src/canvas/search.ts';

test('search finds text, labels, files and links in reading order, ignoring case', () => {
  const at = (id: string, x: number, y: number, extra: object) => ({ id, type: 'text' as const, x, y, width: 10, height: 10, ...extra });
  const nodes = [at('b', 0, 100, { text: 'Big Cat' }), at('g', 50, 0, { label: 'cats' }), at('f', 0, 0, { file: 'img/cat.png' }), at('n', 0, 50, { text: 'dog' })];

  assert.deepEqual(findNodes(nodes, ' CAT '), ['f', 'g', 'b']);
  assert.deepEqual(findNodes(nodes, ''), []);
  assert.deepEqual(findNodes(nodes, 'hound', (text) => text.replace('dog', 'hound')), ['n']);
});
