<script lang="ts">
  import { fly } from 'svelte/transition';
  import { adoptFolder, canPickFolder, moveToFolder, type Home } from '../storage/home.ts';
  import type { BoardSession } from './session.svelte.ts';

  interface Props {
    home: Home;
    session: BoardSession;
    onhome: (home: Home) => void;
  }

  let { home, session, onhome }: Props = $props();

  let open = $state(false);
  let moving = $state(false);
  let problem = $state('');
  // Files the folder already had: left alone, so the move waits for a yes.
  let moved: { home: Home; kept: string[] } | null = $state(null);

  async function move(): Promise<void> {
    moving = true;
    problem = '';
    try {
      await session.flush();
      const result = await moveToFolder(home);
      if (result.kept.length === 0) await switchTo(result.home);
      else moved = result;
    } catch (error) {
      // Closing the folder picker is a change of mind, not a failure.
      if ((error as Error).name !== 'AbortError') problem = (error as Error).message;
    } finally {
      moving = false;
    }
  }

  async function switchTo(folder: Home): Promise<void> {
    await adoptFolder(folder);
    onhome(folder);
  }

  const closeOnPressAway = (event: PointerEvent): void => {
    if (open && !(event.target instanceof Element && event.target.closest('.save'))) open = false;
  };
</script>

<svelte:window onpointerdowncapture={closeOnPressAway} onkeydown={(event) => event.key === 'Escape' && (open = false)} />

<div class="save">
  {#if open}
    <div class="chrome-menu popup" transition:fly={{ y: 6, duration: 150 }}>
      <section>
        <strong>In this browser</strong>
        <p>Where your boards are now. They stay on this device only, and clearing the site's data or a private window can erase them.</p>
      </section>
      <section>
        <strong>In a folder</strong>
        <p>Boards become .canvas files on your disk: yours to back up and sync, and AI agents can edit them. Quadro saves to them as you work.</p>
      </section>
      {#if moved}
        <p class="warn">The folder already had {moved.kept.join(', ')}, so those were left as they were. The browser keeps its own copies.</p>
        <button class="chrome-row primary" onclick={() => moved && void switchTo(moved.home)}>Open the folder</button>
      {:else if canPickFolder()}
        <button class="chrome-row primary" disabled={moving} onclick={move}>
          {#if moving}<span class="spinner"></span>{/if}Save to a folder…
        </button>
      {:else}
        <p>This browser cannot open a folder. Chrome and Edge can.</p>
      {/if}
      {#if problem}<p class="warn">{problem}</p>{/if}
    </div>
  {/if}
  <button class="chip" class:on={open} transition:fly={{ x: -8, duration: 150 }} onclick={() => (open = !open)}>
    <span class="dot"></span>Saved in this browser
  </button>
</div>

<style>
  .save {
    position: absolute;
    bottom: var(--space-3);
    left: var(--space-3);
    z-index: 16;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }
  .chip {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--edge);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--muted);
    font-size: var(--text-s);
    box-shadow: var(--shadow);
  }
  .chip:hover,
  .chip.on {
    color: var(--fg);
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--warn);
  }
  .popup {
    position: static;
    gap: var(--space-3);
    width: 320px;
    padding: var(--space-4);
    box-sizing: border-box;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  p {
    margin: 0;
    color: var(--muted);
    font-size: var(--text-s);
  }
  .warn {
    color: var(--warn);
  }
  .primary {
    justify-content: center;
    background: var(--selected);
    color: var(--fg);
  }
</style>
