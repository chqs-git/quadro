<script lang="ts">
  import { leaveHome, restoreHome, type Home, type Restored } from './storage/home.ts';
  import ChooseHome from './start/ChooseHome.svelte';
  import StartScreen from './start/StartScreen.svelte';
  import BoardView from './board/BoardView.svelte';
  import SharedBoard from './start/SharedBoard.svelte';
  import { walked } from './start/spaces.ts';

  type AppState = { state: 'restoring' } | Restored;

  let app: AppState = $state({ state: 'restoring' });
  let boardId: string | null = $state(boardFromHash());
  const shareId = new URLSearchParams(location.search).get('share');

  function boardFromHash(): string | null {
    const id = decodeURIComponent(location.hash.replace(/^#\/?/, ''));

    return id.length > 0 ? id : null;
  }

  // Each history entry keeps the trail it was reached by, so back, forward and reload all find theirs.
  const trailOfEntry = (): string[] => (Array.isArray(history.state?.trail) ? history.state.trail : []);
  let trail: string[] = $state(trailOfEntry());
  // A board just made asks for its name, on this entry only.
  const freshEntry = (): boolean => history.state?.fresh === true;
  let fresh = $state(freshEntry());

  // The trail lands with the board, on hashchange, so the board being left never sees the next one's.
  const openBoard = (id: string | null, from: string[] = [], made = false): void => {
    location.hash = id ? `/${encodeURIComponent(id)}` : '';
    history.replaceState({ ...history.state, trail: id ? walked(from, id) : [], fresh: made }, '');
  };

  function followHash(): void {
    boardId = boardFromHash();
    trail = trailOfEntry();
    fresh = freshEntry();
  }

  function named(): void {
    fresh = false;
    history.replaceState({ ...history.state, fresh: false }, '');
  }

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

<svelte:window onhashchange={followHash} />

{#if shareId !== null}
  <SharedBoard id={shareId} />
{:else if app.state === 'restoring'}
  <main class="loading"><span class="spinner"></span></main>
{:else if app.state === 'open' && boardId}
  {#key `${app.home.root.name}/${boardId}`}
    <BoardView
      home={app.home}
      {boardId}
      {trail}
      {fresh}
      readOnly={new URLSearchParams(location.search).has('readonly')}
      onclose={() => openBoard(null)}
      onopenboard={openBoard}
      onnamed={named}
      onhome={useHome}
    />
  {/key}
{:else if app.state === 'open'}
  <StartScreen home={app.home} onopen={(id, made) => openBoard(id, [], made)} onswitch={switchHome} />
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
