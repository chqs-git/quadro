<script lang="ts" module>
  // Registered so a tweened colour interpolates instead of flipping at the halfway mark.
  try {
    CSS.registerProperty({ name: '--node-fill', syntax: '<color>', inherits: true, initialValue: 'transparent' });
  } catch {
    // Already registered by an earlier copy of this module (hot reload).
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Handle, NodeResizer, Position } from '@xyflow/svelte';
  import type { CanvasNode, Side } from '../../canvas/types.ts';
  import { paint, tinted, PRIMARY, SECONDARY, TEXT } from '../../canvas/paint.ts';
  import { strokeScale, dashPattern, outlineColor, textColor, fontRole, textAlign, opacityOf, styled } from '../../canvas/style.ts';
  import { fitTransform, pathOf } from '../../canvas/shapes.ts';
  import { sidesPolygon } from '../../core.ts';
  import type { Visual } from '../../script/api.ts';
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
    receding?: boolean;
    children: Snippet;
    outside?: Snippet;
  }

  let { node, width, height, selected, translucent = false, bare = false, emphasized = false, receding = false, children, outside }: Props = $props();

  const board = useBoard();
  const SIDES: { side: Side; position: Position }[] = [
    { side: 'top', position: Position.Top },
    { side: 'right', position: Position.Right },
    { side: 'bottom', position: Position.Bottom },
    { side: 'left', position: Position.Left },
  ];
  const OUTLINE_WIDTH = 2;
  // Matches the skill renderer's group, so a group reads as a frame, not a node.
  const TRANSLUCENT_PERCENT = 15;
  const TRANSLUCENT_OUTLINE_PERCENT = 50;
  const GROUP_RADIUS = 8;
  const MIN_SIZE = 20;

  const boxWidth = $derived(width ?? node.width);
  const boxHeight = $derived(height ?? node.height);
  const slotCount = $derived(board.theme.colors.length);
  const fade = (color: string, percent = TRANSLUCENT_PERCENT): string =>
    translucent ? `color-mix(in srgb, ${color} ${percent}%, transparent)` : color;
  const look = $derived(styled(node, board.theme.styles));
  const fill = $derived(bare ? 'none' : fade(tinted(paint(look.color, SECONDARY, slotCount, look.colorHex, opacityOf(look, 'color')), look.colorTint, slotCount)));
  const outline = $derived(fade(paint(outlineColor(look), PRIMARY, slotCount, look.outlineColorHex, opacityOf(look, 'outlineColor')), TRANSLUCENT_OUTLINE_PERCENT));
  const ink = $derived(paint(textColor(look), TEXT, slotCount, look.textColorHex, opacityOf(look, 'textColor')));
  const stroke = $derived(OUTLINE_WIDTH * strokeScale(node));
  const font = $derived(fontOfRole(board.theme, fontRole(node)));
  const symbol = $derived(pathOf(node));
  const shaped = $derived(typeof node.sides === 'number' && node.sides >= 3 && node.sides !== 4);
  const points = $derived(
    shaped
      ? sidesPolygon(node.sides as number)
          .map(([x, y]) => `${(x + 0.5) * boxWidth},${(y + 0.5) * boxHeight}`)
          .join(' ')
      : '',
  );

  // An image takes the node's shape; text keeps the box, so a diamond does not eat its corners.
  const clipId = $props.id();
  const clipped = $derived(bare && (symbol !== undefined || shaped));

  let frame: HTMLElement;
  const keyframe = (visual: Visual): Keyframe => ({
    ...(visual.x !== undefined || visual.y !== undefined
      ? { translate: `${(visual.x ?? node.x) - node.x}px ${(visual.y ?? node.y) - node.y}px` }
      : {}),
    ...(visual.scale !== undefined ? { scale: String(visual.scale) } : {}),
    ...(visual.opacity !== undefined ? { opacity: String(visual.opacity) } : {}),
    ...(visual.color !== undefined && !bare ? { '--node-fill': fade(paint(visual.color, SECONDARY, slotCount)) } : {}),
  });
  const shown = $derived.by(() => {
    const visual = board.layer.get(node.id);

    return visual ? keyframe(visual) : {};
  });

  $effect(() =>
    board.layer.attach(node.id, {
      animate: (visual, timing) => (frame ? [frame.animate([keyframe(visual)], timing)] : []),
      element: () => frame,
    }),
  );
</script>

<div
  bind:this={frame}
  class="frame"
  class:emphasized
  class:receding
  class:pixel={board.theme.pixelFonts.has(font)}
  style:color={ink}
  style:font-family={fontStack(font)}
  style:text-align={textAlign(node)}
  style:translate={shown.translate}
  style:scale={shown.scale}
  style:opacity={shown.opacity}
  style:--node-fill={shown['--node-fill'] ?? fill}
>
  <svg class="shape" class:over={bare} viewBox="0 0 {boxWidth} {boxHeight}" preserveAspectRatio="none">
    {#if clipped}
      <clipPath id={clipId}>
        {#if symbol}
          <path d={symbol} transform={fitTransform(symbol, boxWidth, boxHeight)} />
        {:else}
          <polygon {points} />
        {/if}
      </clipPath>
    {/if}
    {#if symbol}
      <path
        d={symbol}
        transform={fitTransform(symbol, boxWidth, boxHeight)}
        vector-effect="non-scaling-stroke"
        style:fill={bare ? 'none' : 'var(--node-fill)'}
        stroke={outline}
        stroke-width={stroke}
        stroke-dasharray={dashPattern(node)}
      />
    {:else if shaped}
      <polygon {points} style:fill={bare ? 'none' : 'var(--node-fill)'} stroke={outline} stroke-width={stroke} stroke-dasharray={dashPattern(node)} />
    {:else}
      <rect
        x={stroke / 2}
        y={stroke / 2}
        width={Math.max(0, boxWidth - stroke)}
        height={Math.max(0, boxHeight - stroke)}
        rx={translucent ? GROUP_RADIUS : 0}
        style:fill={bare ? 'none' : 'var(--node-fill)'}
        stroke={outline}
        stroke-width={stroke}
        stroke-dasharray={dashPattern(node)}
      />
    {/if}
  </svg>
  <div class="content" style:clip-path={clipped ? `url(#${clipId})` : undefined}>
    {@render children()}
  </div>
  {@render outside?.()}
</div>

<NodeResizer
  isVisible={selected && !board.readOnly}
  keepAspectRatio={board.shift}
  minWidth={MIN_SIZE}
  minHeight={MIN_SIZE}
  color="var(--slot-1)"
  onResizeStart={() => board.startResize(node.id)}
  onResize={(_, size) => board.resize(node.id, size)}
  onResizeEnd={() => board.endResize()}
/>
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
  /* The way out mirrors the way in: the group a node is leaving draws back. */
  .receding {
    transform: scale(0.97);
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
  /* An image fills its box, so its outline goes over it. */
  .over {
    z-index: 1;
    pointer-events: none;
  }
  .content {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
</style>
