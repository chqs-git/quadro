<script lang="ts">
  import { canPickFolder, openBrowserStorage, pickFolder, reconnectFolder, restoreHome, type Home } from '../storage/home.ts';
  import { downloadShare, filesIn } from '../storage/share.ts';
  import { importFiles } from '../storage/transfer.ts';
  import BoardView from '../board/BoardView.svelte';

  let { id }: { id: string } = $props();

  let shared = $state<{ home: Home; board: string } | null>(null);
  let error = $state('');

  $effect(() => {
    downloadShare(id)
      .then(({ root, board }) => (shared = { home: { kind: 'browser', root }, board }))
      .catch((reason: Error) => (error = reason.message));
  });

  // Needs no home to view; saving one is when it asks for it.
  async function homeToSaveIn(): Promise<Home> {
    const restored = await restoreHome().catch(() => ({ state: 'choose' }) as const);

    if (restored.state === 'open') return restored.home;
    if (restored.state === 'reconnect') return reconnectFolder(restored.folder);

    return canPickFolder() ? pickFolder() : openBrowserStorage();
  }

  async function saveCopy(): Promise<void> {
    if (!shared) return;

    try {
      const home = await homeToSaveIn();
      const report = await importFiles(home.root, await filesIn(shared.home.root));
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
{:else if shared}
  <BoardView home={shared.home} boardId={shared.board} readOnly onclose={leave} onopenboard={() => undefined} oncopy={saveCopy} />
{:else}
  <main class="message"><span class="spinner"></span></main>
{/if}

<style>
  .message {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-6);
    color: var(--muted);
  }
</style>
