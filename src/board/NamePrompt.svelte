<script lang="ts">
  import { scale } from 'svelte/transition';

  interface Props {
    x: number;
    y: number;
    hint: string;
    value?: string;
    // `false` keeps the prompt up: the name was refused.
    onname: (name: string) => boolean | void | Promise<boolean | void>;
    onclose: () => void;
  }

  let { x, y, hint, value = '', onname, onclose }: Props = $props();

  async function finish(event: KeyboardEvent & { currentTarget: HTMLInputElement }): Promise<void> {
    if (event.key === 'Escape') return onclose();
    if (event.key !== 'Enter') return;

    const name = event.currentTarget.value.trim();
    if (name.length > 0 && (await onname(name)) !== false) onclose();
  }

  const focus = (element: HTMLInputElement): void => {
    element.focus();
    element.select();
  };
</script>

<div class="chrome-menu prompt" style:left="{x}px" style:top="{y}px" transition:scale={{ start: 0.96, duration: 120 }}>
  <span>{hint}</span>
  <input class="chrome-field" {value} onkeydown={finish} onblur={onclose} {@attach focus} />
</div>

<style>
  .prompt {
    gap: var(--space-2);
    width: 260px;
    padding: var(--space-3);
    font-size: var(--text-s);
  }
  span {
    color: var(--muted);
  }
</style>
