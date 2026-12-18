import type { Style } from '../core.ts';
import { paint, slotVariable, tinted, PRIMARY, SECONDARY, TEXT } from '../canvas/paint.ts';
import { TINT, opacityOf, outlineColor, textColor, type ChartLook } from '../canvas/style.ts';

const KINDS = ['bar', 'line', 'dot', 'text'] as const;
type Kind = (typeof KINDS)[number];

interface Look {
  fill: string;
  outline: string;
  ink: string;
}

interface Column {
  name: string;
  kind: Kind;
  style: string;
}

interface Series {
  name: string;
  kind: Kind;
  look: Look;
  values: (number | null)[];
  cells: string[];
}

interface Axis {
  ticks: number[];
  at: (value: number) => number;
}

const WIDTH = 480;
const HEIGHT = 280;
const PLOT = { left: 44, right: WIDTH - 12, top: 32, bottom: HEIGHT - 36 };
const TICKS = 4;
const BAR_SHARE = 0.7;
const DOT_RADIUS = 5;

const escape = (text: string): string => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

const numberOf = (cell: string | undefined): number | null => {
  if (cell === undefined || cell === '') return null;
  const value = Number(cell);

  return Number.isFinite(value) ? value : null;
};

const paintOf = (slot: number | null, fallback: string, slotCount: number): string => (slot === null ? fallback : slotVariable(slot, slotCount));

// A column naming no style is drawn in its palette slot, outlined over a tint of it, in the chart's text colour.
function lookOf(styleName: string, slot: number, styles: readonly Style[], slotCount: number): Look {
  const look: Record<string, unknown> | undefined = styleName ? styles.find((style) => style.name === styleName) : undefined;
  if (!look) {
    const color = slotVariable(slot, slotCount);

    return { fill: tinted(color, TINT, slotCount), outline: color, ink: 'currentColor' };
  }

  return {
    fill: tinted(paint(look.color, SECONDARY, slotCount, look.colorHex, opacityOf(look, 'color')), look.colorTint, slotCount),
    outline: paint(outlineColor(look), PRIMARY, slotCount, look.outlineColorHex, opacityOf(look, 'outlineColor')),
    ink: paint(textColor(look), TEXT, slotCount, look.textColorHex, opacityOf(look, 'textColor')),
  };
}

function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));

  return power * ([1, 2, 5].find((multiple) => multiple * power >= rough) ?? 10);
}

function axis(lo: number, hi: number, from: number, to: number): Axis {
  const step = niceStep((hi - lo || 1) / TICKS);
  const start = Math.floor(lo / step) * step;
  const end = Math.max(Math.ceil(hi / step) * step, start + step);
  const ticks = Array.from({ length: Math.round((end - start) / step) + 1 }, (_, at) => Number((start + at * step).toPrecision(12)));

  return { ticks, at: (value) => from + ((value - start) / (end - start)) * (to - from) };
}

const rowsOf = (csv: string): string[][] =>
  csv
    .trim()
    .split('\n')
    .map((line) => line.split(',').map((cell) => cell.trim()));

function columnOf(header: string): Column {
  const [name, kind = '', ...style] = header.split(':').map((part) => part.trim());

  return { name, kind: KINDS.includes(kind as Kind) ? (kind as Kind) : 'bar', style: style.join(':') };
}

// A style the theme lacks draws nothing of its own, so its column takes a palette colour too.
const takesColor = (column: Column, styles: readonly Style[]): boolean =>
  column.kind !== 'text' && !styles.some((style) => style.name === column.style);

// How many palette colours a chart shows: one per drawn column without a theme style.
export const chartColorCount = (csv: string, styles: readonly Style[]): number =>
  (rowsOf(csv)[0] ?? [])
    .slice(1)
    .map(columnOf)
    .filter((column) => takesColor(column, styles)).length;

function parse(csv: string, styles: readonly Style[], slotCount: number, palette: readonly number[]): { xName: string; labels: string[]; series: Series[] } | null {
  const [header, ...data] = rowsOf(csv);
  if (data.length === 0 || header.length < 2) return null;

  let colored = 0;
  const series = header.slice(1).map((cell, at): Series => {
    const column = columnOf(cell);
    const cells = data.map((row) => row[at + 1] ?? '');
    const slot = palette[(takesColor(column, styles) ? colored++ : 0) % palette.length];

    return { name: column.name, kind: column.kind, look: lookOf(column.style, slot, styles, slotCount), values: cells.map(numberOf), cells };
  });

  return { xName: header[0], labels: data.map((row) => row[0]), series };
}

