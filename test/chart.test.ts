import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartColorCount, chartSvg } from '../src/board/chart.ts';
import { chartLook } from '../src/canvas/style.ts';

const styles = [{ name: 'warm', color: '#ff8800', outlineColor: '#ff8800' }];
const palette = chartLook({ chart: { colors: ['3', '5', '6', '7'] } }, 8);

test('each column draws as its own mark; a named style wins over the palette', () => {
  const svg = chartSvg('month, signups:bar, target:line:warm, note:text\nJan, 30, 40, start\nFeb, 45, 40,', styles, 8, palette) ?? '';

  assert.equal(svg.match(/<rect [^>]*rx="3"/g)?.length, 2);
  assert.match(svg, /<polyline [^>]*stroke="#ff8800"/);
  assert.match(svg, />start</);
  assert.match(svg, /stroke="var\(--slot-3\)"/);
});

test('unstyled drawn columns take the palette in order, and only they count', () => {
  const csv = 'm, a:bar, a:text, b:line, c:dot:warm, d:dot\nJan, 1, 1, 2, 3, 4';
  const svg = chartSvg(csv, styles, 8, palette) ?? '';

  assert.equal(chartColorCount(csv, styles), 3);
  assert.equal(chartColorCount('m, a:bar, b:line:missing\nJan, 1, 2', styles), 2);
  assert.match(svg, /<polyline [^>]*stroke="var\(--slot-5\)"/);
  assert.match(svg, /<circle [^>]*stroke="var\(--slot-6\)"/);
});

test('numeric x without bars is a linear axis, labels are escaped, and no rows is no chart', () => {
  const svg = chartSvg('rps, ms:dot\n10, 5\n100, 9\n<b>, 1', [], 5, palette) ?? '';

  assert.equal(svg.match(/<circle/g)?.length, 3);
  assert.ok(svg.includes('&#60;b&#62;') && !svg.includes('<b>'));
  assert.ok((chartSvg('rps, ms:dot\n10, 5\n100, 9', [], 5, palette) ?? '').includes('>100<'));
  assert.equal(chartSvg('only, a header', [], 5, palette), null);
});

test("the node's text and lines repaint the chart; marks keep their own outline", () => {
  const look = chartLook({ chart: { text: '1', lines: '2' } }, 8);
  const svg = chartSvg('m, a:bar, b:dot:warm\nJan, 1, 2', styles, 8, look) ?? '';

  assert.match(svg, /style="color: var\(--slot-1\)"/);
  assert.match(svg, /<line [^>]*stroke="var\(--slot-2\)"/);
  assert.match(chartSvg('m, a:bar\nJan, 1', [], 8, chartLook({}, 8)) ?? '', /<line [^>]*stroke="var\(--slot-1\)"/);
  assert.match(svg, /<rect [^>]*rx="3" fill="[^"]*" stroke="var\(--slot-3\)"/);
  assert.match(svg, /<circle [^>]*stroke="#ff8800"/);
});
