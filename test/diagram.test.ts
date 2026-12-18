import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagramColorCount, themeVariables } from '../src/board/diagram.ts';
import { chartLook, withChartColor, withChartRole } from '../src/canvas/style.ts';

test("mermaid's palettes come from the board's colours, even a five-colour theme's", () => {
  const colors = ['#000000', '#0000ff', '#00ff00', '#ff0000', '#ffffffcc'];
  const variables = themeVariables(colors);

  assert.equal(variables.darkMode, true);
  assert.equal(variables.textColor, '#ffffff');
  assert.equal(variables.git0, '#ff0000');
  assert.equal(variables.git1, '#0000ff');
  assert.equal(variables.cScale0, '#400000');
  assert.equal(variables.cScale11, '#004000');
  assert.equal(String(variables.plotColorPalette).split(', ').length, 12);
});

test("a node's chosen colours lead its palette, and picking one keeps the others", () => {
  const look = chartLook({ chart: { colors: ['6', 'x', '99'], lines: '1' } }, 8);

  assert.deepEqual(look.palette.slice(0, 4), [6, 5, 6, 7]);
  assert.deepEqual([look.text, look.lines], [null, 1]);

  const blank: Record<string, unknown> = {};
  const picked = withChartColor(blank, chartLook(blank, 8), 3, 1, 7);
  assert.deepEqual(picked.chart, { colors: ['3', '7', '6'] });
  assert.deepEqual(withChartRole(withChartRole(picked, 'lines', 2), 'lines', null).chart, { colors: ['3', '7', '6'] });
  assert.equal('chart' in withChartRole(withChartRole(blank, 'text', 4), 'text', null), false);

  const saved = { chart: { colors: ['3', '5', '6', '7'] } };
  assert.deepEqual(withChartColor(saved, chartLook(saved, 8), 2, 0, 1).chart, { colors: ['1', '5', '6', '7'] });

  const colors = ['#000000', '#111111', '#222222', '#333333', '#444444', '#555555'];
  const variables = themeVariables(colors, chartLook({ chart: { colors: ['5', '3'], lines: '2' } }, colors.length));
  assert.equal(variables.git0, '#555555');
  assert.equal(variables.lineColor, '#222222');
  assert.equal(variables.primaryBorderColor, '#555555');
});

test('a diagram counts the palette colours it shows', async () => {
  assert.equal(await diagramColorCount('pie\n  "a": 1\n  "b": 2\n  "c": 3'), 3);
  assert.equal(await diagramColorCount('flowchart LR\n  A --> B'), 1);
});
