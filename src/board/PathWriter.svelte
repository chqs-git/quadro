<script lang="ts">
  import { untrack } from 'svelte';
  import { fade, scale } from 'svelte/transition';
  import { customPath, fitTransform, ignoredMarkup, pathProblem } from '../canvas/shapes.ts';
  import type { PathEditor } from '../script/editor.ts';
  import Icon from './Icon.svelte';
  import { closeOnBackdrop } from './backdrop.ts';

  interface Props {
    start: string;
    onpath: (path: string) => void;
    // Gets the path written here, or null when nothing new was.
    onclose: (written: string | null) => void;
  }

  let { start, onpath, onclose }: Props = $props();

  // The window edits from where the node was when it opened.
  const first = untrack(() => start);
  let text = $state(first);
  let shown = $state(first);
  let written = $state(false);
  const problem = $derived(pathProblem(text));
  const note = $derived(problem ? problem.message : (ignoredMarkup(text) ?? 'valid path'));

  function typed(doc: string): void {
    text = doc;
    const path = customPath(doc);
    if (path === null || path === shown) return;

    shown = path;
    written = path !== first;
    onpath(path);
  }

  // CodeMirror loads with the first path written, as the script editor does.
  const mountEditor = (host: HTMLElement): (() => void) => {
    let alive = true;
    let editor: PathEditor | null = null;

    import('../script/editor.ts').then(({ createPathEditor }) => {
      if (!alive) return;

      editor = createPathEditor(host, first, typed);
      editor.focus();
    });

    return () => {
      alive = false;
      editor?.destroy();
    };
  };

</script>

<dialog
  class="chrome-panel writer"
  aria-label="Write a shape"
  in:scale={{ start: 0.96, duration: 150 }}
  {@attach (dialog) => dialog.showModal()}
  onclose={() => onclose(written ? shown : null)}
  {@attach closeOnBackdrop}
>
  <header>
    <span>Path data, or paste an svg</span>
    <button class="chrome-icon-button" title="Close" onclick={(event) => event.currentTarget.closest('dialog')?.close()}><Icon name="close" /></button>
  </header>
  <div class="body">
    <div class="code">
      <div class="editor" {@attach mountEditor}></div>
      {#key note}
        <p class="status" class:bad={problem} in:fade={{ duration: 120 }}>{note}</p>
      {/key}
    </div>
    <svg class="preview" viewBox="-0.05 -0.05 1.1 1.1" preserveAspectRatio="none" aria-label="preview">
      <path d={shown} transform={fitTransform(shown, 1, 1)} vector-effect="non-scaling-stroke" />
    </svg>
  </div>
</dialog>

<style>
  .writer {
    position: fixed;
    inset: 0;
    width: min(52em, calc(100% - var(--space-6)));
    height: min(28em, calc(100% - var(--space-6)));
    margin: auto;
    font-size: var(--text);
  }
  .writer::backdrop {
    background: color-mix(in srgb, var(--bg) 60%, transparent);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--muted);
  }
  .body {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-4);
    min-height: 0;
  }
  .code {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-height: 0;
  }
  .editor {
    flex: 1;
    min-height: 0;
  }
  .status {
    margin: 0;
    color: var(--muted);
    font-size: var(--text-s);
  }
  .status.bad {
    color: var(--warn);
  }
  .preview {
    width: 100%;
    height: 100%;
    padding: var(--space-4);
    box-sizing: border-box;
    border-radius: var(--radius-s);
    background: var(--field);
    fill: var(--surface);
    stroke: var(--fg);
    stroke-width: 2;
    stroke-linejoin: round;
  }
</style>
