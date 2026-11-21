<script lang="ts">
  import type { Home } from '../storage/home.ts';
  import { createBoard, listBoardsWithParents } from '../storage/boards.ts';
  import { boardTree, type BoardBranch } from './boardTree.ts';
  import BoardTree from './BoardTree.svelte';
  import { exportBoard, importFiles } from '../storage/transfer.ts';

  interface Props {
    home: Home;
    onopen: (boardId: string) => void;
    onswitch: () => void;
  }

  let { home, onopen, onswitch }: Props = $props();

  let boards: BoardBranch[] = $state([]);
  let message = $state('');

  const refresh = async (): Promise<void> => {
    boards = boardTree(await listBoardsWithParents(home.root));
  };

  $effect(() => {
    refresh().catch((error: Error) => (message = error.message));
  });

  async function run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      message = (error as Error).message;
    }
  }

  const create = (): Promise<void> => run(async () => onopen(await createBoard(home.root)));

  const importChosen = (files: File[]): Promise<void> =>
    run(async () => {
      const report = await importFiles(home.root, files);

      message = [
        report.boards.length ? `imported ${report.boards.join(', ')}` : '',
        report.files.length ? `added ${report.files.join(', ')}` : '',
        ...report.errors,
      ]
        .filter(Boolean)
        .join(' · ');

      await refresh();
    });

  function dropFiles(event: DragEvent): void {
    event.preventDefault();

    if (home.kind === 'browser' && event.dataTransfer) void importChosen([...event.dataTransfer.files]);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<main class="start" ondragover={(event) => event.preventDefault()} ondrop={dropFiles}>
  <header>
    <div>
      <h1>quadro</h1>
      <p class="tagline">open sandbox board app</p>
    </div>
    <span class="badge">{home.kind === 'folder' ? `folder · ${home.root.name}` : 'browser storage'}</span>
    <button onclick={onswitch}>switch</button>
  </header>

  {#if home.kind === 'browser'}
    <p class="note">These boards live only in this browser. Export one to keep a copy.</p>
  {/if}

  {#if boards.length > 0}
    <BoardTree
      branches={boards}
      canExport={home.kind === 'browser'}
      {onopen}
      onexport={(board) => run(() => exportBoard(home.root, board))}
    />
  {:else}
    <p class="note">No boards here yet.</p>
  {/if}

  <div class="actions">
    <button onclick={create}>New board</button>
    {#if home.kind === 'browser'}
      <label class="import">
        Import .canvas, images, fonts
        <input type="file" multiple onchange={(event) => importChosen([...(event.currentTarget.files ?? [])])} />
      </label>
    {/if}
  </div>

  {#if message}<p class="message">{message}</p>{/if}
</main>

<style>
  .tagline {
    margin: 0;
    font-size: 12px;
    opacity: 0.6;
  }
  .start {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 520px;
    min-height: 100%;
    padding: 16px;
    box-sizing: border-box;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h1 {
    margin: 0;
    font-size: 22px;
  }
  .badge {
    padding: 2px 8px;
    border: 1px solid #414868;
    border-radius: 10px;
    font-size: 12px;
  }
  .actions {
    display: flex;
    gap: 12px;
    align-items: center;
  }
  .import input {
    display: block;
    margin-top: 4px;
  }
  .note {
    opacity: 0.7;
  }
  .message {
    color: #e0af68;
  }
</style>
