<script lang="ts">
  import { untrack } from 'svelte';
  import { fly } from 'svelte/transition';
  import { SvelteFlowProvider } from '@xyflow/svelte';
  import { resolveTheme } from '../core.ts';
  import type { Home } from '../storage/home.ts';
  import { boardPath } from '../storage/boards.ts';
  import { exportBoard, importFiles } from '../storage/transfer.ts';
  import { openSession, type BoardSession } from './session.svelte.ts';
  import { loadBoardTheme, fontOfRole, fontStack, slotVariables, type BoardTheme } from './theme.ts';
  import { boardVars, dataFiles, loadDataVars } from './vars.ts';
  import BoardCanvas from './BoardCanvas.svelte';
  import ConflictNotice from './ConflictNotice.svelte';
  import SaveTab from './SaveTab.svelte';

  interface Props {
    home: Home;
    boardId: string;
    readOnly?: boolean;
    onclose: () => void;
    trail?: string[];
    onopenboard: (id: string, from: string[]) => void;
    oncopy?: () => void;
    fresh?: boolean;
    onnamed?: () => void;
    onhome?: (home: Home) => void;
  }

  let { home, boardId, readOnly = false, trail = [], onclose, onopenboard, oncopy, fresh = false, onnamed, onhome }: Props = $props();

  const CODE_FONT_ROLE = 1;

  let session = $state<BoardSession | null>(null);
  let theme = $state<BoardTheme | null>(null);
  let dataVars = $state<Record<string, unknown>>({});
  let parents = $state<string[]>([]);
  // Walked here through links, the crumbs are the walk; opened directly, the board's parents.
  const path = $derived(trail.length > 1 && trail.at(-1) === boardId ? trail : parents);
  let notice = $state('');

  // A notice given a lifetime leaves on its own, unless something newer has replaced it.
  function notify(message: string, forMs?: number): void {
    notice = message;
    if (forMs) setTimeout(() => notice === message && (notice = ''), forMs);
  }
  let error = $state('');

  $effect(() => {
    let opened: BoardSession | null = null;
    let cancelled = false;

    openSession(home.root, boardId, readOnly)
      .then((next) => {
        opened = next;
        if (cancelled) return next.dispose();

        session = next;
      })
      .catch((reason: Error) => (error = reason.message));

    boardPath(home.root, boardId).then((found) => !cancelled && (parents = found));

    return () => {
      cancelled = true;
      opened?.dispose();
      session = null;
    };
  });

  const resolvedTheme = $derived(session ? JSON.stringify(resolveTheme(session.canvas)) : null);

  $effect(() => {
    if (!resolvedTheme) return;

    loadBoardTheme(home.root, JSON.parse(resolvedTheme)).then((loaded) => (theme = loaded));
  });

  // Read again whenever the `data` block says something new, not on every edit.
  const declaredData = $derived(session ? JSON.stringify(dataFiles(session.canvas)) : null);

  $effect(() => {
    const open = session;
    if (declaredData === null || !open) return;

    const canvas = untrack(() => open.canvas);
    let current = true;
    loadDataVars(home.root, canvas).then((loaded) => {
      if (!current) return;

      dataVars = loaded.vars;
      if (loaded.errors.length > 0) notice = loaded.errors.join(' · ');
    });

    return () => {
      current = false;
    };
  });

  const vars = $derived(session ? boardVars(session.canvas, dataVars) : {});

  async function importChosen(files: File[]): Promise<void> {
    const report = await importFiles(home.root, files);

    notice = [
      report.boards.length ? `imported ${report.boards.join(', ')}` : '',
      report.files.length ? `added ${report.files.join(', ')}` : '',
      ...report.errors,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  const download = (): void => void exportBoard(home.root, boardId).catch((reason: Error) => (notice = reason.message));
</script>

{#if error}
  <main class="message">
    <p>{error}</p>
    <button onclick={onclose}>Back to boards</button>
  </main>
{:else if session && theme}
  <div
    class="board"
    style={slotVariables(theme.colors)}
    style:--code-font={fontStack(fontOfRole(theme, CODE_FONT_ROLE))}
  >
    <SvelteFlowProvider>
      <BoardCanvas
        root={home.root}
        {session}
        {theme}
        {vars}
        data={dataVars}
        {path}
        agents={home.kind === 'folder' && !readOnly}
        onboards={onclose}
        onopenboard={(id, from = path) => onopenboard(id, from)}
        ondownload={download}
        onimport={importChosen}
        {oncopy}
        naming={fresh}
        {onnamed}
        {notify}
      />
    </SvelteFlowProvider>
    {#if home.kind === 'browser' && !readOnly && onhome}
      <SaveTab {home} {session} {onhome} />
    {/if}
    <ConflictNotice {session} />
    {#if notice}
      <button class="notice" title="Dismiss" transition:fly={{ y: 8, duration: 200 }} onclick={() => (notice = '')}>{notice}</button>
    {/if}
  </div>
{:else}
  <main class="message"><span class="spinner"></span> Opening {boardId}</main>
{/if}

<style>
  .board {
    position: fixed;
    inset: 0;
    background: var(--slot-0);
  }
  .message {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-6);
    color: var(--muted);
  }
  .notice {
    position: absolute;
    right: 0;
    bottom: 72px;
    left: 0;
    z-index: 20;
    width: fit-content;
    max-width: calc(100% - var(--space-6));
    margin: 0 auto;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--edge);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--warn);
    font-size: var(--text-s);
    box-shadow: var(--shadow);
  }
</style>
