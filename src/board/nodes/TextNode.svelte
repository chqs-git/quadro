<script lang="ts">
  import type { NodeProps } from '@xyflow/svelte';
  import type { FlowNode } from '../mapping.ts';
  import { useBoard } from '../context.ts';
  import NodeFrame from './NodeFrame.svelte';
  import Markdown from './Markdown.svelte';
  import InPlaceEditor from './InPlaceEditor.svelte';
  import { chartLook, verticalAlign } from '../../canvas/style.ts';

  let { id, data, width, height, selected }: NodeProps<FlowNode> = $props();

  const board = useBoard();
  const isFresh = (): boolean => board.freshNodeId === id;
  let editing = $state(isFresh());

  function commit(text: string): void {
    editing = false;

    if (text !== data.node.text) board.setNodeText(id, text);
  }

  const place = $derived(verticalAlign(data.node));
</script>

{#snippet body()}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="body {place}" ondblclick={() => (editing = !board.readOnly)}>
    {#if editing}
      <InPlaceEditor value={data.node.text ?? ''} multiline oncommit={commit} />
    {:else}
      <Markdown text={data.node.text ?? ''} chart={chartLook(data.node, board.theme.colors.length)} />
    {/if}
  </div>
{/snippet}

<!-- Text at the bottom sits under the node, a caption the box does not clip. -->
<NodeFrame node={data.node} {width} {height} selected={selected ?? false} outside={place === 'bottom' ? body : undefined}>
  {#if place !== 'bottom'}{@render body()}{/if}
</NodeFrame>

<style>
  .body {
    height: 100%;
  }
  .center {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .bottom {
    position: absolute;
    top: 100%;
    left: 0;
    width: 100%;
    height: auto;
  }
</style>
