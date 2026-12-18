import { BACKGROUND, GRAPH_PALETTE_SIZE, PRIMARY, TEXT } from '../canvas/paint.ts';
import { chartLook, type ChartLook } from '../canvas/style.ts';

// What a diagram is painted with, as hex: the palette, and lines when the node picks them.
interface Paints {
  accents: readonly string[];
  lines?: string;
}

const rendered = new Map<string, Promise<string>>();
const counted = new Map<string, Promise<number>>();
let drawn = 0;

const TINT = 25;
const TABLEAU = ['#4e79a7', '#f28e2c', '#e15759', '#76b7b2', '#59a14f', '#edc949', '#af7aa1', '#ff9da7', '#9c755f', '#bab0ab'];
const ICON_BLUE = '#087ebf';

const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const hex = (channel: number): string => channel.toString(16).padStart(2, '0');

const mix = (color: string, over: string, percent: number): string =>
  `#${channels(color)
    .map((channel, at) => hex(Math.round((channel * percent + channels(over)[at] * (100 - percent)) / 100)))
    .join('')}`;

const isDark = (color: string): boolean => channels(color).reduce((sum, channel, at) => sum + channel * [0.299, 0.587, 0.114][at], 0) < 128;

// These diagram types keep fixed colours of their own unless each variable is set.
function ownPalettes(background: string, line: string, text: string, accents: readonly string[], tint: (color: string) => string): Record<string, string> {
  const [first, second, third, fourth, fifth] = accents;

  return {
    c4PersonBgColor: tint(first),
    c4PersonBorderColor: first,
    c4SystemBgColor: tint(second),
    c4SystemBorderColor: second,
    c4ExternalSystemBgColor: tint(third),
    c4ExternalSystemBorderColor: third,
    c4ElementTextColor: text,
    c4RelationColor: line,
    c4EdgeLabelColor: text,
    c4TitleColor: text,
    zenumlFrameBkg: background,
    zenumlFrameBorder: line,
    zenumlStarterColor: first,
    zenumlActivationBkg: tint(second),
    zenumlActivationBorder: second,
    zenumlFragmentBkg: background,
    zenumlFragmentBorder: line,
    zenumlCommentColor: text,
    cynefinComplexBg: tint(first),
    cynefinComplicatedBg: tint(second),
    cynefinChaoticBg: tint(third),
    cynefinClearBg: tint(fourth),
    cynefinConfusionBg: background,
    cynefinBoundaryColor: line,
    cynefinCliffColor: first,
    cynefinArrowColor: line,
    cynefinTextColor: text,
    cynefinLabelColor: text,
    emUiFill: tint(first),
    emUiStroke: first,
    emProcessorFill: tint(second),
    emProcessorStroke: second,
    emReadModelFill: tint(third),
    emReadModelStroke: third,
    emCommandFill: tint(fourth),
    emCommandStroke: fourth,
    emEventFill: tint(fifth),
    emEventStroke: fifth,
    emSwimlaneBackgroundOdd: background,
    emSwimlaneBackgroundStroke: line,
    emRelationStroke: line,
    emArrowhead: line,
    emTextColor: text,
    packetBlockFillColor: tint(first),
    packetBlockStrokeColor: first,
    packetLabelColor: text,
    packetStartByteColor: text,
    packetEndByteColor: text,
    erMarkerFill: background,
    faceColor: tint(second),
    radarGraticuleColor: line,
    railroadTerminalFill: tint(second),
  };
}

// Mermaid derives its palettes by colour maths, so it needs the theme's hex values, not `var(--slot-N)`.
export function themeVariables(themeColors: readonly string[], look = chartLook({}, themeColors.length)): Record<string, unknown> {
  const colors = themeColors.map((color) => color.slice(0, 7));

  return variablesOf(colors, paintsOf(colors, look));
}

const paintsOf = (colors: readonly string[], look: ChartLook): Paints => ({
  accents: look.palette.map((slot) => colors[slot]),
  lines: look.lines === null ? undefined : colors[look.lines],
});

