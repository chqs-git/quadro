import type { CanvasNode } from './types.ts';

const searchable = (node: CanvasNode): string => [node.text, node.label, node.file, node.url].filter((part) => typeof part === 'string').join('\n');

// Nodes holding the query, in reading order: top to bottom, then left to right.
export function findNodes(nodes: readonly CanvasNode[], query: string, shown: (text: string) => string = (text) => text): string[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return [];

  return nodes
    .filter((node) => shown(searchable(node)).toLowerCase().includes(wanted))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((node) => node.id);
}

// Where the query sits in each text node under `root`, as ranges a CSS highlight paints.
export function rangesOf(root: Element, query: string): Range[] {
  const wanted = query.trim().toLowerCase();
  const ranges: Range[] = [];
  if (!wanted) return ranges;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const content = (text.textContent ?? '').toLowerCase();
    for (let at = content.indexOf(wanted); at !== -1; at = content.indexOf(wanted, at + wanted.length)) {
      const range = document.createRange();
      range.setStart(text, at);
      range.setEnd(text, at + wanted.length);
      ranges.push(range);
    }
  }

  return ranges;
}
