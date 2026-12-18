import MarkdownIt from 'markdown-it';
import { boardOfLink, interpolate, type Style } from '../core.ts';
import { chartLook, type ChartLook } from '../canvas/style.ts';
import { chartColorCount, chartSvg } from './chart.ts';
import { diagramColorCount } from './diagram.ts';

interface ChartTheme {
  colors: readonly string[];
  styles: readonly Style[];
}

const markdown = new MarkdownIt({ html: false, linkify: true });

// Chrome text, not board text: no board vars to fill in.
export const renderPlainMarkdown = (text: string): string => markdown.render(text);

export const renderMarkdown = (text: string, vars: Record<string, unknown>, theme?: ChartTheme, look?: ChartLook): string =>
  markdown.render(interpolate(text, vars), { theme, look });

const languageOf = (info: string): string => info.trim().split(/\s+/)[0];

// The most palette colours any one graph in the text shows, or null when the text holds no graph.
export async function graphColorCount(text: string, styles: readonly Style[]): Promise<number | null> {
  const graphs = markdown
    .parse(text, {})
    .filter((token) => token.type === 'fence' && ['chart', 'mermaid'].includes(languageOf(token.info)));
  const counts = graphs.map(({ info, content }) => (languageOf(info) === 'chart' ? chartColorCount(content, styles) : diagramColorCount(content).catch(() => 0)));

  return graphs.length === 0 ? null : Math.max(0, ...(await Promise.all(counts)));
}

const renderFence = markdown.renderer.rules.fence ?? (() => '');

// A mermaid fence stays code until Markdown.svelte swaps in its drawing.
markdown.renderer.rules.fence = (tokens, index, options, env, renderer) => {
  const { info, content } = tokens[index];
  const language = languageOf(info);
  const { theme, look } = (env ?? {}) as { theme?: ChartTheme; look?: ChartLook };

  if (language === 'mermaid') return `<pre class="diagram">${markdown.utils.escapeHtml(content)}</pre>`;
  const chart = language === 'chart' && theme ? chartSvg(content, theme.styles, theme.colors.length, look ?? chartLook({}, theme.colors.length)) : null;

  return chart ?? renderFence(tokens, index, options, env, renderer);
};

const renderLinkOpen = markdown.renderer.rules.link_open ?? ((tokens, index, options, _env, renderer) => renderer.renderToken(tokens, index, options));

markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  const board = boardOfLink(String(tokens[index].attrGet('href') ?? ''));

  if (board) {
    tokens[index].attrSet('data-board', board);
  } else {
    tokens[index].attrSet('target', '_blank');
    tokens[index].attrSet('rel', 'noopener noreferrer');
  }

  return renderLinkOpen(tokens, index, options, env, renderer);
};
