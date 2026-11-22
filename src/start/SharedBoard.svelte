<script lang="ts">
  import { canPickFolder, openBrowserStorage, pickFolder, reconnectFolder, restoreHome, type Home } from '../storage/home.ts';
  import { downloadShare, filesIn, refreshShare, type SharedCopy } from '../storage/share.ts';
  import { importFiles } from '../storage/transfer.ts';
  import BoardView from '../board/BoardView.svelte';

  let { id }: { id: string } = $props();

  const POLL_MS = 5_000;

  let copy = $state.raw<SharedCopy | null>(null);
  let stopped = $state(false);
  let error = $state('');

  const home = $derived<Home | null>(copy && { kind: 'browser', root: copy.root });

  $effect(() => {
    downloadShare(id)
      .then((downloaded) => (copy = downloaded))
      .catch((reason: Error) => (error = reason.message));
  });

  // A hidden tab sends nothing; a failed poll (offline) waits for the next one.
  $effect(() => {
    const following = copy;
    if (!following) return;

    let busy = false;
    const poll = async (): Promise<void> => {
      if (busy || stopped || document.visibilityState !== 'visible') return;

      busy = true;
      stopped = !(await refreshShare(following).catch(() => true));
      busy = false;
    };

    const timer = setInterval(poll, POLL_MS);
    document.addEventListener('visibilitychange', poll);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  });

  // Needs no home to view; saving one is when it asks for it.
  async function homeToSaveIn(): Promise<Home> {
    const restored = await restoreHome().catch(() => ({ state: 'choose' }) as const);

    if (restored.state === 'open') return restored.home;
    if (restored.state === 'reconnect') return reconnectFolder(restored.folder);

    return canPickFolder() ? pickFolder() : openBrowserStorage();
  }

  async function saveCopy(): Promise<void> {
    if (!copy) return;

    try {
      const home = await homeToSaveIn();
      const report = await importFiles(home.root, await filesIn(copy.root));
      const board = report.boards[0];
      if (!board) throw new Error(report.errors.join(' · ') || 'nothing was imported');

      location.href = `${location.pathname}#/${encodeURIComponent(board)}`;
    } catch (reason) {
      if ((reason as Error).name !== 'AbortError') error = (reason as Error).message;
    }
  }

  const leave = (): void => void (location.href = location.pathname);
</script>

{#if error}
  <main class="message">
    <p>{error}</p>
    <button onclick={leave}>Your boards</button>
  </main>
{:else if copy && home}
  <BoardView {home} boardId={copy.board} readOnly onclose={leave} onopenboard={() => undefined} oncopy={saveCopy} />
  {#if stopped}
    <p class="stopped">The owner stopped sharing this board. This is its last version; you can still save a copy.</p>
  {/if}
{:else}
  <main class="message"><span class="spinner"></span></main>
{/if}

<style>
  .stopped {
    position: fixed;
    right: 0;
    bottom: 120px;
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
  .message {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-6);
    color: var(--muted);
  }
</style>
