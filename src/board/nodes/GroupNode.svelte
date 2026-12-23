<script lang="ts">
  import type { NodeProps } from '@xyflow/svelte';
  import type { FlowNode } from '../mapping.ts';
  import { interpolate } from '../../core.ts';
  import { useBoard } from '../context.ts';
  import NodeFrame from './NodeFrame.svelte';
  import InPlaceEditor from './InPlaceEditor.svelte';

  let { id, data, width, height, selected }: NodeProps<FlowNode> = $props();

  const board = useBoard();
  const editing = $derived(board.labelling === id);

  function commit(label: string): void {
    board.editLabel(null);

    if (label !== (data.node.label ?? '')) board.setGroupLabel(id, label);
  }
</script>

<NodeFrame node={data.node} {width} {height} selected={selected ?? false} translucent emphasized={board.dropTargetId === id} receding={board.leavingId === id}>
  {#snippet children()}{/snippet}
  {#snippet outside()}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="label" ondblclick={() => !board.readOnly && board.editLabel(id)}>
      {#if editing}
        <InPlaceEditor value={data.node.label ?? ''} multiline={false} oncommit={commit} />
      {:else}
        {interpolate(data.node.label ?? '', board.vars) || ' '}
      {/if}
    </div>
  {/snippet}
</NodeFrame>

<style>
  .label {
    position: absolute;
    bottom: 100%;
    left: 0;
    min-width: 80px;
    padding-bottom: 4px;
    font-size: 20px;
    white-space: nowrap;
  }
</style>
