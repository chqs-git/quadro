<script lang="ts" module>
  import agent from 'iconoir/icons/sparks-solid.svg?raw';
  import theme from 'iconoir/icons/droplet-solid.svg?raw';

  // Iconoir, solid: the two that carry meaning on their own.
  const SOLID = { agent, theme };

  // The rest are drawn on a 16 grid: 1.5 stroke, round caps, currentColor.
  const STROKE = {
    grip: 'M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01',
    boards: 'M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9H7v4.5H2.5zM9 9h4.5v4.5H9z',
    undo: 'M6 3.5l-3 3 3 3M3 6.5h6.5a3.5 3.5 0 010 7H7',
    redo: 'M10 3.5l3 3-3 3M13 6.5H6.5a3.5 3.5 0 000 7H9',
    plus: 'M8 3v10M3 8h10',
    minus: 'M3 8h10',
    pan: 'M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6L2 8l2 2M12 6l2 2-2 2',
    select: 'M3.5 2.5l9 4-4 1.5-1.5 4z',
    node: 'M3 4.5h10v7H3z',
    script: 'M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5',
    back: 'M10 3.5L5.5 8l4.5 4.5',
    chevron: 'M4 6l4 4 4-4',
    file: 'M3.5 2.5h6l3 3v8h-9zM9.5 2.5v3h3',
    docs: 'M3.5 2.5h6l3 3v8h-9zM9.5 2.5v3h3M6 8.5h4M6 11h4',
    close: 'M4 4l8 8M12 4l-8 8',
    to_back: 'M8 3v8M5 8l3 3 3-3M3 13.5h10',
    backward: 'M8 3v9M5 9l3 3 3-3',
    forward: 'M8 13V4M5 7l3-3 3 3',
    to_front: 'M8 13V5M5 8l3-3 3 3M3 2.5h10',
  };

  export type IconName = keyof typeof SOLID | keyof typeof STROKE;
</script>

<script lang="ts">
  let { name }: { name: IconName } = $props();
</script>

{#if name in SOLID}
  <span class="icon" aria-hidden="true">{@html SOLID[name as keyof typeof SOLID]}</span>
{:else}
  <svg class="icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d={STROKE[name as keyof typeof STROKE]} />
  </svg>
{/if}

<style>
  .icon {
    display: inline-flex;
    flex-shrink: 0;
    width: 1.25em;
    height: 1.25em;
  }
  .icon :global(svg) {
    width: 100%;
    height: 100%;
  }
</style>