const text = (x: number, y: number, content: string, attributes = ''): string =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ${attributes}>${escape(content)}</text>`;

function legend(series: Series[]): string {
  let x = PLOT.left;

  return series
    .filter((one) => one.kind !== 'text')
    .map((one) => {
      const swatch =
        one.kind === 'line'
          ? `<line x1="${x}" y1="10" x2="${x + 12}" y2="10" stroke="${one.look.outline}" stroke-width="2"/>`
          : `<rect x="${x}" y="4" width="12" height="12" rx="2" fill="${one.look.fill}" stroke="${one.look.outline}"/>`;
      const item = swatch + text(x + 18, 14, one.name);
      x += 30 + one.name.length * 7;

      return item;
    })
    .join('');
}

// A CSV whose header names each column's mark and style: `month, signups:bar:accent, target:line`.
export function chartSvg(csv: string, styles: readonly Style[], slotCount: number, look: ChartLook): string | null {
  const chart = parse(csv, styles, slotCount, look.palette);
  if (!chart) return null;

  const { xName, labels, series } = chart;
  const lines = slotVariable(look.lines ?? PRIMARY, slotCount);
  const ink = paintOf(look.text, 'currentColor', slotCount);
  const values = series.flatMap((one) => one.values).filter((value) => value !== null);
  const y = axis(Math.min(0, ...values), Math.max(0, ...values), PLOT.bottom, PLOT.top);
  const xs = labels.map(numberOf);
  const bars = series.filter((one) => one.kind === 'bar');
  const linear = bars.length === 0 && xs.every((value) => value !== null);
  const band = (PLOT.right - PLOT.left) / labels.length;
  const x = linear ? axis(Math.min(...(xs as number[])), Math.max(...(xs as number[])), PLOT.left, PLOT.right) : null;
  const xAt = (row: number): number => (x ? x.at(xs[row] as number) : PLOT.left + band * (row + 0.5));
  const zero = y.at(0);

  const grid = y.ticks
    .map((tick) => {
      const at = y.at(tick);

      return `<line x1="${PLOT.left}" y1="${at}" x2="${PLOT.right}" y2="${at}" stroke="${lines}" stroke-opacity="${tick === 0 ? 0.4 : 0.12}"/>${text(PLOT.left - 6, at + 4, String(tick), 'text-anchor="end" fill-opacity="0.7"')}`;
    })
    .join('');
  const xLabels = x
    ? x.ticks.map((tick) => text(x.at(tick), PLOT.bottom + 16, String(tick), 'text-anchor="middle" fill-opacity="0.7"')).join('')
    : labels.map((label, row) => text(xAt(row), PLOT.bottom + 16, label, 'text-anchor="middle" fill-opacity="0.7"')).join('');

  const barWidth = (band * BAR_SHARE) / Math.max(1, bars.length);
  const marks = series
    .map((one) => {
      const { fill, outline, ink } = one.look;
      const points = one.values.flatMap((value, row) => (value === null ? [] : [{ x: xAt(row), y: y.at(value), value, row }]));

      if (one.kind === 'bar') {
        const left = (row: number): number => xAt(row) - (band * BAR_SHARE) / 2 + bars.indexOf(one) * barWidth;

        return points
          .map((point) => `<rect x="${left(point.row).toFixed(1)}" y="${Math.min(point.y, zero).toFixed(1)}" width="${(barWidth - 2).toFixed(1)}" height="${Math.abs(point.y - zero).toFixed(1)}" rx="3" fill="${fill}" stroke="${outline}" stroke-width="1.5"/>`)
          .join('');
      }
      if (one.kind === 'line') {
        return `<polyline points="${points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}" fill="none" stroke="${outline}" stroke-width="2" stroke-linejoin="round"/>`;
      }
      if (one.kind === 'dot') {
        return points.map((point) => `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${DOT_RADIUS}" fill="${fill}" stroke="${outline}" stroke-width="1.5"/>`).join('');
      }

      // A number sits just above its value; anything else along the top of the plot.
      return one.cells
        .map((cell, row) => (cell === '' ? '' : text(xAt(row), one.values[row] === null ? PLOT.top + 12 : y.at(one.values[row]) - 6, cell, `text-anchor="middle" fill="${ink}"`)))
        .join('');
    })
    .join('');

  return (
    `<svg class="chart" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-size="12" style="color: ${ink}" fill="currentColor" role="img" aria-label="${escape(series.map((one) => one.name).join(', '))} by ${escape(xName)}">` +
    grid +
    marks +
    xLabels +
    legend(series) +
    text(PLOT.right, HEIGHT - 4, xName, 'text-anchor="end" fill-opacity="0.7"') +
    '</svg>'
  );
}
