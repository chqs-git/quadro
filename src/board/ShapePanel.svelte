<script lang="ts" module>
  import type { CanvasEdge, CanvasNode } from '../canvas/types.ts';

  // One node or one edge: a sweep of several has nothing to show a single value for.
  export type Target = { kind: 'node'; node: CanvasNode } | { kind: 'edge'; edge: CanvasEdge };
</script>

<script lang="ts">
  import { fade, fly, scale, slide } from 'svelte/transition';
  import { PRIMARY, TEXT, paint } from '../canvas/paint.ts';
  import { alphaOf, rgbOf, withAlpha } from '../canvas/palette.ts';
  import StyleSwatch from './StyleSwatch.svelte';
  import ColorPicker from './ColorPicker.svelte';
  import {
    ALIGNS,
    DASHES,
    VERTICAL_ALIGNS,
    FONT_ROLES,
    STROKE_WEIGHTS,
    dash,
    fontRole,
    strokeWeight,
    textAlign,
    verticalAlign,
    hexKey,
    opacityOf,
    withAlign,
    withOpacity,
    withVerticalAlign,
    withDash,
    withFontRole,
    withPaint,
    withStrokeWidth,
    withStyle,
    ROUTES,
    route,
    withRoute,
    styled,
    LOOK_KEYS,
    withOwnSlot,
    CHART_ROLES,
    textColor,
    chartLook,
    hasChartColors,
    withChartColor,
    withChartRole,
    withoutChartColors,
    type ChartRole,
  } from '../canvas/style.ts';
  import { graphColorCount } from './markdown.ts';
  import { isImage } from '../core.ts';
  import LookSlots from './LookSlots.svelte';
  import { CIRCLE_SIDES, MIN_SIDES, RECT_SIDES, restack, setShape, setSides, sidesOf, updateEdge, updateNode, type Depth } from '../canvas/edits.ts';
  import { MORE_SHAPES, ROW_SHAPES, SHAPES, SQUARE, fitTransform, keepShape, pathOf, savedShapes, shapeOf } from '../canvas/shapes.ts';
  import type { Canvas } from '../canvas/types.ts';
  import Icon, { type IconName } from './Icon.svelte';
  import PathWriter from './PathWriter.svelte';
  import type { BoardSession } from './session.svelte.ts';
  import { fontOfRole, fontStack, type BoardTheme } from './theme.ts';

  interface Props {
    session: BoardSession;
    theme: BoardTheme;
    target: Target;
  }

  let { session, theme, target }: Props = $props();

  type ColorRow = 'line' | 'text';
  type Row = ColorRow | 'style' | 'font' | 'shapes';

  interface Paint {
    key: string;
    names: string | undefined;
    hex: unknown;
    fallback: number;
    opacity: number;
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
  let custom = $state(false);
  const FULL = 100;
  let writing = $state(false);
  let saved = $state(savedShapes());

  const item = $derived(target.kind === 'node' ? target.node : target.edge);
  const id = $derived(item.id);
  const slotCount = $derived(theme.colors.length);

  // The spec's colour is a node's background and an edge's line; outline and text are ours on both.
  const paintAt = (key: string, fallback: number): Paint => {
    const names = item[key];

    return { key, names: typeof names === 'string' && names !== '' ? names : undefined, hex: item[hexKey(key)], fallback, opacity: opacityOf(item, key) };
  };
  // A node's colours come from a theme style; an edge still picks its own.
  const paints = $derived<Record<ColorRow, Paint> | null>(target.kind === 'edge' ? { line: paintAt('color', TEXT), text: paintAt('textColor', TEXT) } : null);
  const shownRow = $derived(opened === 'line' || opened === 'text' ? (paints ? opened : null) : target.kind === 'node' ? opened : null);
  const styleName = $derived(typeof item.style === 'string' ? item.style : undefined);
  const pickedStyle = $derived(theme.styles.find((style) => style.name === styleName));
  // Sides turn the square into a polygon, so they belong to the square alone.
  const sides = $derived(target.kind === 'node' && pathOf(target.node) === undefined ? sidesOf(target.node) : null);

  type Change = <T extends CanvasNode | CanvasEdge>(item: T) => T;

  function closeOnPressAway(event: PointerEvent): void {
    const inside = (selector: string): boolean => event.target instanceof Element && event.target.closest(selector) !== null;
    if (opened && !inside('.anchor')) opened = null;
    if (tuning && !inside('.tune-popup, .tune')) tuning = null;
    if (picking && !inside('.graph-popup, .graph-color')) picking = null;
  }

  // Beside the panel, level with the button, so the panel itself never moves.
  let tuning: { top: number; left: number } | null = $state(null);

  // Placed for the node it opened on; another selection would leave it stranded.
  $effect(() => {
    void id;
    tuning = null;
    picking = null;
  });

  // One swatch per colour the node's most colourful graph shows, then its text and lines.
  let counted = $state<{ id: string; count: number | null } | null>(null);
  // Only the selected node's own count: another node's would show, and save, the wrong number of colours.
  const graphCount = $derived(counted?.id === id ? counted.count : null);
  let picking: { at: number | ChartRole; top: number; left: number } | null = $state(null);
  const look = $derived(chartLook(item, slotCount));
  const nodeLook = $derived(styled(item, theme.styles));
  // What a role draws in: its pick, else the node's own text colour and the theme's lines.
  const roleColor = (role: ChartRole): string => {
    const slot = look[role];
    if (slot !== null) return theme.colors[slot];

    return role === 'text' ? paint(textColor(nodeLook), TEXT, slotCount, nodeLook.textColorHex, opacityOf(nodeLook, 'textColor')) : theme.colors[PRIMARY];
  };
  const ROLE_GLYPHS: Record<ChartRole, string> = { text: 'A', lines: '–' };
  const pickedSlot = (at: number | ChartRole): number | null => (typeof at === 'number' ? look.palette[at] : look[at]);
  const pickLabel = (at: number | ChartRole): string => (typeof at === 'number' ? `colour ${at + 1}` : at);
  const graphText = $derived(target.kind === 'node' && target.node.type === 'text' ? (target.node.text ?? '') : '');

  $effect(() => {
    let current = true;
    const countedFor = id;
    graphColorCount(graphText, theme.styles).then((count) => current && (counted = { id: countedFor, count }));

    return () => {
      current = false;
    };
  });

  function setChartColor(at: number | ChartRole, slot: number | null): void {
    edit((item) => (typeof at === 'number' ? withChartColor(item, look, graphCount ?? 0, at, slot ?? look.palette[at]) : withChartRole(item, at, slot)));
  }

  function pickGraphColor(event: MouseEvent & { currentTarget: HTMLElement }, at: number | ChartRole): void {
    opened = null;
    tuning = null;
    const panel = event.currentTarget.closest('.shape')!.getBoundingClientRect();
    picking = picking?.at === at ? null : { at, top: event.currentTarget.getBoundingClientRect().top, left: panel.right + POPUP_GAP };
  }
  const POPUP_GAP = 8;

  function tune(event: MouseEvent & { currentTarget: HTMLElement }): void {
    opened = null;
    picking = null;
    const panel = event.currentTarget.closest('.shape')!.getBoundingClientRect();
    tuning = tuning ? null : { top: event.currentTarget.getBoundingClientRect().top, left: panel.right + POPUP_GAP };
  }

  // The node's own keys win over its style's, so an override is just a key on the node.
  const resetLook = (): void => edit((item) => withStyle(item, styleName));

  $effect(() => {
    if (opened === null) session.settle();
  });

  function edit(change: Change, coalesce: string | null = null): void {
    session.apply((canvas: Canvas) => (target.kind === 'node' ? updateNode(canvas, id, change) : updateEdge(canvas, id, change)), coalesce);
  }

  // A theme position brings its own alpha, so picking one drops a custom colour's.
  function setColor(paintOf: Paint, value: string | undefined): void {
    opened = null;
    edit((item) => withOpacity(withPaint(item, paintOf.key, value, theme.colors), paintOf.key, FULL));
  }

  // The spec's hex has no alpha, so it is kept beside the colour.
  function pickCustom(paintOf: Paint, hex: string): void {
    edit((item) => withOpacity(withPaint(item, paintOf.key, rgbOf(hex), theme.colors), paintOf.key, alphaOf(hex)), `color:${id}:${paintOf.key}`);
  }

  const isPicked = (paintOf: Paint, slot: number): boolean =>
    paintOf.names === undefined ? slot === paintOf.fallback : paintOf.names === String(slot);

  const hexOf = (paintOf: Paint): string =>
    paintOf.names && HEX.test(paintOf.names) ? paintOf.names : (theme.colors[Number(paintOf.names ?? paintOf.fallback)] ?? '#000000').slice(0, 7);

  const toggle = (row: Row): void => {
    opened = opened === row ? null : row;
    custom = false;
  };

  function pickStyle(name: string): void {
    opened = null;
    edit((item) => withStyle(item, name));
  }

  function openWriter(): void {
    opened = null;
    writing = true;
  }

  function closeWriter(written: string | null): void {
    writing = false;
    session.settle();
    if (written !== null) saved = keepShape(saved, written);
  }

  function pickShape(shape: string | undefined): void {
    opened = null;
    session.apply((canvas) => setShape(canvas, id, shape));
  }

  const sidesLabel = (count: number): string => (count === CIRCLE_SIDES ? 'circle' : String(count));

  function typedSides(event: Event & { currentTarget: HTMLInputElement }): void {
    const typed = event.currentTarget.value.trim().toLowerCase();
    const count = CIRCLE_WORDS.includes(typed) ? CIRCLE_SIDES : Number.parseInt(typed, 10);

    if (Number.isFinite(count) && count >= MIN_SIDES) session.apply((canvas) => setSides(canvas, id, count), `sides:${id}`);
  }
</script>

<svelte:window onpointerdowncapture={closeOnPressAway} onkeydown={(event) => event.key === 'Escape' && ((opened = null), (tuning = null), (picking = null))} />

{#snippet outline(d: string)}
  <svg class="glyph" viewBox="-0.1 -0.1 1.2 1.2" preserveAspectRatio="none">
    <path {d} transform={fitTransform(d, 1, 1)} vector-effect="non-scaling-stroke" />
  </svg>
{/snippet}

<aside class="chrome-panel shape" aria-label="Configure" transition:fly={{ x: -8, duration: 150 }}>
  {#snippet colorChip(row: ColorRow, paintOf: Paint)}
    <span class="label">{row}</span>
    <div class="anchor">
      <button class="chrome-row chip" class:on={shownRow === row} onclick={() => toggle(row)}>
        <span class="chrome-dot" style:background={paint(paintOf.names, paintOf.fallback, slotCount, paintOf.hex, paintOf.opacity)}></span>
        <span class="mono">{withAlpha(hexOf(paintOf), paintOf.opacity)}</span>
      </button>
      {#if shownRow === row}
        <div class="chrome-menu dropdown" class:custom role="listbox" transition:scale={{ start: 0.96, duration: 120 }}>
          {#if custom}
            <div in:fade={{ duration: 140 }}>
              {#key id}<ColorPicker value={withAlpha(hexOf(paintOf), paintOf.opacity)} onpick={(hex) => pickCustom(paintOf, hex)} />{/key}
            </div>
          {:else}
          <div class="swatches">
            {#each theme.colors as color, slot (slot)}
              <button class="chrome-row" class:on={isPicked(paintOf, slot)} title={color} aria-label={color} onclick={() => setColor(paintOf, slot === paintOf.fallback ? undefined : String(slot))}>
                <span class="chrome-dot" style:background={color}></span>
              </button>
            {/each}
            <button class="chrome-row" title="custom colour" aria-label="custom colour" onclick={() => (custom = true)}><Icon name="plus" /></button>
          </div>
          {/if}
        </div>
      {/if}
    </div>
  {/snippet}

  <div class="group">
    {#if paints}
      {#each ['line', 'text'] as const as row (row)}
        {@render colorChip(row, paints[row])}
      {/each}
    {:else}
      <span class="label">style</span>
      <div class="anchor with-tune">
        <button class="chrome-row chip" class:on={shownRow === 'style'} onclick={() => toggle('style')}>
          <StyleSwatch look={styled(item, theme.styles)} {slotCount} />
          <span class:dim={!pickedStyle}>{pickedStyle?.name ?? (LOOK_KEYS.some((key) => key in item) ? 'custom' : 'default')}</span>
        </button>
        {#if shownRow === 'style'}
          <div class="chrome-menu dropdown" role="listbox" transition:scale={{ start: 0.96, duration: 120 }}>
            {#each theme.styles as style (style.name)}
              <button class="chrome-row" class:on={style.name === styleName} onclick={() => pickStyle(style.name)}>
                <StyleSwatch look={style} {slotCount} />
                {style.name}
              </button>
            {/each}
          </div>
        {/if}
        <button class="chrome-row tune" class:on={tuning !== null} title="Customise for this node" aria-label="Customise for this node" onclick={tune}><Icon name="pen" /></button>
      </div>
      {#if tuning}
        {@const overridden = LOOK_KEYS.some((key) => key in item)}
        <div class="chrome-menu tune-popup" style:top="{tuning.top}px" style:left="{tuning.left}px" transition:scale={{ start: 0.94, duration: 140 }}>
          <LookSlots look={styled(item, theme.styles)} colors={theme.colors} onslot={(key, slot, tint) => edit((item) => withOwnSlot(item, styled(item, theme.styles), key, slot, theme.colors, tint))}
          />
          {#if overridden}
            <button class="chrome-row reset" transition:slide={{ duration: 120 }} onclick={resetLook}><Icon name="undo" />Reset to {pickedStyle?.name ?? 'default'}</button>
          {/if}
        </div>
      {/if}
      {#if graphCount !== null}
        <span class="label" transition:fade={{ duration: 120 }}>chart</span>
        <div class="segments chart-colors" transition:fade={{ duration: 120 }}>
          {#each look.palette.slice(0, graphCount) as slot, at (at)}
            <button
              class="swatch graph-color"
              class:on={picking?.at === at}
              style:--swatch={theme.colors[slot]}
              title="colour {at + 1}"
              aria-label="colour {at + 1}"
              onclick={(event) => pickGraphColor(event, at)}
            ></button>
          {/each}
          <span class="roles">
            {#each CHART_ROLES as role (role)}
              <button
                class="role graph-color"
                class:on={picking?.at === role}
                class:auto={look[role] === null}
                style:--role={roleColor(role)}
                style:color={theme.colors[0]}
                title={role}
                aria-label={role}
                onclick={(event) => pickGraphColor(event, role)}
              >{ROLE_GLYPHS[role]}</button>
            {/each}
          </span>
        </div>
      {/if}
      {#if picking}
        {@const at = picking.at}
        <div class="chrome-menu tune-popup graph-popup" style:top="{picking.top}px" style:left="{picking.left}px" transition:scale={{ start: 0.94, duration: 140 }}>
          <span class="popup-label">{pickLabel(at)}</span>
          <div class="slots">
            {#if typeof at !== 'number'}
              <button class="swatch" class:on={pickedSlot(at) === null} style:--swatch="transparent" title="auto" aria-label="auto" onclick={() => setChartColor(at, null)}></button>
            {/if}
            {#each theme.colors as color, slot (slot)}
              <button class="swatch" class:on={pickedSlot(at) === slot} style:--swatch={color} title={color} aria-label={color} onclick={() => setChartColor(at, slot)}></button>
            {/each}
          </div>
          {#if hasChartColors(item)}
            <button class="chrome-row reset" transition:slide={{ duration: 120 }} onclick={() => edit(withoutChartColors)}><Icon name="undo" />Reset to theme</button>
          {/if}
        </div>
      {/if}
    {/if}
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

      {#if node.type === 'text' || (node.type === 'file' && isImage(node.file ?? ''))}
        <span class="label">height</span>
        <div class="segments">
          {#each VERTICAL_ALIGNS as align (align)}
            <button class="chrome-row" class:on={verticalAlign(node) === align} onclick={() => edit((item) => withVerticalAlign(item, align))}>{align}</button>
          {/each}
        </div>
      {/if}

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

      <span class="label">path</span>
      <div class="segments">
        {#each ROUTES as to (to)}
          <button class="chrome-row" class:on={route(target.edge) === to} onclick={() => edit((item) => withRoute(item, to))}>{to}</button>
        {/each}
      </div>
    {/if}

    {#if target.kind === 'node'}
      {@const node = target.node}
      {@const symbol = shapeOf(node)}
      {@const path = pathOf(node)}
      {@const choices = [...MORE_SHAPES.map((name) => ({ title: name, shape: name, d: SHAPES[name] })), ...saved.map((d) => ({ title: 'your shape', shape: d, d }))]}
      <span class="label">shape</span>
      <div class="anchor">
        <div class="segments">
          {#each [undefined, ...ROW_SHAPES] as shape (shape ?? 'square')}
            <button
              class="chrome-row"
              class:on={shape === undefined ? sides === RECT_SIDES : symbol === shape}
              title={shape ?? 'square'}
              aria-label={shape ?? 'square'}
              onclick={() => pickShape(shape)}
            >
              {@render outline(shape ? SHAPES[shape] : SQUARE)}
            </button>
          {/each}
          <button
            class="chrome-row"
            class:on={shownRow === 'shapes' || (path !== undefined && !(symbol && ROW_SHAPES.includes(symbol)))}
            title="more shapes"
            aria-label="more shapes"
            onclick={() => toggle('shapes')}
          >
            <Icon name="plus" />
          </button>
        </div>
        {#if shownRow === 'shapes'}
          <div class="chrome-menu more" transition:scale={{ start: 0.96, duration: 120 }}>
            <div class="grid">
              {#each choices as { title, shape, d } (shape)}
                <button class="chrome-row" class:on={node.shape === shape} {title} aria-label={title} onclick={() => pickShape(shape)}>
                  {@render outline(d)}
                </button>
              {/each}
              <button class="chrome-row" title="draw your own" aria-label="draw your own" onclick={openWriter}>
                <Icon name="pen" />
              </button>
            </div>
          </div>
        {/if}
      </div>
      {#if writing}
        <PathWriter start={path ?? SQUARE} onpath={(written) => session.apply((canvas) => setShape(canvas, id, written), `shape:${id}`)} onclose={closeWriter} />
      {/if}
    {/if}

    {#if sides !== null}
      <span class="label" transition:slide={{ duration: 150 }}>sides</span>
      <div class="control" transition:slide={{ duration: 150 }}>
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
  .dropdown.custom {
    max-height: none;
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
  .glyph {
    flex-shrink: 0;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
    width: 1.4em;
    height: 1em;
  }
  .more {
    position: absolute;
    top: calc(100% + var(--space-1));
    left: 0;
    flex-direction: row;
    gap: var(--space-3);
    min-width: 0;
    padding: var(--space-2);
    transform-origin: top left;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(4, 2.25em);
    align-content: start;
    gap: var(--space-1);
  }
  .grid .chrome-row {
    height: 2.25em;
    justify-content: center;
    padding: 0;
  }
  .grid .chrome-row:not(.on) {
    color: var(--muted);
  }
  .swatches {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: var(--space-1);
  }
  .swatches .chrome-row {
    justify-content: center;
    padding: var(--space-1);
  }
  .dim,
  .reset {
    color: var(--muted);
  }
  .with-tune {
    display: flex;
    gap: var(--space-1);
  }
  .with-tune .chip {
    flex: 1;
  }
  .tune {
    flex-shrink: 0;
    color: var(--muted);
  }
  .tune-popup {
    gap: var(--space-2);
    width: 15em;
    padding: var(--space-2);
    transform-origin: top left;
  }
  .chart-colors,
  .roles,
  .slots {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
  }
  .chart-colors {
    padding: var(--space-1);
  }
  .roles {
    display: contents;
  }
  /* A tile in the role's colour, lettered like a style swatch. */
  .role {
    display: grid;
    place-items: center;
    width: 1.5em;
    height: 1.5em;
    padding: 0;
    border: none;
    border-radius: var(--radius-s);
    background: var(--role);
    font-family: var(--font-ui);
    font-size: var(--text-s);
    font-weight: 700;
    cursor: pointer;
    transition: transform var(--fast) var(--ease);
  }
  .role:hover {
    transform: scale(1.12);
  }
  .role:active {
    transform: scale(0.94);
  }
  .role.on {
    box-shadow:
      inset 0 0 0 2px var(--accent),
      inset 0 0 0 3px var(--surface);
  }
  .role.auto:not(.on) {
    opacity: 0.6;
  }
  .popup-label {
    padding: var(--space-1) var(--space-2) 0;
    color: var(--muted);
    font-size: var(--text-s);
  }
  .sides {
    width: 4em;
    text-align: center;
  }
</style>
