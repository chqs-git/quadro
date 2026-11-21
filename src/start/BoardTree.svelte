<script lang="ts">
  import type { BoardBranch } from './boardTree.ts';
  import BoardTree from './BoardTree.svelte';

  interface Props {
    branches: BoardBranch[];
    canExport: boolean;
    onopen: (boardId: string) => void;
    onexport: (boardId: string) => void;
  }

  let { branches, canExport, onopen, onexport }: Props = $props();
</script>

<ul>
  {#each branches as branch (branch.id)}
    <li>
      <div class="row">
        <button class="open" onclick={() => onopen(branch.id)}>{branch.id}</button>
        {#if canExport}
          <button onclick={() => onexport(branch.id)}>export</button>
        {/if}
      </div>
      {#if branch.inner.length > 0}
        <BoardTree branches={branch.inner} {canExport} {onopen} {onexport} />
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  ul :global(ul) {
    padding-left: 20px;
    border-left: 1px solid #414868;
  }
  .row {
    display: flex;
    gap: 8px;
    padding: 2px 0;
  }
  .open {
    flex: 1;
    text-align: left;
  }
</style>
