<script lang="ts" module>
  // The right-hand panels share the edge, so one is open at a time.
  export type Panel = 'theme' | 'scripts' | null;
</script>

<script lang="ts">
  import Icon from './Icon.svelte';

  let { panel = $bindable() }: { panel: Panel } = $props();

  const toggle = (which: Panel): void => {
    panel = panel === which ? null : which;
  };
</script>

<nav class="palette">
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
