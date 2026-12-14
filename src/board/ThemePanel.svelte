<script lang="ts">
  import { freshThemeName, saveTheme, setFonts, setStyles, setTheme, themePanel, type Fonts, type Style, type Theme } from '../core.ts';
  import {
    DEFAULT_FONT,
    MAX_COLORS,
    MIN_COLORS,
    dirty,
    fontLabel,
    fontOf,
    named,
    pickTheme,
    resized,
    themeRows,
    withColor,
    withFont,
    withoutFont,
  } from '../canvas/palette.ts';
  import { fly, scale } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import { FONT_ROLES, lookSlot, withLookSlot, withStyle } from '../canvas/style.ts';
  import { PRIMARY, SECONDARY, TEXT } from '../canvas/paint.ts';
  import StyleSwatch from './StyleSwatch.svelte';
  import type { BoardSession } from './session.svelte.ts';
  import { fontStack } from './theme.ts';
  import NamePrompt from './NamePrompt.svelte';
  import ColorPicker from './ColorPicker.svelte';

  let { session }: { session: BoardSession } = $props();

  const panel = $derived(themePanel(session.canvas));
  const live = $derived(panel.live);
  const kind = $derived(named(panel));
  const unsaved = $derived(dirty(panel));

  let targeting: number | null = $state(null);
  const POPUP_GAP = 8;
  const POPUP_HEIGHT = 260;

  // Beside the panel, level with the swatch, so the panel itself never moves.
  let picking: { slot: number; top: number; right: number } | null = $state(null);

  function besidePanel(event: MouseEvent & { currentTarget: HTMLElement }): { top: number; right: number } {
    const row = event.currentTarget.getBoundingClientRect();
    const panelLeft = event.currentTarget.closest('.theme')?.getBoundingClientRect().left ?? row.left;

    return { top: Math.max(POPUP_GAP, Math.min(row.top, innerHeight - POPUP_HEIGHT - POPUP_GAP)), right: innerWidth - panelLeft + POPUP_GAP };
  }

  function pick(slot: number, event: MouseEvent & { currentTarget: HTMLElement }): void {
    session.settle();
    styling = null;
    picking = picking?.slot === slot ? null : { slot, ...besidePanel(event) };
  }

  function closeOnPressAway(event: PointerEvent): void {
    if ((picking || styling) && !(event.target instanceof Element && event.target.closest('.color-popup, .swatch, .style-popup, .style-row'))) {
      picking = null;
      styling = null;
      session.settle();
    }
  }

  const STYLE_PAINTS = [
    { key: 'color', label: 'fill', fallback: SECONDARY, clear: true },
    { key: 'outlineColor', label: 'outline', fallback: PRIMARY, clear: true },
    { key: 'textColor', label: 'text', fallback: TEXT, clear: false },
  ];

  let styling: { at: number; top: number; right: number } | null = $state(null);
  const styles = $derived(panel.styles);

  function openStyle(at: number, event: MouseEvent & { currentTarget: HTMLElement }): void {
    picking = null;
    styling = styling?.at === at ? null : { at, ...besidePanel(event) };
  }

  const writeStyles = (next: Style[], coalesce: string | null = null): void => session.apply((canvas) => setStyles(canvas, next), coalesce);

  const changeStyle = (at: number, change: (style: Style) => Style): void => writeStyles(styles.map((style, had) => (had === at ? change(style) : style)));

  function addStyle(): void {
    const name = (Array.from({ length: styles.length + 1 }, (_, n) => `style ${n + 1}`)).find((name) => !styles.some((style) => style.name === name))!;
    writeStyles([...styles, { name, color: '0', outlineColor: '3' }]);
  }

  // The nodes wearing a style follow it to its new name.
  function renameStyle(at: number, event: Event & { currentTarget: HTMLInputElement }): void {
    const from = styles[at].name;
    const to = event.currentTarget.value.trim();
    if (!to || to === from || styles.some((style) => style.name === to)) return void (event.currentTarget.value = from);

    session.apply((canvas) => {
      const restyled = setStyles(canvas, styles.map((style, had) => (had === at ? { ...style, name: to } : style)));

      return { ...restyled, nodes: restyled.nodes.map((node) => (node.style === from ? { ...node, style: to } : node)) };
    });
  }

  // Its nodes let go of it, or a later style given the freed name would dress them.
  function removeStyle(at: number): void {
    const name = styles[at].name;
    styling = null;
    session.apply((canvas) => {
      const restyled = setStyles(canvas, styles.filter((_, had) => had !== at));

      return { ...restyled, nodes: restyled.nodes.map((node) => (node.style === name ? withStyle(node, undefined) : node)) };
    });
  }
  let naming: string | null = $state(null);

  const write = (theme: Theme, coalesce: string | null = null): void => {
    if (JSON.stringify(theme) !== JSON.stringify(live)) session.apply((canvas) => setTheme(canvas, theme), coalesce);
  };

  const writeFonts = (fonts: Fonts): void => session.apply((canvas) => setFonts(canvas, fonts));

  // A preset cannot be written to, so saving an edit to one makes a theme, and that needs a name.
  function keep(): void {
    if (!unsaved) return;

    if (kind === 'custom') session.apply((canvas) => saveTheme(canvas, live) ?? canvas);
    else naming = freshThemeName(session.canvas, live.name);
  }

  function saveAs(name: string): boolean {
    const saved = saveTheme(session.canvas, { name, colors: live.colors });
    if (!saved) return false;

    session.apply(() => saved);

    return true;
  }

  function saveKey(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      keep();
    }
  }
