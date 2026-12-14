<script lang="ts">
  import { paint, tinted, PRIMARY, SECONDARY, TEXT } from '../canvas/paint.ts';
  import { opacityOf, outlineColor, textColor } from '../canvas/style.ts';

  let { look, slotCount }: { look: Record<string, unknown>; slotCount: number } = $props();
</script>

<span
  class="style-swatch"
  style:--fill={tinted(paint(look.color, SECONDARY, slotCount, look.colorHex, opacityOf(look, 'color')), look.colorTint, slotCount)}
  style:border-color={paint(outlineColor(look), PRIMARY, slotCount, look.outlineColorHex, opacityOf(look, 'outlineColor'))}
  style:color={paint(textColor(look), TEXT, slotCount, look.textColorHex, opacityOf(look, 'textColor'))}
>A</span>

<style>
  /* The checks show through a transparent fill. */
  .style-swatch {
    display: inline-grid;
    flex-shrink: 0;
    place-items: center;
    box-sizing: border-box;
    width: 1.6em;
    height: 1.6em;
    border: 2px solid;
    border-radius: var(--radius-s);
    background:
      linear-gradient(var(--fill), var(--fill)),
      repeating-conic-gradient(var(--field) 0 25%, var(--surface) 0 50%) 0 0 / 6px 6px;
    font-family: var(--font-ui);
    font-size: var(--text-s);
    font-weight: 700;
  }
</style>
