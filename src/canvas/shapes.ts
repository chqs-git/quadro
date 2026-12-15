import type { CanvasNode } from './types.ts';

// Flowchart symbols as path data; every path is fitted to the node by its bounding box.
export const SHAPES = {
  decision: 'M.5 0 1 .5 .5 1 0 .5Z',
  terminal: 'M.15 0H.85A.15 .5 0 0 1 .85 1H.15A.15 .5 0 0 1 .15 0Z',
  data: 'M.15 0H1L.85 1H0Z',
  document: 'M0 0H1V.85Q.75 .7 .5 .85T0 .85Z',
  database: 'M0 .12A.5 .12 0 0 1 1 .12V.88A.5 .12 0 0 1 0 .88Z M1 .12A.5 .12 0 0 1 0 .12',
  star: 'M.5 0 .612 .345 .976 .345 .682 .559 .794 .905 .5 .691 .206 .905 .318 .559 .024 .345 .388 .345Z',
  user: 'M.3 .22A.2 .2 0 1 1 .7 .22A.2 .2 0 1 1 .3 .22Z M0 1C0 .65 .2 .5 .5 .5S1 .65 1 1Z',
  note: 'M0 0H.8L1 .2V1H0Z M1 .2H.8V0',
  queue: 'M.12 0H.88A.12 .5 0 0 1 .88 1H.12A.12 .5 0 0 1 .12 0Z M.88 1A.12 .5 0 0 1 .88 0',
  topic: 'M0 0H1V1H0Z M.25 0V1 M.5 0V1 M.75 0V1',
  cloud: 'M.25 .9A.22 .22 0 0 1 .2 .47A.25 .25 0 0 1 .55 .25A.22 .22 0 0 1 .85 .45A.2 .2 0 0 1 .8 .9Z',
  gateway: 'M0 1V.4A.5 .4 0 0 1 1 .4V1H.7V.5A.2 .2 0 0 0 .3 .5V1Z',
  lock: 'M.1 .45H.9V1H.1Z M.25 .45V.3A.25 .25 0 0 1 .75 .3V.45H.63V.3A.13 .13 0 0 0 .37 .3V.45Z',
  // Teeth wind clockwise and the hole the other way, so it stays open under the default fill rule.
  gear: 'M.988 .393 .988 .607 .864 .61 .835 .679 .921 .77 .77 .921 .679 .835 .61 .864 .607 .988 .393 .988 .39 .864 .321 .835 .23 .921 .079 .77 .165 .679 .136 .61 .012 .607 .012 .393 .136 .39 .165 .321 .079 .23 .23 .079 .321 .165 .39 .136 .393 .012 .607 .012 .61 .136 .679 .165 .77 .079 .921 .23 .835 .321 .864 .39Z M.65 .5A.15 .15 0 0 0 .35 .5A.15 .15 0 0 0 .65 .5Z',
} as const;

export type Shape = keyof typeof SHAPES;

export const SHAPE_NAMES = Object.keys(SHAPES) as Shape[];

export const SQUARE = 'M0 0H1V1H0Z';

// The row shows the first few; the rest wait in the popup with the shapes people wrote.
export const ROW_SHAPES: Shape[] = ['decision', 'database', 'star'];
export const MORE_SHAPES: Shape[] = SHAPE_NAMES.filter((shape) => !ROW_SHAPES.includes(shape));

export interface Problem {
  from: number;
  to: number;
  message: string;
}

