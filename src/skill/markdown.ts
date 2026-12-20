import MarkdownIt from 'markdown-it';
import type { Style } from '../core.ts';
import { chartSvg } from '../board/chart.ts';
import { chartLook } from '../canvas/style.ts';

interface Board {
  colors: readonly string[];
  styles: readonly Style[];
  node?: Record<string, unknown>;
}

const markdown = new MarkdownIt({ html: false, linkify: true });
const renderFence = markdown.renderer.rules.fence ?? (() => '');

markdown.renderer.rules.fence = (tokens, index, options, env, renderer) => {
  const { info, content } = tokens[index];
  const language = info.trim().split(/\s+/)[0];
  const { colors, styles, node } = (env as { board: Board }).board;

  const look = chartLook(node ?? {}, colors.length);
  const data = (value: unknown): string => markdown.utils.escapeHtml(JSON.stringify(value));

  if (language === 'mermaid') return `<pre class="diagram" data-colors="${data(colors)}" data-look="${data(look)}">${markdown.utils.escapeHtml(content)}</pre>`;
  const chart = language === 'chart' ? chartSvg(content, styles, colors.length, look) : null;

  return chart ?? renderFence(tokens, index, options, env, renderer);
};

// A text node's markdown as the board draws it, charts in the page's `--slot-N` colours; mermaid as code for diagram.js.
export const renderMarkdown = (text: string, board: Board): string => markdown.render(text, { board });
