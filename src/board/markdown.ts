import MarkdownIt from 'markdown-it';
import { boardOfLink, interpolate } from '../core.ts';

const markdown = new MarkdownIt({ html: false, linkify: true });

// Chrome text, not board text: no board vars to fill in.
export const renderPlainMarkdown = (text: string): string => markdown.render(text);

export const renderMarkdown = (text: string, vars: Record<string, unknown>): string =>
  markdown.render(interpolate(text, vars));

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
