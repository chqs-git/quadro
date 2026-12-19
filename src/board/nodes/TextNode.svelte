<script lang="ts">
  import type { NodeProps } from '@xyflow/svelte';
  import type { FlowNode } from '../mapping.ts';
  import { useBoard } from '../context.ts';
  import NodeFrame from './NodeFrame.svelte';
  import NodeText from './NodeText.svelte';
  import { verticalAlign } from '../../canvas/style.ts';

  let { id, data, width, height, selected }: NodeProps<FlowNode> = $props();

  const board = useBoard();
  const isFresh = (): boolean => board.freshNodeId === id;
  let editing = $state(isFresh());
  const place = $derived(verticalAlign(data.node));
</script>

{#snippet body()}
  <NodeText {id} node={data.node} {place} bind:editing />
{/snippet}

<!-- Text at the bottom sits under the node, a caption the box does not clip. -->
<NodeFrame node={data.node} {width} {height} selected={selected ?? false} outside={place === 'bottom' ? body : undefined}>
  {#if place !== 'bottom'}{@render body()}{/if}
</NodeFrame>
