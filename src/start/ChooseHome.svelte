<script lang="ts">
  import { canPickFolder, openBrowserStorage, pickFolder, reconnectFolder, type Home } from '../storage/home.ts';

  interface Props {
    reconnect: FileSystemDirectoryHandle | null;
    onhome: (home: Home) => void;
  }

  let { reconnect, onhome }: Props = $props();

  let message = $state('');

  async function choose(open: () => Promise<Home>): Promise<void> {
    try {
      onhome(await open());
    } catch (error) {
      message = (error as Error).message;
    }
  }
</script>

<main class="choose">
  <h1>Quadro</h1>
  {#if reconnect}
    <button onclick={() => choose(() => reconnectFolder(reconnect))}>Reconnect {reconnect.name}</button>
  {/if}
  {#if canPickFolder()}
    <button onclick={() => choose(pickFolder)}>Open a folder</button>
  {:else}
    <p class="muted">This browser cannot open a folder, so boards live in its private storage.</p>
  {/if}
  <button onclick={() => choose(openBrowserStorage)}>Use browser storage</button>
  {#if message}<p class="message">{message}</p>{/if}
</main>

<style>
  .choose {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
    max-width: 520px;
    padding: var(--space-6);
  }
  h1 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-l);
  }
  p {
    margin: 0;
  }
  .muted {
    color: var(--muted);
  }
  .message {
    color: var(--warn);
  }
</style>
