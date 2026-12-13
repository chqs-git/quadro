<script lang="ts">
  import { freshThemeName, saveTheme, setFonts, setTheme, themePanel, type Fonts, type Theme } from '../core.ts';
  import {
    DEFAULT_FONT,
    MAX_COLORS,
    MIN_COLORS,
    clampHex,
    dirty,
    fontLabel,
    fontOf,
    isHex,
    named,
    pickTheme,
    resized,
    roleName,
    themeRows,
    withColor,
    withFont,
    withoutFont,
  } from '../canvas/palette.ts';
  import { fly, scale } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import { FONT_ROLES } from '../canvas/style.ts';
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

  function pick(slot: number, event: MouseEvent & { currentTarget: HTMLElement }): void {
    session.settle();
    if (picking?.slot === slot) return void (picking = null);

    const swatch = event.currentTarget.getBoundingClientRect();
    const panelLeft = event.currentTarget.closest('.theme')?.getBoundingClientRect().left ?? swatch.left;
    picking = { slot, top: Math.max(POPUP_GAP, Math.min(swatch.top, innerHeight - POPUP_HEIGHT - POPUP_GAP)), right: innerWidth - panelLeft + POPUP_GAP };
  }

  function closeOnPressAway(event: PointerEvent): void {
    if (picking && !(event.target instanceof Element && event.target.closest('.color-popup, .swatch'))) {
      picking = null;
      session.settle();
    }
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

  function typedHex(slot: number, event: Event & { currentTarget: HTMLInputElement }): void {
    const code = clampHex(event.currentTarget.value);
    if (code !== event.currentTarget.value) event.currentTarget.value = code;

    if (isHex(code)) write(withColor(live, slot, code.toLowerCase()), `color:${slot}`);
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
    <span class="popup-role">{roleName(slot)}</span>
    {#key slot}
      <ColorPicker value={live.colors[slot]} onpick={(hex) => write(withColor(live, slot, hex), `color:${slot}`)} />
    {/key}
  </div>
{/if}

<aside class="chrome-panel theme" aria-label="Theme" transition:fly={{ x: 8, duration: 150 }}>
  <div class="group">
    <div class="chrome-list">
      {#each themeRows(panel) as row (row.name)}
        <button class="chrome-row" class:on={row.name === live.name} onclick={() => write(pickTheme(panel, row.name) ?? row)}>{row.name}</button>
      {/each}
    </div>
  </div>

  <div class="group">
  <div class="chrome-list colors">
    {#each live.colors as color, slot (slot)}
      <div class="color">
        <button class="swatch" class:on={picking?.slot === slot} style:--swatch={color} title="Pick {roleName(slot)}" aria-label="Pick {roleName(slot)}" onclick={(event) => pick(slot, event)}></button>
        <span class="role">{roleName(slot)}</span>
        <input class="chrome-field hex mono" value={color} oninput={(event) => typedHex(slot, event)} onblur={() => session.settle()} />
      </div>
    {/each}
  </div>
  <div class="buttons">
    <button class="chrome-row square" title="Add a color" class:dim={live.colors.length >= MAX_COLORS} onclick={() => { const grown = resized(live, 1); if (grown) write(grown); }}><Icon name="plus" /></button>
    <button class="chrome-row square" title="Remove a color" class:dim={live.colors.length <= MIN_COLORS} onclick={() => { const shrunk = resized(live, -1); if (shrunk) write(shrunk); }}><Icon name="minus" /></button>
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
  .colors {
    max-height: 190px;
    padding-inline: 3px;
  }
  .color,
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
  .popup-role {
    padding: var(--space-1) var(--space-2) 0;
    color: var(--muted);
    font-size: var(--text-s);
  }
  .role {
    flex-grow: 1;
    color: var(--muted);
  }
  .hex {
    width: 6.5em;
  }
  .unsaved {
    color: var(--warn);
  }
</style>
