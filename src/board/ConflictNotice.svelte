<script lang="ts">
  import type { BoardSession } from './session.svelte.ts';

  let { session }: { session: BoardSession } = $props();
</script>

{#if session.conflict}
  <div class="notice" role="alert">
    <p>{session.id} changed on disk while you were editing it.</p>
    <button onclick={() => session.takeTheirs()}>Load theirs</button>
    <button onclick={() => session.keepMine()}>Keep mine</button>
  </div>
{/if}

<style>
  .notice {
    position: absolute;
    top: 56px;
    left: 50%;
    z-index: 20;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border: 1px solid var(--slot-3);
    border-radius: 6px;
    background: var(--slot-0);
    color: var(--slot-4);
    font-size: 13px;
  }
  p {
    margin: 0;
  }
  button {
    padding: 3px 8px;
    border: 1px solid var(--slot-2);
    border-radius: 4px;
    background: var(--slot-0);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
</style>
