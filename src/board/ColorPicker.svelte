<script lang="ts">
  import { untrack } from 'svelte';
  import { hexToHsva, hsvaToHex, isHex, type Hsva } from '../canvas/palette.ts';
  import Icon from './Icon.svelte';

  interface Props {
    value: string;
    onpick: (hex: string) => void;
  }

  let { value, onpick }: Props = $props();

  // Held as HSV, not hex, so the hue survives dragging through grey and black; read once, as the picker then owns it.
  let color: Hsva = $state(untrack(() => hexToHsva(isHex(value) ? value : '#000000')));
  const hex = $derived(hsvaToHex(color));
  const opaque = $derived(hsvaToHex({ ...color, alpha: 100 }));

  function set(change: Partial<Hsva>): void {
    color = { ...color, ...change };
    onpick(hex);
  }

  function dragArea(event: PointerEvent & { currentTarget: HTMLElement }): void {
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId);
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;

    const box = event.currentTarget.getBoundingClientRect();
    const clamp = (fraction: number): number => Math.min(1, Math.max(0, fraction));
    set({ saturation: clamp((event.clientX - box.left) / box.width), value: 1 - clamp((event.clientY - box.top) / box.height) });
  }

  // Chromium only; picks from anywhere on screen, board or chrome, and keeps the opacity already set.
  const Dropper = (window as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;

  async function drop(): Promise<void> {
    const picked = await new Dropper!().open().catch(() => null);
    if (picked && isHex(picked.sRGBHex)) set({ ...hexToHsva(picked.sRGBHex), alpha: color.alpha });
  }

  function typed(event: Event & { currentTarget: HTMLInputElement }): void {
    const code = event.currentTarget.value.trim();
    const full = code.startsWith('#') ? code : `#${code}`;
    if (isHex(full)) set(hexToHsva(full.toLowerCase()));
  }
</script>

<div class="picker">
  <div
    class="area"
    style:--hue="hsl({color.hue} 100% 50%)"
    onpointerdown={dragArea}
    onpointermove={dragArea}
    role="slider"
    aria-label="saturation and brightness"
    aria-valuenow={Math.round(color.saturation * 100)}
    tabindex="-1"
  >
    <span class="knob" style:left="{color.saturation * 100}%" style:top="{(1 - color.value) * 100}%"></span>
  </div>
  <input class="hue" type="range" min="0" max="359" value={color.hue} aria-label="hue" oninput={(event) => set({ hue: Number(event.currentTarget.value) })} />
  <input
    class="alpha"
    type="range"
    min="0"
    max="100"
    value={color.alpha}
    aria-label="opacity"
    style:--opaque={opaque}
    oninput={(event) => set({ alpha: Number(event.currentTarget.value) })}
  />
  <div class="row">
    <input class="chrome-field mono" value={hex} aria-label="hex" onchange={typed} />
    {#if Dropper}
      <button class="chrome-row dropper" title="Pick a colour from the screen" aria-label="Pick a colour from the screen" onclick={drop}><Icon name="eyedropper" /></button>
    {/if}
  </div>
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2);
  }
  .area {
    position: relative;
    height: 8em;
    border-radius: var(--radius-s);
    background:
      linear-gradient(to top, #000, transparent),
      linear-gradient(to right, #fff, transparent),
      var(--hue);
    cursor: crosshair;
    touch-action: none;
  }
  .knob {
    position: absolute;
    width: 10px;
    height: 10px;
    border: 2px solid #fff;
    border-radius: 50%;
    box-shadow: 0 0 0 1px #0008;
    transform: translate(-50%, -50%);
    pointer-events: none;
    transition: transform var(--fast) var(--ease);
  }
  .area:hover .knob {
    transform: translate(-50%, -50%) scale(1.2);
  }
  .area:active .knob {
    transform: translate(-50%, -50%) scale(1.45);
  }
  .hue,
  .alpha {
    width: 100%;
    height: 12px;
    margin: 0;
    border-radius: 999px;
    appearance: none;
    cursor: pointer;
  }
  .hue {
    background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
  }
  .alpha {
    background:
      linear-gradient(to right, transparent, var(--opaque)),
      repeating-conic-gradient(#999 0 25%, #ddd 0 50%) 0 0 / 8px 8px;
  }
  .hue::-webkit-slider-thumb,
  .alpha::-webkit-slider-thumb {
    width: 12px;
    height: 12px;
    border: 2px solid #fff;
    border-radius: 50%;
    background: transparent;
    box-shadow: 0 0 0 1px #0008;
    appearance: none;
    transition: transform var(--fast) var(--ease);
  }
  .hue:hover::-webkit-slider-thumb,
  .alpha:hover::-webkit-slider-thumb {
    transform: scale(1.2);
  }
  .hue:active::-webkit-slider-thumb,
  .alpha:active::-webkit-slider-thumb {
    transform: scale(1.4);
  }
  .hue::-moz-range-thumb,
  .alpha::-moz-range-thumb {
    width: 8px;
    height: 8px;
    border: 2px solid #fff;
    border-radius: 50%;
    background: transparent;
    box-shadow: 0 0 0 1px #0008;
    transition: transform var(--fast) var(--ease);
  }
  .hue:active::-moz-range-thumb,
  .alpha:active::-moz-range-thumb {
    transform: scale(1.4);
  }
  .row {
    display: flex;
    gap: var(--space-1);
  }
  .row .chrome-field {
    flex: 1;
    min-width: 0;
  }
  .dropper {
    flex-shrink: 0;
    color: var(--muted);
  }
  .chrome-field {
    outline: 1px solid transparent;
    transition: outline-color var(--fast) var(--ease);
  }
  .chrome-field:focus {
    outline-color: var(--accent);
  }
</style>
