<script lang="ts">
  import { PRIMARY, SECONDARY, TEXT } from '../canvas/paint.ts';
  import { FULL_OPACITY, TINT, lookSlot, tintOf } from '../canvas/style.ts';

  interface Props {
    look: Record<string, unknown>;
    colors: readonly string[];
    // `tint` comes with a fill only: full for the plain row, TINT for the tinted one.
    onslot: (key: string, slot: number | null, tint?: number) => void;
  }

  let { look, colors, onslot }: Props = $props();
  const tinted = $derived(tintOf(look) < FULL_OPACITY);

  const PAINTS = [
    { key: 'color', label: 'fill', fallback: SECONDARY, clear: true },
    { key: 'outlineColor', label: 'outline', fallback: PRIMARY, clear: true },
    { key: 'textColor', label: 'text', fallback: TEXT, clear: false },
  ];
</script>

{#each PAINTS as { key, label, fallback, clear } (key)}
  {@const picked = lookSlot(look, key, fallback)}
  <span class="popup-label">{label}</span>
  <div class="slots">
    {#each colors as color, slot (slot)}
      <button
        class="swatch"
        class:on={picked === slot && (key !== 'color' || !tinted)}
        style:--swatch={color}
        title={color}
        aria-label={color}
        onclick={() => onslot(key, slot, key === 'color' ? FULL_OPACITY : undefined)}
      ></button>
    {/each}
    {#if key === 'color'}
      <span class="break"></span>
      {#each colors as color, slot (slot)}
        <button
          class="swatch"
          class:on={picked === slot && tinted}
          style:--swatch="color-mix(in srgb, {color} {TINT}%, {colors[0]})"
          title="{color} tint"
          aria-label="{color} tint"
          onclick={() => onslot(key, slot, TINT)}
        ></button>
      {/each}
    {/if}
    {#if clear}
      <button class="swatch" class:on={picked === null} style:--swatch="transparent" title="none" aria-label="none" onclick={() => onslot(key, null)}></button>
    {/if}
  </div>
{/each}

<style>
  .slots {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .break {
    flex-basis: 100%;
  }
  .popup-label {
    padding: var(--space-1) var(--space-2) 0;
    color: var(--muted);
    font-size: var(--text-s);
  }
</style>