</script>

<svelte:window onkeydown={(event) => (saveKey(event), event.key === 'Escape' && (picking = null))} onpointerdowncapture={closeOnPressAway} />

{#if picking && picking.slot < live.colors.length}
  {@const slot = picking.slot}
  <div class="chrome-menu color-popup" style:top="{picking.top}px" style:right="{picking.right}px" transition:scale={{ start: 0.94, duration: 140 }}>
    {#key slot}
      <ColorPicker value={live.colors[slot]} onpick={(hex) => write(withColor(live, slot, hex), `color:${slot}`)} />
    {/key}
    <!-- Only the last goes: removing one between would shift every slot after it. -->
    {#if slot === live.colors.length - 1 && live.colors.length > MIN_COLORS}
      <button class="chrome-row remove" onclick={() => { const shrunk = resized(live, -1); picking = null; if (shrunk) write(shrunk); }}><Icon name="close" />Remove</button>
    {/if}
  </div>
{/if}

{#if styling && styling.at < styles.length}
  {@const at = styling.at}
  {@const style = styles[at]}
  <div class="chrome-menu style-popup" style:top="{styling.top}px" style:right="{styling.right}px" transition:scale={{ start: 0.94, duration: 140 }}>
    {#key style.name}
      <input class="chrome-field" value={style.name} aria-label="Style name" onchange={(event) => renameStyle(at, event)} onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()} />
    {/key}
    {#each STYLE_PAINTS as { key, label, fallback, clear } (key)}
      {@const slot = lookSlot(style, key, fallback)}
      <span class="popup-label">{label}</span>
      <div class="slots">
        {#each live.colors as color, at_slot (at_slot)}
          <button class="swatch" class:on={slot === at_slot} style:--swatch={color} title={color} aria-label={color} onclick={() => changeStyle(at, (had) => withLookSlot(had, key, at_slot))}></button>
        {/each}
        {#if clear}
          <button class="swatch none" class:on={slot === null} style:--swatch="transparent" title="none" aria-label="none" onclick={() => changeStyle(at, (had) => withLookSlot(had, key, null))}></button>
        {/if}
      </div>
    {/each}
    <button class="chrome-row remove" onclick={() => removeStyle(at)}><Icon name="close" />Remove</button>
  </div>
{/if}

<aside class="chrome-panel theme" aria-label="Theme" transition:fly={{ x: 8, duration: 150 }}>
  <div class="group">
    <div class="chrome-list">
      {#each styles as style, at (style.name)}
        <button class="chrome-row style-row" class:on={styling?.at === at} onclick={(event) => openStyle(at, event)} transition:scale={{ start: 0.96, duration: 120 }}>
          <StyleSwatch look={style} slotCount={live.colors.length} />
          {style.name}
        </button>
      {/each}
    </div>
    <button class="chrome-row add-style" title="Add a node style" onclick={addStyle}><Icon name="plus" /></button>
  </div>

  <div class="group">
    <div class="palette">
      {#each live.colors as color, slot (slot)}
        <button class="swatch" class:on={picking?.slot === slot} style:--swatch={color} title={color} aria-label="Edit {color}" onclick={(event) => pick(slot, event)} transition:scale={{ start: 0.6, duration: 140 }}></button>
      {/each}
      {#if live.colors.length < MAX_COLORS}
        <button class="swatch add" title="Add a colour" aria-label="Add a colour" onclick={() => { const grown = resized(live, 1); if (grown) write(grown); }}><Icon name="plus" /></button>
      {/if}
    </div>
  </div>

  <div class="group">
    <div class="chrome-list">
      {#each themeRows(panel) as row (row.name)}
        <button class="chrome-row" class:on={row.name === live.name} onclick={() => write(pickTheme(panel, row.name) ?? row)}>{row.name}</button>
      {/each}
    </div>
    <div class="buttons">
      <button class="chrome-row grow" class:dim={!unsaved} class:unsaved title="Save (⌘S)" onclick={keep}>Save</button>
      <button class="chrome-row grow" title="New theme from these colors" onclick={() => (naming = freshThemeName(session.canvas, live.name))}>New</button>
    </div>
  </div>

  <div class="group">
  {#each FONT_ROLES as role, at (role)}
    {@const font = fontOf(panel.fonts, at)}
    <button class="chrome-row" class:on={targeting === at} onclick={() => (targeting = targeting === at ? null : at)}>
      <span class="role">{role}</span>
      <span class:dim={!font} style:font-family={fontStack(font)}>{font ? fontLabel(font) : 'none'}</span>
    </button>
  {/each}

  {#if targeting !== null}
    {@const role = targeting}
    {@const chosen = fontOf(panel.fonts, role)}
    <div class="chrome-list">
      {#each [DEFAULT_FONT, ...(panel.fonts.fonts ?? [])] as font (font)}
        <div class="candidate">
          <button class="chrome-row grow" class:on={chosen === font} onclick={() => { writeFonts(withFont(panel.fonts, role, font)); targeting = null; }}>
            <span style:font-family={fontStack(font)}>{fontLabel(font)}</span>
          </button>
          {#if font !== DEFAULT_FONT}
            <button class="chrome-row dim" title="Drop from this board (the file stays)" onclick={() => writeFonts(withoutFont(panel.fonts, font))}>−</button>
          {/if}
        </div>
      {/each}
      {#if role !== 0}
        <button class="chrome-row dim" class:on={chosen === null} onclick={() => { writeFonts(withFont(panel.fonts, role, '')); targeting = null; }}>none</button>
      {/if}
    </div>
  {/if}
  </div>
</aside>

{#if naming !== null}
  <NamePrompt
    x={window.innerWidth / 2 - 130}
    y={window.innerHeight * 0.3}
    hint="Name the theme"
    value={naming}
    onname={saveAs}
    onclose={() => (naming = null)}
  />
{/if}

<style>
  .theme {
    top: 64px;
    right: var(--space-3);
    width: 18em;
    max-height: calc(100% - 140px);
    overflow-y: auto;
  }
  .palette {
    display: grid;
    grid-template-columns: repeat(auto-fill, 1.5em);
    gap: var(--space-2);
  }
  .add {
    display: grid;
    place-items: center;
    border: 1px dashed var(--edge);
    background: none;
    color: var(--muted);
  }
  .add:hover {
    color: var(--fg);
  }
  .add-style {
    justify-content: center;
    color: var(--muted);
  }
  .candidate,
  .buttons {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--space-2);
  }
  .grow {
    flex: 1;
    justify-content: center;
  }
  /* The checks show through a translucent colour. */
  .swatch {
    flex-shrink: 0;
    width: 1.5em;
    height: 1.5em;
    padding: 0;
    border: none;
    border-radius: var(--radius-s);
    background:
      linear-gradient(var(--swatch), var(--swatch)),
      repeating-conic-gradient(#999 0 25%, #ddd 0 50%) 0 0 / 8px 8px;
  }
  .swatch {
    cursor: pointer;
    box-shadow: inset 0 0 0 0 var(--accent);
    transition:
      transform var(--fast) var(--ease),
      box-shadow var(--fast) var(--ease);
  }
  .swatch:hover {
    transform: scale(1.12);
  }
  .swatch:active {
    transform: scale(0.94);
  }
  /* Inside the swatch: the scrolling list would clip anything drawn outside it. */
  .swatch.on {
    box-shadow:
      inset 0 0 0 2px var(--accent),
      inset 0 0 0 3px var(--surface);
  }
  .color-popup {
    position: fixed;
    z-index: 30;
    width: 15em;
    padding: var(--space-1);
    transform-origin: top right;
  }
  .style-popup {
    position: fixed;
    z-index: 30;
    gap: var(--space-2);
    width: 15em;
    padding: var(--space-2);
    transform-origin: top right;
  }
  .slots {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .remove {
    color: var(--muted);
  }
  .popup-label {
    padding: var(--space-1) var(--space-2) 0;
    color: var(--muted);
    font-size: var(--text-s);
  }
  .role {
    flex-grow: 1;
    color: var(--muted);
  }
  .unsaved {
    color: var(--warn);
  }
</style>
