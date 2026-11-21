<script lang="ts">
  import type { NodeProps } from '@xyflow/svelte';
  import type { FlowNode } from '../mapping.ts';
  import { boardOfLink } from '../../core.ts';
  import { useBoard } from '../context.ts';
  import NodeFrame from './NodeFrame.svelte';

  let { data, width, height, selected }: NodeProps<FlowNode> = $props();

  const url = $derived(data.node.url ?? '');
  const board = useBoard();
  const innerBoard = $derived(boardOfLink(url));
  const safeUrl = $derived(/^https?:\/\//i.test(url) ? url : undefined);

  function openInnerBoard(event: MouseEvent): void {
    if (!innerBoard) return;

    event.preventDefault();
    board.openBoard(innerBoard);
  }
</script>

<NodeFrame node={data.node} {width} {height} selected={selected ?? false}>
  {#if innerBoard}
    <a class="nodrag" href={url} onclick={openInnerBoard}>{innerBoard}</a>
  {:else}
    <a class="nodrag" href={safeUrl} target="_blank" rel="noopener noreferrer">{url}</a>
  {/if}
</NodeFrame>

<style>
  a {
    display: block;
    padding: 12px;
    color: var(--slot-1);
    overflow-wrap: anywhere;
  }
</style>
