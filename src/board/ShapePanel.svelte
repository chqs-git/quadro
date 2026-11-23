<script lang="ts" module>
  import type { CanvasEdge, CanvasNode } from '../canvas/types.ts';

  // One node or one edge: a sweep of several has nothing to show a single value for.
  export type Target = { kind: 'node'; node: CanvasNode } | { kind: 'edge'; edge: CanvasEdge };
</script>

<script lang="ts">
  import { fly, scale } from 'svelte/transition';
  import { PRIMARY, SECONDARY, TEXT, paint } from '../canvas/paint.ts';
  import { roleName } from '../canvas/palette.ts';
  import {
    ALIGNS,
    DASHES,
    FONT_ROLES,
    STROKE_WEIGHTS,
    dash,
    fontRole,
    strokeWeight,
    textAlign,
    hexKey,
    withAlign,
    withDash,
    withFontRole,
    withPaint,
    withStrokeWidth,
  } from '../canvas/style.ts';
  import { CIRCLE_SIDES, MIN_SIDES, restack, setSides, sidesOf, updateEdge, updateNode, type Depth } from '../canvas/edits.ts';
  import type { Canvas } from '../canvas/types.ts';
  import Icon, { type IconName } from './Icon.svelte';
  import type { BoardSession } from './session.svelte.ts';
  import { fontOfRole, fontStack, type BoardTheme } from './theme.ts';

  interface Props {
    session: BoardSession;
    theme: BoardTheme;
    target: Target;
  }

  let { session, theme, target }: Props = $props();

  type ColorRow = 'background' | 'outline' | 'text';
  type Row = ColorRow | 'font';

  interface Paint {
    key: string;
    names: string | undefined;
    hex: unknown;
    fallback: number;
  }

  const DEPTHS: { depth: Depth; icon: IconName; title: string }[] = [
    { depth: 'back', icon: 'to_back', title: 'send to back' },
    { depth: 'behind', icon: 'backward', title: 'send backward' },
    { depth: 'ahead', icon: 'forward', title: 'send forward' },
    { depth: 'front', icon: 'to_front', title: 'send to top' },
  ];
  const HEX = /^#[0-9a-f]{6}$/i;
  const CIRCLE_WORDS = ['circle', 'c', 'o', '∞'];
  const BAR_BASE = 3;
  const STROKE_SCALES = [0.5, 1, 2];

  let opened = $state<Row | null>(null);

  const item = $derived(target.kind === 'node' ? target.node : target.edge);
  const id = $derived(item.id);
  const slotCount = $derived(theme.colors.length);

  // The spec's colour is a node's background and an edge's line; outline and text are ours on both.
  const paintAt = (key: string, fallback: number): Paint => {
    const names = item[key];

    return { key, names: typeof names === 'string' && names !== '' ? names : undefined, hex: item[hexKey(key)], fallback };
  };
  const paints = $derived<Record<ColorRow, Paint | null>>(
    target.kind === 'node'
      ? { background: paintAt('color', SECONDARY), outline: paintAt('outlineColor', PRIMARY), text: paintAt('textColor', TEXT) }
      : { background: null, outline: paintAt('color', TEXT), text: paintAt('textColor', TEXT) },
  );
  // An edge has no body and no font, so neither list stays open over one.
  const shownRow = $derived(opened === 'font' ? (target.kind === 'node' ? 'font' : null) : opened && paints[opened] ? opened : null);
  const sides = $derived(target.kind === 'node' ? sidesOf(target.node) : null);

  type Change = <T extends CanvasNode | CanvasEdge>(item: T) => T;

  function closeOnPressAway(event: PointerEvent): void {
    if (opened && !(event.target instanceof Element && event.target.closest('.anchor'))) opened = null;
  }

  function edit(change: Change): void {
    session.apply((canvas: Canvas) => (target.kind === 'node' ? updateNode(canvas, id, change) : updateEdge(canvas, id, change)));
  }

  function setColor(paintOf: Paint, value: string | undefined): void {
    opened = null;
    edit((item) => withPaint(item, paintOf.key, value, theme.colors));
  }

  const nameOf = (paintOf: Paint): string =>
    paintOf.names === undefined ? roleName(paintOf.fallback) : /^\d+$/.test(paintOf.names) ? roleName(Number(paintOf.names)) : paintOf.names;

  const isPicked = (paintOf: Paint, slot: number): boolean =>
    paintOf.names === undefined ? slot === paintOf.fallback : paintOf.names === String(slot);

  const hexOf = (paintOf: Paint): string =>
    paintOf.names && HEX.test(paintOf.names) ? paintOf.names : (theme.colors[Number(paintOf.names ?? paintOf.fallback)] ?? '#000000');

  const toggle = (row: Row): void => {
    opened = opened === row ? null : row;
  };

  const sidesLabel = (count: number): string => (count === CIRCLE_SIDES ? 'circle' : String(count));

  function typedSides(event: Event & { currentTarget: HTMLInputElement }): void {
    const typed = event.currentTarget.value.trim().toLowerCase();
    const count = CIRCLE_WORDS.includes(typed) ? CIRCLE_SIDES : Number.parseInt(typed, 10);

    if (Number.isFinite(count) && count >= MIN_SIDES) session.apply((canvas) => setSides(canvas, id, count), `sides:${id}`);
  }
