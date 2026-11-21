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
  import { fly } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import { FONT_ROLES } from '../canvas/style.ts';
  import type { BoardSession } from './session.svelte.ts';
  import { fontStack } from './theme.ts';
  import NamePrompt from './NamePrompt.svelte';

  let { session }: { session: BoardSession } = $props();

  const panel = $derived(themePanel(session.canvas));
  const live = $derived(panel.live);
  const kind = $derived(named(panel));
  const unsaved = $derived(dirty(panel));

  let targeting: number | null = $state(null);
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

<svelte:window onkeydown={saveKey} />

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
        <input
          class="swatch"
          type="color"
          value={color}
          title="Pick {roleName(slot)}"
          oninput={(event) => write(withColor(live, slot, event.currentTarget.value), `color:${slot}`)}
          onchange={() => session.settle()}
        />
        <span class="role">{roleName(slot)}</span>
        <input class="chrome-field hex mono" value={color} oninput={(event) => typedHex(slot, event)} onblur={() => session.settle()} />
      </div>
    {/each}
  </div>
  <div class="buttons">
    <button class="chrome-row square" title="Add a color" class:dim={live.colors.length >= MAX_COLORS} onclick={() => { const grown = resized(live, 1); if (grown) write(grown); }}><Icon name="plus" /></button>
    <button class="chrome-row square" title="Remove a color" class:dim={live.colors.length <= MIN_COLORS} onclick={() => { const shrunk = resized(live, -1); if (shrunk) write(shrunk); }}><Icon name="minus" /></button>
    <button class="chrome-row grow" class:dim={!unsaved} class:unsaved title="Save (⌘S)" onclick={keep}>Save</button>
    <button class="chrome-row grow" class:dim={kind !== 'custom'} onclick={() => kind === 'custom' && (naming = freshThemeName(session.canvas, live.name))}>Clone</button>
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
  .swatch {
    flex-shrink: 0;
    width: 1.5em;
    height: 1.5em;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }
  .swatch::-webkit-color-swatch-wrapper {
    padding: 0;
  }
  .swatch::-webkit-color-swatch {
    border: none;
    border-radius: var(--radius-s);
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
