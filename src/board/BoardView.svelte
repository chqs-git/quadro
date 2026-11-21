<script lang="ts">
  import { SvelteFlowProvider } from '@xyflow/svelte';
  import { resolveTheme } from '../core.ts';
  import type { Home } from '../storage/home.ts';
  import { openSession, type BoardSession } from './session.svelte.ts';
  import { loadBoardTheme, fontOfRole, fontStack, slotVariables, type BoardTheme } from './theme.ts';
  import { boardVars, loadDataVars } from './vars.ts';
  import { parentOf } from '../canvas/parent.ts';
  import BoardCanvas from './BoardCanvas.svelte';
  import ConflictNotice from './ConflictNotice.svelte';

  interface Props {
    home: Home;
    boardId: string;
    onclose: () => void;
    onopenboard: (id: string) => void;
  }

  let { home, boardId, onclose, onopenboard }: Props = $props();

  const CODE_FONT_ROLE = 1;

  let session = $state<BoardSession | null>(null);
  let theme = $state<BoardTheme | null>(null);
  let dataVars = $state<Record<string, unknown>>({});
  let error = $state('');

  $effect(() => {
    let opened: BoardSession | null = null;
    let cancelled = false;

    openSession(home.root, boardId)
      .then(async (next) => {
        opened = next;
        if (cancelled) return next.dispose();

        dataVars = await loadDataVars(home.root, next.canvas);
        session = next;
      })
      .catch((reason: Error) => (error = reason.message));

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

  const parent = $derived(session ? parentOf(session.canvas) : null);

  const closeToParent = (): void => (parent ? onopenboard(parent) : onclose());

  const vars = $derived(session ? boardVars(session.canvas, dataVars) : {});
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
      <BoardCanvas root={home.root} {session} {theme} {vars} onclose={closeToParent} {onopenboard} />
    </SvelteFlowProvider>
    <ConflictNotice {session} />
  </div>
{:else}
  <main class="message"><p>Opening {boardId}…</p></main>
{/if}

<style>
  .board {
    position: fixed;
    inset: 0;
    background: var(--slot-0);
  }
  .message {
    padding: 16px;
  }
</style>
