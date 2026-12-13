<script lang="ts">
  import type { Home } from '../storage/home.ts';
  import { createBoard, deleteBoard, listBoardsWithParents, renameBoard, type ListedBoard } from '../storage/boards.ts';
  import { boardTree } from './boardTree.ts';
  import BoardTile from './BoardTile.svelte';
  import ContextMenu, { type MenuItem } from '../board/ContextMenu.svelte';
  import { exportBoard, importFiles } from '../storage/transfer.ts';
  import { forgetShared, moveShare, sharedCanvas, sharedWithMe, stopSharing, type SharedEntry } from '../storage/share.ts';
  import type { Canvas } from '../canvas/types.ts';

  interface Props {
    home: Home;
    onopen: (boardId: string) => void;
    onswitch: () => void;
  }

  let { home, onopen, onswitch }: Props = $props();

  // An inner board is reached through its door, so the list is the top level.
  let boards: ListedBoard[] = $state([]);
  let renaming: string | null = $state(null);
  let menu: { x: number; y: number; items: MenuItem[] } | null = $state(null);
  let message = $state('');
  let loading = $state(true);
  let importing = $state(false);
  let shared: { entry: SharedEntry; canvas?: Canvas }[] = $state([]);

  const refreshShared = async (): Promise<void> => {
    shared = await Promise.all(sharedWithMe().map(async (entry) => ({ entry, canvas: await sharedCanvas(entry) })));
  };

  $effect(() => void refreshShared());

  const openShared = ({ id, edit }: SharedEntry): void => void (location.href = `${location.pathname}?share=${id}${edit ? `#edit=${edit}` : ''}`);

  function sharedMenu(event: MouseEvent, entry: SharedEntry): void {
    event.preventDefault();

    menu = { x: event.clientX, y: event.clientY, items: [{ label: 'remove', run: () => void run(async () => { await forgetShared(entry); await refreshShared(); }) }] };
  }

  async function refresh(): Promise<void> {
    const listed = await listBoardsWithParents(home.root);
    const roots = new Set(boardTree(listed).map((branch) => branch.id));

    boards = listed.filter((board) => roots.has(board.id));
  }

  async function run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      message = (error as Error).message;
    }
  }

  const create = (): Promise<void> => run(async () => onopen(await createBoard(home.root)));

  // An empty list is a board to start on, not a screen to stare at.
  $effect(() => {
    run(async () => {
      await refresh();
      loading = false;
      if (boards.length === 0) await create();
    });
  });

  function rename(from: string, to: string | null): void {
    renaming = null;
    if (!to || to === from) return;

    void run(async () => {
      await renameBoard(home.root, from, to);
      await moveShare(home.root, from, to);
      await refresh();
    });
  }

  function remove(id: string): void {
    if (!confirm(`Delete ${id} and the boards inside it? This cannot be undone.`)) return;

    void run(async () => {
      for (const board of await deleteBoard(home.root, id)) await stopSharing(home.root, board);
      await refresh();
    });
  }

  function tileMenu(event: MouseEvent, id: string): void {
    event.preventDefault();

    const items: MenuItem[] = [{ label: 'rename', run: () => (renaming = id) }];
    if (home.kind === 'browser') items.push({ label: 'export', run: () => void run(() => exportBoard(home.root, id)) });
    items.push({ label: 'delete', run: () => remove(id) });

    menu = { x: event.clientX, y: event.clientY, items };
  }

  const importChosen = (files: File[]): Promise<void> =>
    run(async () => {
      importing = true;
      const report = await importFiles(home.root, files);

      message = [
        report.boards.length ? `imported ${report.boards.join(', ')}` : '',
        report.files.length ? `added ${report.files.join(', ')}` : '',
        ...report.errors,
      ]
        .filter(Boolean)
        .join(' · ');

      await refresh();
    }).finally(() => (importing = false));

  function dropFiles(event: DragEvent): void {
    event.preventDefault();

    if (home.kind === 'browser' && event.dataTransfer) void importChosen([...event.dataTransfer.files]);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<main class="start" ondragover={(event) => event.preventDefault()} ondrop={dropFiles}>
  <header>
    <h1>Boards</h1>
    {#if home.kind === 'folder'}<span class="muted">{home.root.name}</span>{/if}
    <button class="switch" onclick={onswitch}>Switch</button>
  </header>

  {#if home.kind === 'browser'}
    <p class="note">These boards live only in this browser. Right-click one to export a copy.</p>
  {/if}

  <div class="grid">
    {#if loading}
      {#each [0, 1, 2] as at (at)}<div class="skeleton tile"></div>{/each}
    {/if}
    {#each boards as board (board.id)}
      <BoardTile
        label={board.id}
        canvas={board.canvas}
        renaming={renaming === board.id}
        onopen={() => onopen(board.id)}
        onmenu={(event) => tileMenu(event, board.id)}
        onrename={(name) => rename(board.id, name)}
      />
    {/each}
    {#if !loading}<BoardTile label="New board" onopen={create} />{/if}
  </div>

  {#if shared.length > 0}
    <section class="shared">
      <h2>Shared with you</h2>
      <div class="grid">
        {#each shared as { entry, canvas } (entry.id)}
          <BoardTile label={entry.edit ? entry.board : `${entry.board} (view)`} {canvas} onopen={() => openShared(entry)} onmenu={(event) => sharedMenu(event, entry)} />
        {/each}
      </div>
    </section>
  {/if}

  {#if home.kind === 'browser'}
    <label class="import">
      {#if importing}<span class="spinner"></span> Importing…{:else}Import .canvas, images, fonts{/if}
      <input type="file" multiple onchange={(event) => importChosen([...(event.currentTarget.files ?? [])])} />
    </label>
  {/if}

  {#if message}<p class="message">{message}</p>{/if}
</main>

{#if menu}
  <ContextMenu {...menu} onclose={() => (menu = null)} />
{/if}

<style>
  .start {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    min-height: 100%;
    padding: var(--space-6);
    box-sizing: border-box;
  }
  header {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
  }
  h1 {
    margin: 0;
    font-size: var(--text-l);
  }
  .shared {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  h2 {
    margin: 0;
    color: var(--muted);
    font-size: inherit;
  }
  .switch {
    margin-left: auto;
  }
  .muted,
  .note {
    color: var(--muted);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, 200px);
    gap: var(--space-4);
  }
  .tile {
    height: 200px;
  }
  .import {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--muted);
  }
  .note,
  .message {
    margin: 0;
  }
  .message {
    color: var(--warn);
  }
</style>
