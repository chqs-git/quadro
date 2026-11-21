<script lang="ts">
  import { fly } from 'svelte/transition';
  import scriptsDoc from '../../public/docs/scripts.md?raw';
  import nodesDoc from '../../public/docs/nodes.md?raw';
  import animationDoc from '../../public/docs/animation.md?raw';
  import panelsDoc from '../../public/docs/panels.md?raw';
  import { freshScriptName, scriptsOf, withScript, type ScriptEngine } from '../script/engine.ts';
  import type { NodeChoice, ScriptEditor } from '../script/editor.ts';
  import Icon from './Icon.svelte';
  import { renderPlainMarkdown } from './markdown.ts';
  import type { BoardSession } from './session.svelte.ts';

  interface Props {
    session: BoardSession;
    engine: ScriptEngine | null;
    errors: Record<string, string>;
    onclose: () => void;
  }

  let { session, engine, errors, onclose }: Props = $props();

  const DOCS = [
    { title: 'Scripts', html: renderPlainMarkdown(scriptsDoc) },
    { title: 'Nodes & edges', html: renderPlainMarkdown(nodesDoc) },
    { title: 'Animation', html: renderPlainMarkdown(animationDoc) },
    { title: 'Panels', html: renderPlainMarkdown(panelsDoc) },
  ];

  const scripts = $derived(scriptsOf(session.canvas));
  const names = $derived(Object.keys(scripts).sort());
  let opened: string | null = $state(null);
  // A script undone out of existence drops back to the library.
  const editing = $derived(opened !== null && opened in scripts ? opened : null);
  let docsOpen = $state(false);
  let docsPage = $state(0);

  const nodeIds = $derived(new Set(session.canvas.nodes.map((node) => node.id)));
  const error = $derived(editing ? (errors[editing] ?? null) : null);
  // `errors` is replaced after every run, so depending on it sees a reload too.
  const dangling = $derived.by(() => {
    void errors;

    return editing && engine ? engine.dangling(editing, nodeIds) : [];
  });
  const status = $derived(error ?? (dangling.length > 0 ? `no such node: ${dangling.join(', ')}` : ''));

  const firstLine = (text: string): string => text.split('\n').find((line) => line.trim())?.replace(/^#+\s*/, '').trim() ?? '';
  const choices = $derived<NodeChoice[]>(
    session.canvas.nodes.map((node) => ({ id: node.id, label: firstLine(node.text ?? node.label ?? node.file ?? node.url ?? node.type) })),
  );

  let editor: ScriptEditor | null = $state.raw(null);

  // CodeMirror loads with the first script opened, so a board that never scripts never pays for it.
  const mountEditor =
    (name: string) =>
    (host: HTMLElement): (() => void) => {
      let alive = true;
      let made: ScriptEditor | null = null;

      import('../script/editor.ts').then(({ createScriptEditor }) => {
        if (!alive) return;

        made = createScriptEditor(host, { doc: scripts[name] ?? '', onchange: (doc) => write(name, doc), nodes: () => choices });
        editor = made;
        made.focus();
      });

      return () => {
        alive = false;
        made?.destroy();
        editor = null;
      };
    };

  // Undo on the board, or another tab, changes the script under the editor.
  $effect(() => editor?.setDoc(editing ? (scripts[editing] ?? '') : ''));
  $effect(() => editor?.setProblems(error, dangling));

  // An agent editing the board file reads this line, and it points at the API this app speaks.
  const HEADER = `// Quadro script API: ${location.origin}/llms.txt\n\n`;

  function create(): void {
    const name = freshScriptName(session.canvas);
    session.apply((canvas) => withScript(canvas, name, HEADER));
    opened = name;
  }

  const write = (name: string, source: string): void => session.apply((canvas) => withScript(canvas, name, source), `script:${name}`);

  const closeOnBackdrop = (event: MouseEvent & { currentTarget: HTMLDialogElement }): void => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  };
</script>

