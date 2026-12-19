<script lang="ts">
  import { fly, scale } from 'svelte/transition';
  import { withStyle } from '../canvas/style.ts';
  import { alignNodes, distributeNodes, updateNodes, type Axis } from '../canvas/edits.ts';
  import Icon, { type IconName } from './Icon.svelte';
  import StyleSwatch from './StyleSwatch.svelte';
  import type { BoardSession } from './session.svelte.ts';
  import type { BoardTheme } from './theme.ts';

  interface Props {
    session: BoardSession;
    theme: BoardTheme;
    ids: ReadonlySet<string>;
  }

  let { session, theme, ids }: Props = $props();

  const MOVES: { axis: Axis; align: IconName; spread: IconName; along: string }[] = [
    { axis: 'x', align: 'align_column', spread: 'spread_row', along: 'horizontally' },
    { axis: 'y', align: 'align_row', spread: 'spread_column', along: 'vertically' },
  ];

  let picking = $state(false);
  const slotCount = $derived(theme.colors.length);
  const picked = $derived(session.canvas.nodes.filter((node) => ids.has(node.id)));
  const names = $derived(new Set(picked.map((node) => node.style)));
  const shared = $derived(names.size === 1 ? theme.styles.find((style) => names.has(style.name)) : undefined);

  function pickStyle(name: string): void {
    picking = false;
    session.apply((canvas) => updateNodes(canvas, ids, (node) => withStyle(node, name)));
  }

  const closeOnPressAway = (event: PointerEvent): void => {
    if (picking && !(event.target instanceof Element && event.target.closest('.anchor'))) picking = false;
  };
</script>

<svelte:window onpointerdowncapture={closeOnPressAway} onkeydown={(event) => event.key === 'Escape' && (picking = false)} />

<aside class="chrome-panel selection" aria-label="Arrange selection" transition:fly={{ x: -8, duration: 150 }}>
  <div class="group">
    <span class="label">style</span>
    <div class="anchor">
      <button class="chrome-row chip" class:on={picking} onclick={() => (picking = !picking)}>
        {#if shared}<StyleSwatch look={shared} {slotCount} />{/if}
        <span class:dim={!shared}>{shared?.name ?? (names.size > 1 ? 'mixed' : ([...names][0] ?? 'default'))}</span>
      </button>
      {#if picking}
        <div class="chrome-menu dropdown" role="listbox" transition:scale={{ start: 0.96, duration: 120 }}>
          {#each theme.styles as style (style.name)}
            <button class="chrome-row" class:on={style === shared} onclick={() => pickStyle(style.name)}>
              <StyleSwatch look={style} {slotCount} />
              {style.name}
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <span class="label">align</span>
    <div class="segments">
      {#each MOVES as { axis, align, along } (axis)}
        <button class="chrome-row" title="align centres {along}" aria-label="align centres {along}" onclick={() => session.apply((canvas) => alignNodes(canvas, ids, axis))}>
          <Icon name={align} />
        </button>
      {/each}
    </div>

    <span class="label">spread</span>
    <div class="segments">
      {#each MOVES as { axis, spread, along } (axis)}
        <button
          class="chrome-row"
          title="spread evenly {along}"
          aria-label="spread evenly {along}"
          disabled={picked.length < 3}
          onclick={() => session.apply((canvas) => distributeNodes(canvas, ids, axis))}
        >
          <Icon name={spread} />
        </button>
      {/each}
    </div>
  </div>
</aside>

<style>
  .selection {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--space-4) var(--space-3);
    top: 64px;
    left: var(--space-3);
    width: 21em;
  }
  .group {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .label {
    color: var(--muted);
  }
  .anchor {
    position: relative;
    min-width: 0;
  }
  .chip {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    overflow: hidden;
    background: var(--field);
    white-space: nowrap;
  }
  .dim {
    color: var(--muted);
  }
  .dropdown {
    position: absolute;
    top: calc(100% + var(--space-1));
    right: 0;
    left: 0;
    max-height: 14em;
    overflow-y: auto;
    transform-origin: top;
  }
  .segments {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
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
    color: var(--muted);
  }
  .segments .chrome-row:disabled {
    opacity: 0.4;
  }
</style>
