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
  <h1>quadro</h1>
  <p class="tagline">open sandbox board app</p>
  {#if reconnect}
    <button onclick={() => choose(() => reconnectFolder(reconnect))}>Reconnect {reconnect.name}</button>
  {/if}
  {#if canPickFolder()}
    <button onclick={() => choose(pickFolder)}>Open a folder (~/extboard)</button>
  {:else}
    <p>This browser cannot open a folder, so boards live in its private storage.</p>
  {/if}
  <button onclick={() => choose(openBrowserStorage)}>Use browser storage</button>
  {#if message}<p class="message">{message}</p>{/if}
</main>

<style>
  .tagline {
    margin: 0;
    font-size: 12px;
    opacity: 0.6;
  }
  .choose {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
    max-width: 520px;
    padding: 16px;
  }
  h1 {
    margin: 0;
    font-size: 22px;
  }
  .message {
    color: #e0af68;
  }
</style>
