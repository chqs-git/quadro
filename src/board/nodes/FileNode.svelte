<script lang="ts">
  import type { NodeProps } from '@xyflow/svelte';
  import type { FlowNode } from '../mapping.ts';
  import { isImage } from '../../core.ts';
  import { objectUrlOf, textOf } from '../../storage/assets.ts';
  import { useBoard } from '../context.ts';
  import NodeFrame from './NodeFrame.svelte';
  import Markdown from './Markdown.svelte';
  import NodeText from './NodeText.svelte';
  import { verticalAlign } from '../../canvas/style.ts';

  type FileContent = { kind: 'loading' } | { kind: 'image'; url: string } | { kind: 'text'; text: string } | { kind: 'missing' };

  let { id, data, width, height, selected }: NodeProps<FlowNode> = $props();

  const board = useBoard();
  const path = $derived(data.node.file ?? '');
  let content: FileContent = $state({ kind: 'loading' });
  let editing = $state(false);
  const place = $derived(verticalAlign(data.node));

  async function load(file: string): Promise<FileContent> {
    if (isImage(file)) {
      const url = await objectUrlOf(board.root, file);

      return url ? { kind: 'image', url } : { kind: 'missing' };
    }

    const text = await textOf(board.root, file);

    return text === null ? { kind: 'missing' } : { kind: 'text', text };
  }

  $effect(() => {
    let current = true;
    let imageUrl: string | null = null;

    load(path)
      .catch((): FileContent => ({ kind: 'missing' }))
      .then((loaded) => {
        if (loaded.kind === 'image') imageUrl = loaded.url;
        if (current) content = loaded;
      });

    return () => {
      current = false;
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  });
</script>

{#snippet caption()}
  <NodeText {id} node={data.node} {place} bind:editing />
{/snippet}

<NodeFrame node={data.node} {width} {height} selected={selected ?? false} bare={content.kind === 'image'} outside={content.kind === 'image' && place === 'bottom' ? caption : undefined}>
  {#if content.kind === 'image'}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <img src={content.url} alt={path} draggable="false" ondblclick={() => (editing = !board.readOnly)} />
    {#if place !== 'bottom'}<div class="over">{@render caption()}</div>{/if}
  {:else if content.kind === 'text'}
    <Markdown text={content.text} />
  {:else if content.kind === 'missing'}
    <p class="missing">missing: {path}</p>
  {/if}
</NodeFrame>

<style>
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: fill;
  }
  .over {
    position: absolute;
    inset: 0;
  }
  .missing {
    margin: 0;
    padding: 12px;
    opacity: 0.6;
  }
</style>
