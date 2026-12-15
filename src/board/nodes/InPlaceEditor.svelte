<script lang="ts">
  interface Props {
    value: string;
    multiline: boolean;
    oncommit: (value: string) => void;
  }

  let { value, multiline, oncommit }: Props = $props();

  function commit(event: Event & { currentTarget: HTMLTextAreaElement | HTMLInputElement }): void {
    oncommit(event.currentTarget.value);
  }

  function blurOnFinish(event: KeyboardEvent & { currentTarget: HTMLTextAreaElement | HTMLInputElement }): void {
    const finishesLine = !multiline && event.key === 'Enter';

    if (event.key === 'Escape' || finishesLine) event.currentTarget.blur();
  }

  // A frame late: an edge label mounts inside the svg and is portalled out after, and focus there is lost.
  const focus = (element: HTMLElement): void => {
    requestAnimationFrame(() => element.focus());
  };
</script>

{#if multiline}
  <textarea class="nodrag nowheel nopan" {value} onblur={commit} onkeydown={blurOnFinish} {@attach focus}></textarea>
{:else}
  <input class="nodrag nopan" {value} onblur={commit} onkeydown={blurOnFinish} {@attach focus} />
{/if}

<style>
  textarea,
  input {
    box-sizing: border-box;
    width: 100%;
    border: none;
    outline: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: inherit;
  }
  textarea {
    height: 100%;
    resize: none;
    padding: 4px 12px;
  }
</style>