function variablesOf(colors: readonly string[], { accents, lines }: Paints): Record<string, unknown> {
  const background = colors[BACKGROUND];
  const text = colors[TEXT];
  const line = lines ?? colors[PRIMARY];
  const tint = (color: string): string => mix(color, background, TINT);
  const palette = accents.flatMap((color, at) => [
    [`cScale${at}`, tint(color)],
    [`cScaleLabel${at}`, text],
    [`cScalePeer${at}`, color],
    [`git${at}`, color],
    [`gitBranchLabel${at}`, background],
    [`fillType${at}`, tint(color)],
    [`pie${at + 1}`, color],
    [`venn${at + 1}`, color],
  ]);

  return {
    darkMode: isDark(background),
    background,
    primaryColor: tint(accents[0]),
    secondaryColor: tint(accents[1]),
    tertiaryColor: tint(accents[2]),
    primaryBorderColor: accents[0],
    secondaryBorderColor: accents[1],
    tertiaryBorderColor: accents[2],
    primaryTextColor: text,
    secondaryTextColor: text,
    tertiaryTextColor: text,
    textColor: text,
    lineColor: line,
    pieStrokeColor: background,
    ...ownPalettes(background, line, text, accents, tint),
    plotColorPalette: accents.join(', '),
    xyChartPlotColorPalette: accents.join(', '),
    ...Object.fromEntries(palette),
  };
}

const recolored = (svg: string, accents: readonly string[]): string =>
  TABLEAU.reduce((out, fixed, at) => out.replaceAll(fixed, accents[at % accents.length]), svg).replaceAll(ICON_BLUE, accents[0]);

// The `--_x` variables mermaid defines on its root, and whether the drawing reaches each one.
function reached(svg: string): (color: string) => boolean {
  const [, root = ''] = /style="([^"]*)"/.exec(svg) ?? [];
  const body = svg.replace(root, '');
  const definitions = [...root.matchAll(/(--_[\w-]+):([^;]*)/g)].map(([, name, value]) => ({ name, value }));
  const used = new Set(definitions.filter(({ name }) => body.includes(`var(${name})`)).map(({ name }) => name));
  for (let grew = true; grew; ) {
    grew = false;
    for (const { name, value } of definitions) {
      if (used.has(name)) continue;
      if (definitions.some((user) => used.has(user.name) && user.value.includes(`var(${name})`))) grew = Boolean(used.add(name));
    }
  }

  return (color) => body.includes(color) || definitions.some(({ name, value }) => used.has(name) && value.includes(color));
}

const render = (source: string, fontFamily: string, colors: readonly string[], paints: Paints): Promise<string> => {
  const { accents } = paints;
  const config = { theme: 'base' as const, fontFamily, themeVariables: variablesOf(colors, paints), journey: { actorColours: [...accents] } };

  return import('mermaid')
    .then(({ default: mermaid }) => mermaid.render(`diagram-${drawn++}`, source, { config }))
    .then((result) => recolored(result.svg, accents));
};

// Mermaid is large, so it loads with the first diagram a board shows.
export function diagramSvg(source: string, fontFamily: string, themeColors: readonly string[], look: ChartLook): Promise<string> {
  const key = `${fontFamily}\n${themeColors.join()}\n${JSON.stringify(look)}\n${source}`;
  let svg = rendered.get(key);
  if (!svg) {
    const colors = themeColors.map((color) => color.slice(0, 7));
    svg = render(source, fontFamily, colors, paintsOf(colors, look)).catch((error: unknown) => {
      rendered.delete(key);
      throw error;
    });
    rendered.set(key, svg);
  }

  return svg;
}

// Drawn once in colours found nowhere else, so each palette entry the diagram shows can be spotted.
const PROBE_THEME = ['#000000', '#7f7f7f', '#3f3f3f', '#bfbfbf', '#ffffff'];
const PROBE = Array.from({ length: GRAPH_PALETTE_SIZE }, (_, at) => `#${hex(16 + at * 19)}${hex(240 - at * 17)}${hex(61 + at * 7)}`);

// How many palette colours a diagram shows: up to the last one it uses.
export function diagramColorCount(source: string): Promise<number> {
  let count = counted.get(source);
  if (!count) {
    count = render(source, 'sans-serif', PROBE_THEME, { accents: PROBE }).then((svg) => {
      const shows = reached(svg.toLowerCase());
      const used = PROBE.map((color) => shows(color) || shows(mix(color, PROBE_THEME[BACKGROUND], TINT)));

      return used.lastIndexOf(true) + 1;
    }).catch((error: unknown) => {
      counted.delete(source);
      throw error;
    });
    counted.set(source, count);
  }

  return count;
}
