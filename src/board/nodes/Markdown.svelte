<script lang="ts">
  import { renderMarkdown } from '../markdown.ts';
  import { diagramSvg } from '../diagram.ts';
  import { chartLook, type ChartLook } from '../../canvas/style.ts';
  import { on } from 'svelte/events';
  import { useBoard } from '../context.ts';

  let { text, chart }: { text: string; chart?: ChartLook } = $props();

  const board = useBoard();
  // Compared by value: a node update that leaves the look alone redraws nothing.
  const lookKey = $derived(JSON.stringify(chart ?? chartLook({}, board.theme.colors.length)));
  const look: ChartLook = $derived(JSON.parse(lookKey));
  const html = $derived(renderMarkdown(text, board.vars, board.theme, look));
  let element: HTMLElement;

  function openBoardLink(event: MouseEvent): void {
    const link = event.target instanceof Element ? event.target.closest<HTMLElement>('a[data-board]') : null;
    if (!link?.dataset.board) return;

    event.preventDefault();
    board.openBoard(link.dataset.board);
  }

  const followBoardLinks = (element: HTMLElement): (() => void) => on(element, 'click', openBoardLink);

  // The last drawing of each source, put straight back while new colours render so a redraw never flashes.
  const shown = new Map<string, string>();

  function settle(target: HTMLElement, source: string, svg: string, fresh: boolean): HTMLElement {
    shown.set(source, svg);
    let drawing = target;
    if (target instanceof HTMLPreElement) {
      drawing = document.createElement('div');
      drawing.className = fresh ? 'diagram fresh' : 'diagram';
      drawing.dataset.source = source;
      drawing.dataset.drawn = target.dataset.drawn;
      target.replaceWith(drawing);
    }
    drawing.style.color = look.text === null ? '' : `var(--slot-${look.text})`;
    drawing.innerHTML = svg;

    return drawing;
  }

  // Mermaid measures labels as it draws, so the node's font must be in before it does.
  function draw(target: HTMLElement, drawn: string): void {
    if (target.dataset.drawn === drawn) return;
    target.dataset.drawn = drawn;
    const source = target.dataset.source ?? target.textContent ?? '';
    const before = shown.get(source);
    const placed = before && target instanceof HTMLPreElement ? settle(target, source, before, false) : target;
    const font = getComputedStyle(element).fontFamily;

    document.fonts
      .load(`16px ${font}`)
      .catch(() => undefined)
      .then(() => diagramSvg(source, font, board.theme.colors, look))
      .then(
        (svg) => placed.isConnected && placed.dataset.drawn === drawn && settle(placed, source, svg, !before),
        (error: Error) => {
          if (!(placed instanceof HTMLPreElement)) return;
          placed.classList.replace('diagram', 'failed');
          placed.textContent = error.message;
        },
      );
  }

  $effect(() => {
    void html;
    const drawn = `${board.theme.colors.join()}|${lookKey}`;
    element.querySelectorAll<HTMLElement>('pre.diagram, div.diagram').forEach((target) => draw(target, drawn));
  });
</script>

<div class="markdown" bind:this={element} {@attach followBoardLinks}>{@html html}</div>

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
  .markdown :global(pre.diagram) {
    opacity: 0.5;
  }
  .markdown :global(pre.failed) {
    opacity: 1;
    color: var(--slot-4);
  }
  /* The board's colours come in through themeVariables; text follows the node's ink. */
  .markdown :global(.diagram) {
    --mermaid-primaryTextColor: currentColor;
    --mermaid-nodeTextColor: currentColor;
    --mermaid-textColor: currentColor;
    --mermaid-dropShadow: none;
  }
  /* Only a first drawing fades in, over its placeholder; a recolour swaps in place. */
  .markdown :global(.diagram.fresh) {
    animation: drawn var(--slow) var(--ease);
  }
  /* A diagram keeps mermaid's natural size, shrinking only to fit, so its text matches the board's. */
  .markdown :global(.diagram svg) {
    display: block;
    height: auto;
    margin: 0 auto;
  }
  .markdown :global(svg.chart) {
    display: block;
    width: 100%;
    height: auto;
  }
  @keyframes drawn {
    from {
      opacity: 0;
    }
  }
</style>
