<script lang="ts">
  import { leaveHome, restoreHome, type Home, type Restored } from './storage/home.ts';
  import ChooseHome from './start/ChooseHome.svelte';
  import StartScreen from './start/StartScreen.svelte';
  import BoardView from './board/BoardView.svelte';
  import SharedBoard from './start/SharedBoard.svelte';

  type AppState = { state: 'restoring' } | Restored;

  let app: AppState = $state({ state: 'restoring' });
  let boardId: string | null = $state(boardFromHash());
  const shareId = new URLSearchParams(location.search).get('share');

  function boardFromHash(): string | null {
    const id = decodeURIComponent(location.hash.replace(/^#\/?/, ''));

    return id.length > 0 ? id : null;
  }

  const openBoard = (id: string | null): void => {
    location.hash = id ? `/${encodeURIComponent(id)}` : '';
  };

  const useHome = (home: Home): void => {
    app = { state: 'open', home };
  };

  async function switchHome(): Promise<void> {
    await leaveHome();
    openBoard(null);

    app = { state: 'choose' };
  }

  $effect(() => {
    if (shareId !== null) return;

    restoreHome()
      .then((restored) => (app = restored))
      .catch(() => (app = { state: 'choose' }));
  });
</script>

<svelte:window onhashchange={() => (boardId = boardFromHash())} />

{#if shareId !== null}
  <SharedBoard id={shareId} />
{:else if app.state === 'restoring'}
  <main class="loading"><span class="spinner"></span></main>
{:else if app.state === 'open' && boardId}
  {#key `${app.home.root.name}/${boardId}`}
    <BoardView home={app.home} {boardId} readOnly={new URLSearchParams(location.search).has('readonly')} onclose={() => openBoard(null)} onopenboard={openBoard} />
  {/key}
{:else if app.state === 'open'}
  <StartScreen home={app.home} onopen={openBoard} onswitch={switchHome} />
{:else}
  <ChooseHome reconnect={app.state === 'reconnect' ? app.folder : null} onhome={useHome} />
{/if}

<style>
  :global(html, body, #app) {
    margin: 0;
    height: 100%;
    background: var(--bg);
    color: var(--fg);
    font-family: var(--font-ui);
  }
  :global(button) {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--edge);
    border-radius: var(--radius-s);
    background: var(--surface);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  :global(button:hover) {
    border-color: var(--accent);
  }
  .loading {
    display: grid;
    place-items: center;
    height: 100%;
    font-size: var(--text-l);
  }
</style>
