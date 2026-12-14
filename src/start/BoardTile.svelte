<script lang="ts">
  import type { Canvas } from '../canvas/types.ts';
  import { paint, tinted, PRIMARY, SECONDARY } from '../canvas/paint.ts';
  import { opacityOf, outlineColor, styled } from '../canvas/style.ts';
  import { resolveTheme } from '../core.ts';
  import { slotVariables } from '../board/theme.ts';
  import { mapFit } from './spaces.ts';

  interface Props {
    label: string;
    canvas?: Canvas;
    renaming?: boolean;
    // The group it belongs to, shown on the tile.
    tag?: string;
    onopen: () => void;
    onmenu?: (event: MouseEvent) => void;
    onrename?: (name: string | null) => void;
  }

  let { label, canvas, renaming = false, tag, onopen, onmenu, onrename }: Props = $props();

  const TILE = 200;

  const theme = $derived(canvas ? resolveTheme(canvas) : null);
  const colors = $derived(theme?.colors ?? []);
  const place = $derived(canvas ? mapFit(canvas.nodes, TILE) : null);

  function finish(event: KeyboardEvent & { currentTarget: HTMLInputElement }): void {
    if (event.key === 'Escape') onrename?.(null);
    if (event.key === 'Enter') onrename?.(event.currentTarget.value.trim());
  }

  const focus = (element: HTMLInputElement): void => {
    element.focus();
    element.select();
  };
</script>

<div class="tile" class:new={!onmenu}>
  <button class="open" onclick={() => !renaming && onopen()} oncontextmenu={(event) => onmenu?.(event)}>
    {#if canvas && place}
      <span class="map" style={slotVariables(colors)}>
        {#each canvas.nodes as node (node.id)}
          {@const at = place(node)}
          {@const look = styled(node, theme?.styles ?? [])}
          <span
            class="box"
            style:left="{at.x}px"
            style:top="{at.y}px"
            style:width="{Math.max(1, at.width)}px"
            style:height="{Math.max(1, at.height)}px"
            style:background={tinted(paint(look.color, SECONDARY, colors.length, look.colorHex, opacityOf(look, 'color')), look.colorTint, colors.length)}
            style:border-color={paint(outlineColor(look), PRIMARY, colors.length, look.outlineColorHex, opacityOf(look, 'outlineColor'))}
          ></span>
        {/each}
      </span>
    {/if}
    {#if tag}<span class="tag">{tag}</span>{/if}
    {#if !renaming}<span class="name">{label}</span>{/if}
  </button>
  {#if renaming}
    <input class="chrome-field name field" value={label} onkeydown={finish} onblur={() => onrename?.(null)} {@attach focus} />
  {/if}
</div>

<style>
  .tile {
    position: relative;
    width: 200px;
    height: 200px;
  }
  .open {
    position: relative;
    display: flex;
    align-items: flex-end;
    width: 100%;
    height: 100%;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: var(--radius);
    background: var(--surface);
    text-align: left;
    transition:
      border-color var(--fast) var(--ease),
      transform var(--slow) var(--ease);
  }
  .open:hover {
    border-color: var(--accent);
    transform: translateY(-2px);
  }
  .map {
    position: absolute;
    inset: 0;
    background: var(--slot-0, var(--bg));
  }
  .box {
    position: absolute;
    box-sizing: border-box;
    border: 1px solid;
    border-radius: 2px;
  }
  .name {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    padding: var(--space-2) var(--space-3);
    background: color-mix(in srgb, var(--bg) 85%, transparent);
    color: var(--fg);
    font-size: var(--text);
  }
  .tag {
    position: absolute;
    top: var(--space-2);
    left: var(--space-2);
    padding: 2px var(--space-2);
    border-radius: var(--radius-s);
    background: color-mix(in srgb, var(--bg) 85%, transparent);
    color: var(--muted);
    font-size: var(--text-s);
  }
  .new .open {
    align-items: center;
    justify-content: center;
    border-style: dashed;
  }
  .new .name {
    width: auto;
    background: none;
    color: var(--muted);
  }
  .new .open:hover .name {
    color: var(--fg);
  }
  .field {
    position: absolute;
    bottom: var(--space-1);
    left: var(--space-1);
    width: calc(100% - var(--space-2));
    font-size: var(--text);
  }
</style>
