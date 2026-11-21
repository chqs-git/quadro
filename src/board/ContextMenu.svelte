<script lang="ts" module>
  export interface MenuItem {
    label: string;
    run: () => void;
  }
</script>

<script lang="ts">
  import { scale } from 'svelte/transition';

  interface Props {
    x: number;
    y: number;
    items: MenuItem[];
    onclose: () => void;
  }

  let { x, y, items, onclose }: Props = $props();

  let width = $state(0);
  let height = $state(0);

  const left = $derived(Math.max(0, Math.min(x, window.innerWidth - width)));
  const top = $derived(Math.max(0, Math.min(y, window.innerHeight - height)));

  function choose(item: MenuItem): void {
    onclose();
    item.run();
  }

  function closeOnPressAway(event: PointerEvent): void {
    if (!(event.target instanceof Element && event.target.closest('.chrome-menu'))) onclose();
  }
</script>

<svelte:window onpointerdowncapture={closeOnPressAway} onkeydown={(event) => event.key === 'Escape' && onclose()} />

<div class="chrome-menu" style:left="{left}px" style:top="{top}px" role="menu" bind:clientWidth={width} bind:clientHeight={height} transition:scale={{ start: 0.96, duration: 120 }}>
  {#each items as item (item.label)}
    <button class="chrome-row" role="menuitem" onclick={() => choose(item)}>{item.label}</button>
  {/each}
</div>
