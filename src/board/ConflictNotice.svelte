<script lang="ts">
  import { fly } from 'svelte/transition';
  import type { BoardSession } from './session.svelte.ts';

  let { session }: { session: BoardSession } = $props();
</script>

{#if session.conflict}
  <div class="notice" role="alert" transition:fly={{ y: -8, duration: 200 }}>
    <p>{session.id} changed elsewhere while you were editing it.</p>
    <button onclick={() => session.takeTheirs()}>Load theirs</button>
    <button onclick={() => session.keepMine()}>Keep mine</button>
  </div>
{/if}

<style>
  .notice {
    position: absolute;
    top: 64px;
    right: 0;
    left: 0;
    z-index: 20;
    width: fit-content;
    margin: 0 auto;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--warn);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--fg);
    box-shadow: var(--shadow);
  }
  p {
    margin: 0;
  }
</style>
