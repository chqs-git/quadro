<script lang="ts">
  import { BaseEdge, EdgeLabel, Position, getBezierPath, getSmoothStepPath, useInternalNode, type EdgeProps, type InternalNode } from '@xyflow/svelte';
  import { on } from 'svelte/events';
  import type { Rect, Side } from '../../canvas/types.ts';
  import { edgeEnds, interpolate } from '../../core.ts';
  import { route } from '../../canvas/style.ts';
  import type { FlowEdge } from '../mapping.ts';
  import { absoluteRect } from '../mapping.ts';
  import type { Visual } from '../../script/api.ts';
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

  const CORNER_RADIUS = 8;

  const fromNode = useInternalNode(() => ({ id: source }));
  const toNode = useInternalNode(() => ({ id: target }));
  let editing = $state(false);

  // Where the node is drawn, which is where a script's slide has it, not only where the document does.
  function drawnRect(internal: InternalNode, node: string): Rect {
    const rect = absoluteRect(internal);
    const offset = board.layer.offset(node);

    return offset ? { ...rect, x: rect.x + offset.x, y: rect.y + offset.y } : rect;
  }

  const geometry = $derived.by(() => {
    if (!fromNode.current || !toNode.current || !data) return null;

    const { edge } = data;
    const ends = edgeEnds(drawnRect(fromNode.current, source), edge.fromSide, drawnRect(toNode.current, target), edge.toSide, {
      from: edge.fromOffset,
      to: edge.toOffset,
    });
    const between = {
      sourceX: ends.from.x,
      sourceY: ends.from.y,
      sourcePosition: POSITIONS[ends.from.side],
      targetX: ends.to.x,
      targetY: ends.to.y,
      targetPosition: POSITIONS[ends.to.side],
    };
    // Right angles only: two nodes side by side, joined top to top, read as a bracket rather than a sag.
    const [path, labelX, labelY] = route(data.edge) === 'square' ? getSmoothStepPath({ ...between, borderRadius: CORNER_RADIUS }) : getBezierPath(between);

    return { path, labelX, labelY };
  });

  const label = $derived(data?.edge.label ?? '');

  function commit(text: string): void {
    editing = false;

    if (text !== label) board.setEdgeLabel(id, text);
  }

  let path: SVGGElement | undefined = $state();
  let tag: HTMLElement | undefined = $state();
  // An edge fades and draws; where it runs follows its nodes. Half drawn, at rest, reads as hidden.
  const shown = (visual: Visual): number => Math.min(visual.opacity ?? 1, visual.draw ?? 1);
  const opacity = $derived.by(() => {
    const visual = board.layer.get(id);

    return visual && (visual.opacity !== undefined || visual.draw !== undefined) ? String(shown(visual)) : undefined;
  });

  // The line is dashed out to its length and the dash slid in; its arrowheads wait until it is whole.
  function animate(visual: Visual, timing: KeyframeAnimationOptions): Animation[] {
    const line = path?.querySelector<SVGPathElement>('.svelte-flow__edge-path');
    if (!path || !line) return [];

    const fade = [...(tag ? [tag.animate([{ opacity: String(shown(visual)) }], timing)] : [])];
    if (visual.draw === undefined) return [path.animate([{ opacity: String(shown(visual)) }], timing), ...fade];

    const length = line.getTotalLength();
    const stroke = (draw: number): Keyframe => ({
      strokeDasharray: `${length} ${length}`,
      strokeDashoffset: String(length * (1 - draw)),
      markerStart: 'none',
      markerEnd: 'none',
    });
    const held = { opacity: String(visual.opacity ?? 1) };

    return [
      path.animate([held, held], timing),
      line.animate([stroke(board.layer.get(id)?.draw ?? 1), stroke(visual.draw)], timing),
      ...fade,
    ];
  }

  $effect(() => board.layer.attach(id, { animate, element: () => undefined }));

  const edit = (): void => {
    editing = !board.readOnly;
  };
  const editOnDoubleClick = (element: HTMLElement): (() => void) => on(element, 'dblclick', edit);
</script>

{#if geometry}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <g bind:this={path} style:opacity ondblclick={edit}>
    <BaseEdge path={geometry.path} {style} {markerStart} {markerEnd} />
  </g>
  {#if label || editing}
    <EdgeLabel x={geometry.labelX} y={geometry.labelY} transparent class="edge-tag">
      <div bind:this={tag} style:opacity>
        <div class="label" {@attach editOnDoubleClick}>
          {#if editing}
            <InPlaceEditor value={label} multiline={false} oncommit={commit} />
          {:else}
            {interpolate(label, board.vars)}
          {/if}
        </div>
      </div>
    </EdgeLabel>
  {/if}
{/if}

<style>
  /* Svelte Flow's own label box goes: the tag is a rounded fill, half way to the background and opaque, so the line stops under it. */
  :global(.svelte-flow__edge-label.edge-tag) {
    padding: 0;
  }
  .label {
    padding: 2px var(--space-2);
    border-radius: var(--radius-s);
    background: color-mix(in srgb, var(--slot-2) 50%, var(--slot-0));
    color: var(--slot-4);
    font-size: 12px;
  }
</style>