<aside class="chrome-panel scripts" class:editing aria-label="Scripts" transition:fly={{ x: 8, duration: 150 }}>
  <header>
    {#if editing}
      <button class="chrome-icon-button" title="All scripts" onclick={() => (opened = null)}><Icon name="back" /></button>
      <span class="name" class:broken={editing in errors}>{editing}</span>
      <button class="chrome-icon-button" class:on={docsOpen} title="Documentation" onclick={() => (docsOpen = true)}><Icon name="docs" /></button>
    {:else}
      <span class="name"></span>
    {/if}
    <button class="chrome-icon-button" title="Close" onclick={onclose}><Icon name="close" /></button>
  </header>
  {#if editing}
    {@const name = editing}
    <div class="editor" {@attach mountEditor(name)} onfocusout={() => session.settle()}>
      {#if !editor}<span class="spinner"></span>{/if}
    </div>
    {#if status}
      <p class="status" class:error={name in errors}>{status}</p>
    {/if}
  {:else}
    <div class="group library" class:striped={names.length >= 3}>
      {#each names as name (name)}
        <button class="chrome-row" class:broken={name in errors} title={errors[name]} onclick={() => (opened = name)}>
          <Icon name="file" /><span>{name}<span class="extension">.js</span></span>
        </button>
      {:else}
        <p class="empty">Create your first script to make this board react to clicks and keep itself up to date.</p>
      {/each}
    </div>
    <button class="chrome-row dim" onclick={create}><Icon name="plus" />New script</button>
  {/if}
</aside>

{#if docsOpen}
  <dialog class="chrome-panel docs" {@attach (dialog) => dialog.showModal()} onclose={() => (docsOpen = false)} onclick={closeOnBackdrop}>
    <header class="pages">
      <nav>
        {#each DOCS as { title }, page (title)}
          <button class="chrome-row" class:on={docsPage === page} onclick={() => (docsPage = page)}>{title}</button>
        {/each}
      </nav>
      <button class="chrome-icon-button" title="Close" onclick={() => (docsOpen = false)}><Icon name="close" /></button>
    </header>
    <div class="markdown">{@html DOCS[docsPage].html}</div>
  </dialog>
{/if}

<style>
  .scripts {
    top: 64px;
    right: var(--space-3);
    bottom: 72px;
    width: 44em;
    max-width: calc(100% - var(--space-6));
  }
  .scripts.editing {
    user-select: text;
  }
  .library {
    gap: 0;
    min-height: 0;
    overflow-y: auto;
  }
  .striped .chrome-row:nth-child(even):not(:hover) {
    background: var(--stripe);
  }
  .extension {
    color: var(--muted);
  }
  .broken .extension {
    color: inherit;
  }
  header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .name {
    flex: 1;
    overflow: hidden;
    font-size: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .broken {
    color: var(--warn);
  }
  .empty {
    margin: 0;
    padding: var(--space-1) var(--space-2);
    color: var(--muted);
  }
  .editor {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
  .editor > :global(.cm-editor) {
    flex: 1;
    min-height: 0;
  }
  .status {
    margin: 0;
    color: var(--muted);
    white-space: pre-wrap;
  }
  .status.error {
    color: var(--warn);
  }
  .docs {
    position: fixed;
    inset: 0;
    width: min(56em, calc(100% - var(--space-6)));
    display: block;
    max-height: calc(100% - 4 * var(--space-6));
    margin: auto;
    overflow-y: auto;
    font-size: var(--text);
    user-select: text;
  }
  .docs::backdrop {
    background: color-mix(in srgb, var(--bg) 60%, transparent);
  }
  .pages {
    position: sticky;
    top: 0;
    justify-content: space-between;
    margin-bottom: var(--space-3);
    background: inherit;
  }
  .pages nav {
    display: flex;
    gap: var(--space-1);
  }
  .markdown :global(:first-child) {
    margin-top: 0;
  }
  .markdown :global(h3) {
    margin: var(--space-4) 0 var(--space-2);
    font-size: var(--text);
  }
  .markdown :global(p) {
    line-height: 1.5;
  }
  .markdown :global(code),
  .markdown :global(pre) {
    font-family: var(--font-mono);
    font-size: var(--text-s);
  }
  .markdown :global(pre) {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-s);
    background: var(--field);
    white-space: pre-wrap;
  }
  .markdown :global(table) {
    border-collapse: collapse;
  }
  .markdown :global(thead) {
    display: none;
  }
  .markdown :global(td) {
    padding: var(--space-1) var(--space-3) var(--space-1) 0;
    vertical-align: top;
  }
  .markdown :global(td:first-child) {
    white-space: nowrap;
  }
  .markdown :global(td:last-child) {
    color: var(--muted);
  }
</style>
