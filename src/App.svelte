<script lang="ts">
  import { leaveHome, restoreHome, type Home, type Restored } from './storage/home.ts';
  import ChooseHome from './start/ChooseHome.svelte';
  import StartScreen from './start/StartScreen.svelte';
  import BoardView from './board/BoardView.svelte';

  type AppState = { state: 'restoring' } | Restored;

  let app: AppState = $state({ state: 'restoring' });
  let boardId: string | null = $state(boardFromHash());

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
    restoreHome()
      .then((restored) => (app = restored))
      .catch(() => (app = { state: 'choose' }));
  });
</script>

<svelte:window onhashchange={() => (boardId = boardFromHash())} />

{#if app.state === 'restoring'}
  <main class="loading">quadro…</main>
{:else if app.state === 'open' && boardId}
  {#key `${app.home.root.name}/${boardId}`}
    <BoardView home={app.home} {boardId} onclose={() => openBoard(null)} onopenboard={openBoard} />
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
    background: #1a1b26;
    color: #c0caf5;
    font-family: 'JetBrains Mono', monospace;
  }
  :global(button) {
    padding: 4px 10px;
    border: 1px solid #414868;
    border-radius: 4px;
    background: #1a1b26;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  :global(button:hover) {
    border-color: #7aa2f7;
  }
  .loading {
    padding: 16px;
    opacity: 0.6;
  }
</style>
