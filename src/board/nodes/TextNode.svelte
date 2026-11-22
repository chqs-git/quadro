<script lang="ts">
  import type { NodeProps } from '@xyflow/svelte';
  import type { FlowNode } from '../mapping.ts';
  import { useBoard } from '../context.ts';
  import NodeFrame from './NodeFrame.svelte';
  import Markdown from './Markdown.svelte';
  import InPlaceEditor from './InPlaceEditor.svelte';

  let { id, data, width, height, selected }: NodeProps<FlowNode> = $props();

  const board = useBoard();
  const isFresh = (): boolean => board.freshNodeId === id;
  let editing = $state(isFresh());

  function commit(text: string): void {
    editing = false;

    if (text !== data.node.text) board.setNodeText(id, text);
  }
</script>

<NodeFrame node={data.node} {width} {height} selected={selected ?? false}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="body" ondblclick={() => (editing = !board.readOnly)}>
    {#if editing}
      <InPlaceEditor value={data.node.text ?? ''} multiline oncommit={commit} />
    {:else}
      <Markdown text={data.node.text ?? ''} />
    {/if}
  </div>
</NodeFrame>

<style>
  .body {
    height: 100%;
  }
</style>