</script>

<svelte:window onpointerdowncapture={closeOnPressAway} onkeydown={(event) => event.key === 'Escape' && (opened = null)} />

<aside class="chrome-panel shape" aria-label="Configure" transition:fly={{ x: -8, duration: 150 }}>
  {#snippet colorChip(row: ColorRow, paintOf: Paint)}
    <span class="label">{row}</span>
    <div class="anchor">
      <button class="chrome-row chip" class:on={shownRow === row} onclick={() => toggle(row)}>
        <span class="chrome-dot" style:background={paint(paintOf.names, paintOf.fallback, slotCount, paintOf.hex)}></span>
        {nameOf(paintOf)}
      </button>
      {#if shownRow === row}
        <div class="chrome-menu dropdown" role="listbox" transition:scale={{ start: 0.96, duration: 120 }}>
          <label class="chrome-row">
            <Icon name="plus" />
            new
            <input class="picker" type="color" value={hexOf(paintOf)} onchange={(event) => setColor(paintOf, event.currentTarget.value)} />
          </label>
          {#each theme.colors as color, slot (slot)}
            <button class="chrome-row" class:on={isPicked(paintOf, slot)} onclick={() => setColor(paintOf, slot === paintOf.fallback ? undefined : String(slot))}>
              <span class="chrome-dot" style:background={color}></span>
              {roleName(slot)}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/snippet}

  <div class="group">
    {#each ['background', 'outline', 'text'] as const as row (row)}
      {#if paints[row]}{@render colorChip(row, paints[row])}{/if}
    {/each}
  </div>

  {#if target.kind === 'node'}
    {@const node = target.node}
    <div class="group">
      <span class="label">font</span>
      <div class="anchor">
        <button class="chrome-row chip" class:on={shownRow === 'font'} onclick={() => toggle('font')}>
          <span style:font-family={fontStack(fontOfRole(theme, fontRole(node)))}>{FONT_ROLES[fontRole(node)]}</span>
        </button>
        {#if shownRow === 'font'}
          <div class="chrome-menu dropdown" role="listbox" transition:scale={{ start: 0.96, duration: 120 }}>
            {#each FONT_ROLES as role, at (role)}
              <button
                class="chrome-row"
                class:on={at === fontRole(node)}
                onclick={() => {
                  opened = null;
                  edit((item) => withFontRole(item, at));
                }}
              >
                <span style:font-family={fontStack(fontOfRole(theme, at))}>{role}</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>

    </div>
  {/if}

  <div class="group">
    {#if target.kind === 'node'}
      {@const node = target.node}
      <span class="label">align</span>
      <div class="segments">
        {#each ALIGNS as align (align)}
          <button class="chrome-row" class:on={textAlign(node) === align} onclick={() => edit((item) => withAlign(item, align))}>{align}</button>
        {/each}
      </div>

      <span class="label">depth</span>
      <div class="segments">
        {#each DEPTHS as { depth, icon, title } (depth)}
          <button class="chrome-row" {title} onclick={() => session.apply((canvas) => restack(canvas, id, depth))}>
            <Icon name={icon} />
          </button>
        {/each}
      </div>
    {/if}

    <span class="label">width</span>
    <div class="segments">
      {#each STROKE_WEIGHTS as weight (weight)}
        <button class="chrome-row" class:on={strokeWeight(item) === weight} title="weight {weight}" onclick={() => edit((item) => withStrokeWidth(item, weight))}>
          <span class="bar" style:height="{BAR_BASE * STROKE_SCALES[weight - 1]}px"></span>
        </button>
      {/each}
    </div>

    {#if target.kind === 'edge'}
      <span class="label">line</span>
      <div class="segments">
        {#each DASHES as line (line)}
          <button class="chrome-row" class:on={dash(target.edge) === line} onclick={() => edit((item) => withDash(item, line))}>{line}</button>
        {/each}
      </div>
    {/if}

    {#if sides !== null}
      <span class="label">sides</span>
      <div class="control">
        <input
          class="slider"
          type="range"
          min={MIN_SIDES}
          max={CIRCLE_SIDES}
          step="1"
          value={sides}
          oninput={(event) => session.apply((canvas) => setSides(canvas, id, Number(event.currentTarget.value)), `sides:${id}`)}
          onchange={() => session.settle()}
        />
        <input class="chrome-field sides mono" value={sidesLabel(sides)} oninput={typedSides} onblur={() => session.settle()} />
      </div>
    {/if}
  </div>

</aside>

<style>
  /* One label column for the whole panel, sized by its widest label; groups share it through subgrid. */
  .shape {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--space-4) var(--space-3);
    top: 64px;
    left: var(--space-3);
    width: 21em;
  }
  .shape .group {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .shape .group + .group {
    margin-top: 0;
  }
  .label {
    color: var(--muted);
  }
  .anchor,
  .chip,
  .segments,
  .control {
    min-width: 0;
  }
  .anchor {
    position: relative;
  }
  .chip {
    width: 100%;
    box-sizing: border-box;
  }
  .dropdown {
    position: absolute;
    top: calc(100% + var(--space-1));
    right: 0;
    left: 0;
    min-width: 0;
    max-height: 14em;
    overflow-y: auto;
    transform-origin: top;
  }
  /* Kept in the layout, not hidden: a hidden colour input will not open its picker everywhere. */
  .picker {
    position: absolute;
    width: 0;
    height: 0;
    opacity: 0;
  }
  .chip {
    overflow: hidden;
    background: var(--field);
    white-space: nowrap;
  }
  .segments,
  .control {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .segments {
    padding: 2px;
    border-radius: var(--radius-s);
    background: var(--field);
  }
  .segments .chrome-row {
    flex: 1 1 0;
    height: 1.85em;
    min-width: 0;
    justify-content: center;
    padding-inline: var(--space-1);
  }
  .segments .chrome-row:not(.on) {
    color: var(--muted);
  }
  .bar {
    width: 1.5em;
    border-radius: 999px;
    background: currentColor;
  }
  .slider {
    flex: 1;
    min-width: 0;
    height: 1.25em;
    background: none;
    appearance: none;
    cursor: pointer;
  }
  .slider::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 999px;
    background: var(--field);
  }
  .slider::-moz-range-track {
    height: 4px;
    border-radius: 999px;
    background: var(--field);
  }
  .slider::-webkit-slider-thumb {
    width: 0.9em;
    height: 0.9em;
    margin-top: calc((4px - 0.9em) / 2);
    border: none;
    border-radius: 50%;
    background: var(--fg);
    appearance: none;
    transition: transform var(--fast) var(--ease);
  }
  .slider::-moz-range-thumb {
    width: 0.9em;
    height: 0.9em;
    border: none;
    border-radius: 50%;
    background: var(--fg);
  }
  .slider:hover::-webkit-slider-thumb {
    transform: scale(1.15);
  }
  .sides {
    width: 4em;
    text-align: center;
  }
</style>