const ARITY: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const TOKEN = /[A-Za-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const SEPARATOR = /[\s,]*/y;
const D_ATTRIBUTE = /\sd\s*=\s*(["'])(.*?)\1/gs;
const IGNORED = /<(circle|ellipse|rect|line|polyline|polygon)\b|\s(transform)\s*=/g;

interface Command {
  letter: string;
  from: number;
  args: number;
}

function countProblem({ letter, from, args }: Command): Problem | null {
  const arity = ARITY[letter.toLowerCase()];
  if (arity === 0 ? args === 0 : args > 0 && args % arity === 0) return null;

  return { from, to: from + 1, message: arity === 0 ? `${letter} takes no numbers` : `${letter} takes ${arity} numbers at a time, not ${args}` };
}

function dataProblem(data: string, offset: number): Problem | null {
  const shifted = (problem: Problem | null): Problem | null =>
    problem && { ...problem, from: problem.from + offset, to: problem.to + offset };
  let command: Command | null = null;
  let at = 0;

  for (;;) {
    SEPARATOR.lastIndex = at;
    SEPARATOR.exec(data);
    at = SEPARATOR.lastIndex;
    if (at >= data.length) break;

    // Minifiers write an arc's two flags without separators, as in a1 1 0 011 1.
    const flagNext = command !== null && command.letter.toLowerCase() === 'a' && [3, 4].includes(command.args % 7);
    if (flagNext && /[01]/.test(data[at])) {
      command!.args += 1;
      at += 1;
      continue;
    }
    if (flagNext && /[\d.+-]/.test(data[at])) return shifted({ from: at, to: at + 1, message: 'an arc flag is 0 or 1' });

    TOKEN.lastIndex = at;
    const token = TOKEN.exec(data)?.[0];
    if (!token) return shifted({ from: at, to: at + 1, message: `${data[at]} is not part of a path` });

    if (/^[A-Za-z]$/.test(token)) {
      if (!(token.toLowerCase() in ARITY)) return shifted({ from: at, to: at + 1, message: `${token} is not a path command` });
      if (!command && token.toLowerCase() !== 'm') return shifted({ from: at, to: at + 1, message: 'a path starts with M' });
      const problem = command && countProblem(command);
      if (problem) return shifted(problem);
      command = { letter: token, from: at, args: 0 };
    } else if (!command) {
      return shifted({ from: at, to: at + token.length, message: 'a path starts with M' });
    } else {
      command.args += 1;
    }
    at += token.length;
  }

  if (!command) return shifted({ from: 0, to: data.length, message: 'no path yet' });

  return shifted(countProblem(command));
}

// The first mistake in path data or in each path of pasted svg markup, placed where it is.
export function pathProblem(input: string): Problem | null {
  if (!input.includes('<')) return dataProblem(input, 0);

  const paths = [...input.matchAll(D_ATTRIBUTE)];
  if (paths.length === 0) return { from: 0, to: input.length, message: 'no <path d="…"> in this svg' };

  for (const match of paths) {
    const problem = dataProblem(match[2], match.index + match[0].indexOf(match[1]) + 1);
    if (problem) return problem;
  }

  return null;
}

// What pasted markup holds that a single outline leaves out.
export function ignoredMarkup(input: string): string | null {
  const parts = [...new Set([...input.matchAll(IGNORED)].map((match) => match[1] ?? match[2]))];

  return parts.length > 0 ? `only paths are used, not ${parts.join(', ')}` : null;
}

export const shapeOf = (node: CanvasNode): Shape | undefined =>
  SHAPE_NAMES.includes(node.shape as Shape) ? (node.shape as Shape) : undefined;

// Takes path data or pasted SVG markup, whose paths are joined into one.
export function customPath(input: string): string | null {
  if (pathProblem(input)) return null;

  const data = input.includes('<') ? [...input.matchAll(D_ATTRIBUTE)].map((match) => match[2]).join(' ') : input;

  return data.trim().replace(/\s+/g, ' ');
}

// Built-ins are stored by name and the square as no key, so redrawing one in the editor keeps it one.
export function storedShape(shape: string | undefined): string | undefined {
  if (shape === undefined || shape === SQUARE) return undefined;

  return SHAPE_NAMES.find((name) => SHAPES[name] === shape) ?? shape;
}

export function pathOf(node: CanvasNode): string | undefined {
  const symbol = shapeOf(node);
  if (symbol) return SHAPES[symbol];

  return typeof node.shape === 'string' ? (customPath(node.shape) ?? undefined) : undefined;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const boxes = new Map<string, DOMRect>();

function boxOf(path: string): DOMRect {
  let box = boxes.get(path);
  if (box) return box;

  const svg = document.createElementNS(SVG_NS, 'svg');
  const element = document.createElementNS(SVG_NS, 'path');
  element.setAttribute('d', path);
  svg.style.position = 'absolute';
  svg.style.visibility = 'hidden';
  svg.append(element);
  document.body.append(svg);
  box = element.getBBox();
  svg.remove();
  boxes.set(path, box);

  return box;
}

export function fitTransform(path: string, width: number, height: number): string {
  const box = boxOf(path);

  return `scale(${width / (box.width || 1)} ${height / (box.height || 1)}) translate(${-box.x} ${-box.y})`;
}

const SAVED = 'quadro:shapes';

export function savedShapes(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SAVED) ?? '[]');

    const paths = Array.isArray(saved) ? saved.filter((path): path is string => typeof path === 'string' && customPath(path) === path) : [];

    return [...new Set(paths)];
  } catch {
    return [];
  }
}

// Merged with what is stored now, so a shape another tab saved meanwhile survives.
export function keepShape(saved: string[], path: string): string[] {
  if (storedShape(path) !== path) return saved;

  const kept = [...new Set([...savedShapes(), ...saved, path])];
  try {
    localStorage.setItem(SAVED, JSON.stringify(kept));
  } catch {
    // Private window or blocked site data: kept for this visit only.
  }

  return kept;
}
