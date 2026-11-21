<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Handle, NodeResizer, Position } from '@xyflow/svelte';
  import type { CanvasNode, Side } from '../../canvas/types.ts';
  import { paint, PRIMARY, SECONDARY, TEXT } from '../../canvas/paint.ts';
  import { strokeScale, dashPattern, outlineColor, textColor, fontRole, textAlign } from '../../canvas/style.ts';
  import { sidesPolygon, sidesInset } from '../../core.ts';
  import { useBoard } from '../context.ts';
  import { fontOfRole, fontStack } from '../theme.ts';

  interface Props {
    node: CanvasNode;
    width: number | undefined;
    height: number | undefined;
    selected: boolean;
    translucent?: boolean;
    bare?: boolean;
    emphasized?: boolean;
    children: Snippet;
    outside?: Snippet;
  }

  let { node, width, height, selected, translucent = false, bare = false, emphasized = false, children, outside }: Props = $props();

  const board = useBoard();
  const SIDES: { side: Side; position: Position }[] = [
    { side: 'top', position: Position.Top },
    { side: 'right', position: Position.Right },
    { side: 'bottom', position: Position.Bottom },
    { side: 'left', position: Position.Left },
  ];
  const OUTLINE_WIDTH = 2;
  const TRANSLUCENT_PERCENT = 45;
  const MIN_SIZE = 20;

  const boxWidth = $derived(width ?? node.width);
  const boxHeight = $derived(height ?? node.height);
  const slotCount = $derived(board.theme.colors.length);
  const fade = (color: string): string =>
    translucent ? `color-mix(in srgb, ${color} ${TRANSLUCENT_PERCENT}%, transparent)` : color;
  const fill = $derived(bare ? 'none' : fade(paint(node.color, SECONDARY, slotCount)));
  const hasOutline = $derived(!bare || outlineColor(node) !== undefined);
  const outline = $derived(hasOutline ? fade(paint(outlineColor(node), PRIMARY, slotCount)) : 'none');
  const ink = $derived(paint(textColor(node), TEXT, slotCount));
  const stroke = $derived(OUTLINE_WIDTH * strokeScale(node));
  const font = $derived(fontOfRole(board.theme, fontRole(node)));
  const shaped = $derived(typeof node.sides === 'number' && node.sides >= 3 && node.sides !== 4);
  const points = $derived(
    shaped
      ? sidesPolygon(node.sides as number)
          .map(([x, y]) => `${(x + 0.5) * boxWidth},${(y + 0.5) * boxHeight}`)
          .join(' ')
      : '',
  );
  const inset = $derived(shaped ? sidesInset(node.sides) : 0);
</script>

<div
  class="frame"
  class:emphasized
  class:pixel={board.theme.pixelFonts.has(font)}
  style:color={ink}
  style:font-family={fontStack(font)}
  style:text-align={textAlign(node)}
>
  <svg class="shape" viewBox="0 0 {boxWidth} {boxHeight}" preserveAspectRatio="none">
    {#if shaped}
      <polygon {points} fill={fill} stroke={outline} stroke-width={stroke} stroke-dasharray={dashPattern(node)} />
    {:else}
      <rect
        x={stroke / 2}
        y={stroke / 2}
        width={Math.max(0, boxWidth - stroke)}
        height={Math.max(0, boxHeight - stroke)}
        fill={fill}
        stroke={outline}
        stroke-width={stroke}
        stroke-dasharray={dashPattern(node)}
      />
    {/if}
  </svg>
  <div class="content" style:padding="{inset * boxHeight}px {inset * boxWidth}px">
    {@render children()}
  </div>
  {@render outside?.()}
</div>

<NodeResizer isVisible={selected} minWidth={MIN_SIZE} minHeight={MIN_SIZE} color="var(--slot-1)" onResizeEnd={() => board.commitGeometry()} />
{#each SIDES as { side, position } (side)}
  <Handle id={side} type="source" {position} />
{/each}

<style>
  .frame {
    position: relative;
    width: 100%;
    height: 100%;
    transition: transform 160ms ease-out;
  }
  .emphasized {
    transform: scale(1.04);
  }
  .pixel {
    -webkit-font-smoothing: none;
    font-smooth: never;
  }
  .shape {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .content {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
</style>
