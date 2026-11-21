<script lang="ts" module>
  // What a left drag on the board does.
  export type Tool = 'pan' | 'select' | 'node';

  export const TOOLS: { tool: Tool; title: string }[] = [
    { tool: 'pan', title: 'Pan: drag to move around the board' },
    { tool: 'select', title: 'Select: drag to select' },
    { tool: 'node', title: 'Node: drag to draw one' },
  ];

  // A touch screen has no middle button or trackpad to pan with, so it starts on pan.
  // The right-hand panels share the edge, so one is open at a time.
  export type Panel = 'theme' | 'scripts' | null;

  export const startingTool = (): Tool => (matchMedia('(pointer: coarse)').matches ? 'pan' : 'select');
</script>

<script lang="ts">
  import Icon from './Icon.svelte';

  interface Props {
    tool: Tool;
    panel: Panel;
  }

  let { tool = $bindable(), panel = $bindable() }: Props = $props();

  const toggle = (which: Panel): void => {
    panel = panel === which ? null : which;
  };
</script>

<nav class="palette">
  {#each TOOLS as { tool: each, title } (each)}
    <button class="chrome-icon-button" class:on={tool === each} {title} onclick={() => (tool = each)}><Icon name={each} /></button>
  {/each}
  <button class="chrome-icon-button" class:on={panel === 'theme'} title="Theme: the board’s colours and fonts" onclick={() => toggle('theme')}>
    <Icon name="theme" />
  </button>
  <button class="chrome-icon-button" class:on={panel === 'scripts'} title="Scripts: what clicks and clocks do on this board" onclick={() => toggle('scripts')}>
    <Icon name="script" />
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
