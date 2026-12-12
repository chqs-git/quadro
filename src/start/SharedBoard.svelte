<script lang="ts">
  import { canPickFolder, openBrowserStorage, pickFolder, reconnectFolder, restoreHome, type Home } from '../storage/home.ts';
  import { downloadShare, filesIn, Locked, refreshShare, sharedEntry, unlockKey, type SharedCopy } from '../storage/share.ts';
  import { importFiles } from '../storage/transfer.ts';
  import BoardView from '../board/BoardView.svelte';

  let { id }: { id: string } = $props();

  const POLL_MS = 5_000;
  // Opened again from the board list, the edit link is the one this browser kept.
  const edit = $derived(new URLSearchParams(location.hash.slice(1)).get('edit') ?? sharedEntry(id)?.edit ?? null);

  let copy = $state.raw<SharedCopy | null>(null);
  let stopped = $state(false);
  let error = $state('');
  // The salt of a share that asks for a password.
  let locked = $state<string | null>(null);
  let unlocking = $state(false);
  let wrong = $state(false);

  const home = $derived<Home | null>(copy && { kind: 'browser', root: copy.root });

  const failed = (reason: Error): void => {
    if (reason instanceof Locked) locked = reason.salt;
    else error = reason.message;
  };

  $effect(() => {
    downloadShare(id, undefined, edit).then((downloaded) => (copy = downloaded), failed);
  });

  async function open(password: string, salt: string): Promise<void> {
    try {
      const key = await unlockKey(password, salt);
      console.log('[share] trying password', {
        password,
        codePoints: [...password].map((char) => char.codePointAt(0)?.toString(16)),
        salt,
        key,
      });
      copy = await downloadShare(id, key, edit);
      console.log('[share] password accepted');
      locked = null;
    } catch (reason) {
      console.log('[share] password refused', reason instanceof Locked ? { salt: reason.salt, saltChanged: reason.salt !== salt } : reason);
      if (!(reason instanceof Locked)) error = (reason as Error).message;
      // A password set again since this page asked comes with a new salt: the same password gets one more try.
      else if (reason.salt !== salt && locked === salt) {
        locked = reason.salt;
        await open(password, reason.salt);
      } else wrong = true;
    }
  }

  async function unlock(event: SubmitEvent & { currentTarget: HTMLFormElement }): Promise<void> {
    event.preventDefault();
    if (!locked) return;

    unlocking = true;
    wrong = false;
    await open(new FormData(event.currentTarget).get('password') as string, locked);
    unlocking = false;
  }

  // A hidden tab sends nothing; a failed poll (offline) waits for the next one. An editor's session follows on its own.
  $effect(() => {
    const following = copy;
    if (!following || following.edit) return;

    let busy = false;
    const poll = async (): Promise<void> => {
      if (busy || stopped || document.visibilityState !== 'visible') return;

      busy = true;
      try {
        stopped = !(await refreshShare(following));
      } catch (reason) {
        if (reason instanceof Locked) failed(reason);
      }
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
{:else if locked}
  <main class="message">
    <form class="unlock" onsubmit={unlock}>
      <input class="chrome-field chrome-secret" name="password" placeholder="Password" autocomplete="off" autocapitalize="off" spellcheck="false" required {@attach (element) => element.focus()} />
      <button class="chrome-row" disabled={unlocking}>Open</button>
      {#if unlocking}<span class="spinner"></span>{/if}
      {#if wrong}<p class="wrong">That is not the password.</p>{/if}
    </form>
  </main>
{:else if copy && home}
  <BoardView {home} boardId={copy.board} readOnly={!copy.edit} onclose={leave} onopenboard={() => undefined} oncopy={saveCopy} />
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
  .unlock {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .wrong {
    flex-basis: 100%;
    margin: 0;
    color: var(--warn);
    font-size: var(--text-s);
  }
  .message {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-6);
    color: var(--muted);
  }
</style>
