<script lang="ts">
  import { BaseEdge, EdgeLabel, Position, getBezierPath, useInternalNode, type EdgeProps } from '@xyflow/svelte';
  import { on } from 'svelte/events';
  import type { Side } from '../../canvas/types.ts';
  import { edgeEnds, interpolate } from '../../core.ts';
  import type { FlowEdge } from '../mapping.ts';
  import { absoluteRect } from '../mapping.ts';
  import { useBoard } from '../context.ts';
  import InPlaceEditor from '../nodes/InPlaceEditor.svelte';

  let { id, source, target, data, style, markerStart, markerEnd }: EdgeProps<FlowEdge> = $props();

  const board = useBoard();
  const POSITIONS: Record<Side, Position> = {
    top: Position.Top,
    right: Position.Right,
    bottom: Position.Bottom,
    left: Position.Left,
  };

  const fromNode = useInternalNode(() => ({ id: source }));
  const toNode = useInternalNode(() => ({ id: target }));
  let editing = $state(false);

  const geometry = $derived.by(() => {
    if (!fromNode.current || !toNode.current || !data) return null;

    const ends = edgeEnds(absoluteRect(fromNode.current), data.edge.fromSide, absoluteRect(toNode.current), data.edge.toSide);
    const [path, labelX, labelY] = getBezierPath({
      sourceX: ends.from.x,
      sourceY: ends.from.y,
      sourcePosition: POSITIONS[ends.from.side],
      targetX: ends.to.x,
      targetY: ends.to.y,
      targetPosition: POSITIONS[ends.to.side],
    });

    return { path, labelX, labelY };
  });

  const label = $derived(data?.edge.label ?? '');

  function commit(text: string): void {
    editing = false;

    if (text !== label) board.setEdgeLabel(id, text);
  }

  const editOnDoubleClick = (element: HTMLElement): (() => void) => on(element, 'dblclick', () => (editing = true));
</script>

{#if geometry}
  <BaseEdge path={geometry.path} {style} {markerStart} {markerEnd} />
  <EdgeLabel x={geometry.labelX} y={geometry.labelY}>
    <div class="label" class:empty={!label && !editing} {@attach editOnDoubleClick}>
      {#if editing}
        <InPlaceEditor value={label} multiline={false} oncommit={commit} />
      {:else}
        {interpolate(label, board.vars) || '·'}
      {/if}
    </div>
  </EdgeLabel>
{/if}

<style>
  .label {
    padding: 2px 6px;
    border-radius: 4px;
    background: var(--slot-0);
    color: var(--slot-4);
    font-size: 12px;
  }
  .label.empty {
    opacity: 0.35;
  }
</style>
