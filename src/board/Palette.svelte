<script lang="ts" module>
  // What a left drag on the board does.
  export type Tool = 'pan' | 'select' | 'node';

  export const TOOLS: { tool: Tool; title: string }[] = [
    { tool: 'pan', title: 'Pan: drag to move around the board' },
    { tool: 'select', title: 'Select: drag to select' },
    { tool: 'node', title: 'Node: drag to draw one' },
  ];

  // A touch screen has no middle button or trackpad to pan with, so it starts on pan.
  export const startingTool = (): Tool => (matchMedia('(pointer: coarse)').matches ? 'pan' : 'select');
</script>

<script lang="ts">
  import Icon from './Icon.svelte';

  interface Props {
    tool: Tool;
    themeOpen: boolean;
  }

  let { tool = $bindable(), themeOpen = $bindable() }: Props = $props();
</script>

<nav class="palette">
  {#each TOOLS as { tool: each, title } (each)}
    <button class="chrome-icon-button" class:on={tool === each} {title} onclick={() => (tool = each)}><Icon name={each} /></button>
  {/each}
  <button class="chrome-icon-button" class:on={themeOpen} title="Theme: the board’s colours and fonts" onclick={() => (themeOpen = !themeOpen)}>
    <Icon name="theme" />
  </button>
</nav>

<style>
  .palette {
    position: absolute;
    bottom: var(--space-3);
    left: 50%;
    z-index: 14;
    transform: translateX(-50%);
    display: flex;
    gap: var(--space-1);
    padding: var(--space-1);
    border: 1px solid var(--edge);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--fg);
    box-shadow: var(--shadow);
  }
</style>
