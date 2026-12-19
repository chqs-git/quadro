<script lang="ts">
  import type { CanvasNode } from '../../canvas/types.ts';
  import { chartLook, type VerticalAlign } from '../../canvas/style.ts';
  import { useBoard } from '../context.ts';
  import Markdown from './Markdown.svelte';
  import InPlaceEditor from './InPlaceEditor.svelte';

  interface Props {
    id: string;
    node: CanvasNode;
    place: VerticalAlign;
    // Bottom text stays in the box instead of hanging under it as a caption.
    inside?: boolean;
    editing: boolean;
  }

  let { id, node, place, inside = false, editing = $bindable() }: Props = $props();

  const board = useBoard();

  function commit(text: string): void {
    editing = false;

    if (text !== (node.text ?? '')) board.setNodeText(id, text);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="body {inside && place === 'bottom' ? 'end' : place}" ondblclick={() => (editing = !board.readOnly)}>
  {#if editing}
    <InPlaceEditor value={node.text ?? ''} multiline oncommit={commit} />
  {:else}
    <Markdown text={node.text ?? ''} chart={chartLook(node, board.theme.colors.length)} />
  {/if}
</div>

<style>
  .body {
    height: 100%;
  }
  .center,
  .end {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .end {
    justify-content: flex-end;
  }
  .bottom {
    position: absolute;
    top: 100%;
    left: 0;
    width: 100%;
    height: auto;
  }
</style>
