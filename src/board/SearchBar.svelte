<script lang="ts">
  import { untrack } from 'svelte';
  import { fly } from 'svelte/transition';
  import type { CanvasNode } from '../canvas/types.ts';
  import { findNodes, rangesOf } from '../canvas/search.ts';
  import { interpolate } from '../core.ts';
  import Icon from './Icon.svelte';

  interface Props {
    nodes: readonly CanvasNode[];
    vars: Record<string, unknown>;
    // Bumped when the view settles or ⌘F is pressed again: nodes scrolled into view get painted, the field refocused.
    redraws: number;
    summons: number;
    onfound: (id: string | null, matches: readonly string[]) => void;
    onclose: () => void;
  }

  let { nodes, vars, redraws, summons, onfound, onclose }: Props = $props();

  // The board searches, dims and moves only once typing pauses this long.
  const SETTLE_MS = 200;

  let field: HTMLInputElement;
  let typed = $state('');
  let query = $state('');
  let index = $state(0);
  const matches = $derived(findNodes(nodes, query, (text) => interpolate(text, vars)));
  const at = $derived(matches.length === 0 ? -1 : Math.min(index, matches.length - 1));
  const current = $derived(matches[at] ?? null);

  $effect(() => onfound(current, matches));

  $effect(() => {
    void summons;
    field.focus();
    field.select();
  });

  $effect(() => {
    void redraws;
    if (!('highlights' in CSS)) return;

    const others: Range[] = [];
    const here: Range[] = [];
    for (const id of matches) {
      const element = document.querySelector(`.svelte-flow__node[data-id="${CSS.escape(id)}"]`);
      if (element) (id === current ? here : others).push(...rangesOf(element, query));
    }
    CSS.highlights.set('search', new Highlight(...others));
    CSS.highlights.set('search-current', new Highlight(...here));

    return () => {
      CSS.highlights.delete('search');
      CSS.highlights.delete('search-current');
    };
  });

  $effect(() => {
    const text = typed;
    const timer = setTimeout(() => {
      if (text === untrack(() => query)) return;

      query = text;
      index = 0;
    }, SETTLE_MS);

    return () => clearTimeout(timer);
  });

  const step = (by: number): void => {
    if (matches.length > 0) index = (at + by + matches.length) % matches.length;
  };

  function keys(event: KeyboardEvent): void {
    // Enter before the pause searches now, and lands on the first match.
    if (event.key === 'Enter' && typed !== query) {
      query = typed;
      index = 0;
    } else if (event.key === 'Enter') step(event.shiftKey ? -1 : 1);
    else if (event.key === 'Escape') onclose();
    else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') field.select();
    else return;

    event.preventDefault();
  }
</script>

<div class="chrome-panel search" role="search" transition:fly={{ y: -6, duration: 150 }}>
  <input
    bind:this={field}
    class="chrome-field"
    placeholder="Find on board"
    aria-label="Find on board"
    bind:value={typed}
    onkeydown={keys}
  />
  {#if query.trim()}
    <span class="count">{matches.length === 0 ? 'none' : `${at + 1}/${matches.length}`}</span>
  {/if}
  <button class="chrome-icon-button" title="Previous (⇧↵)" aria-label="previous match" disabled={matches.length === 0} onclick={() => step(-1)}><Icon name="chevron_up" /></button>
  <button class="chrome-icon-button" title="Next (↵)" aria-label="next match" disabled={matches.length === 0} onclick={() => step(1)}><Icon name="chevron" /></button>
  <button class="chrome-icon-button" title="Close (esc)" aria-label="close search" onclick={onclose}><Icon name="close" /></button>
</div>

<style>
  .search {
    top: var(--space-3);
    left: 50%;
    z-index: 20;
    flex-direction: row;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1);
    translate: -50% 0;
    font-size: var(--text);
  }
  input {
    width: 16em;
  }
  .count {
    padding: 0 var(--space-1);
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
