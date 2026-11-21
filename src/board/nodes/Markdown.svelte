<script lang="ts">
  import { renderMarkdown } from '../markdown.ts';
  import { on } from 'svelte/events';
  import { useBoard } from '../context.ts';

  let { text }: { text: string } = $props();

  const board = useBoard();

  function openBoardLink(event: MouseEvent): void {
    const link = event.target instanceof Element ? event.target.closest<HTMLElement>('a[data-board]') : null;
    if (!link?.dataset.board) return;

    event.preventDefault();
    board.openBoard(link.dataset.board);
  }

  const followBoardLinks = (element: HTMLElement): (() => void) => on(element, 'click', openBoardLink);
</script>

<div class="markdown" {@attach followBoardLinks}>{@html renderMarkdown(text, board.vars)}</div>

<style>
  .markdown {
    padding: 4px 12px;
    overflow-wrap: anywhere;
  }
  .markdown :global(pre),
  .markdown :global(code) {
    font-family: var(--code-font);
    color: var(--slot-3);
  }
  .markdown :global(pre) {
    white-space: pre-wrap;
  }
  .markdown :global(table) {
    border-collapse: collapse;
  }
  .markdown :global(td),
  .markdown :global(th) {
    border: 1px solid var(--slot-1);
    padding: 2px 6px;
  }
  .markdown :global(a) {
    color: var(--slot-1);
  }
  .markdown :global(:first-child) {
    margin-top: 0;
  }
</style>
