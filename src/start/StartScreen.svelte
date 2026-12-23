<script lang="ts">
  import type { Home } from '../storage/home.ts';
  import { createBoard, deleteBoard, listBoardsWithParents, moveToGroup, renameBoard, type ListedBoard } from '../storage/boards.ts';
  import { boardTree, byGroup } from './boardTree.ts';
  import { groupOf } from '../canvas/parent.ts';
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import NamePrompt from '../board/NamePrompt.svelte';
  import BoardTile from './BoardTile.svelte';
  import ContextMenu, { type MenuItem } from '../board/ContextMenu.svelte';
  import { exportBoard, importFiles } from '../storage/transfer.ts';
  import { forgetShared, moveShare, sharedCanvas, sharedWithMe, stopSharing, type SharedEntry } from '../storage/share.ts';
  import type { Canvas } from '../canvas/types.ts';

  interface Props {
    home: Home;
    onopen: (boardId: string, fresh?: boolean) => void;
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
  let group: string | null = $state(null);
  const NEW_GROUP = 'new group…';
  let filing: { x: number; y: number; ids: string[]; value: string } | null = $state(null);

  const groupOfBoard = (board: ListedBoard): string | null => (board.canvas ? groupOf(board.canvas) : null);
  const groups = $derived(byGroup(boards, groupOfBoard));
  const shownBoards = $derived(group === null ? boards : boards.filter((board) => groupOfBoard(board) === group));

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

  // Asked for, the board opens asking its name; the first board of an empty list just opens.
  const create = (asked = true): Promise<void> =>
    run(async () => {
      const id = await createBoard(home.root);
      if (group) await moveToGroup(home.root, id, group);
      onopen(id, asked);
    });

  // `null` takes the boards out of their group. A group shown and emptied by the move is followed to where its boards went.
  const file = (ids: string[], to: string | null): Promise<void> =>
    run(async () => {
      for (const id of ids) await moveToGroup(home.root, id, to);
      await refresh();
      if (group !== null && !groups.some((had) => had.name === group)) group = to;
    });

  function groupMenu(event: MouseEvent, name: string, ids: string[]): void {
    event.preventDefault();

    menu = {
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: 'rename', run: () => (filing = { x: event.clientX, y: event.clientY, ids, value: name }) },
        { label: 'ungroup', run: () => void file(ids, null) },
      ],
    };
  }

  // An empty list is a board to start on, not a screen to stare at.
  $effect(() => {
    run(async () => {
      await refresh();
      loading = false;
      if (boards.length === 0) await create(false);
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

  // The groups there are, as a list; only a new one is typed.
  function pickGroup(event: MouseEvent, id: string, had: string | null): void {
    const at = { x: event.clientX, y: event.clientY };
    const others = groups.map((known) => known.name).filter((name) => name !== had && name !== NEW_GROUP);

    menu = {
      ...at,
      items: [
        ...others.map((name) => ({ label: name, run: () => void file([id], name) })),
        { label: NEW_GROUP, run: () => (filing = { ...at, ids: [id], value: '' }) },
      ],
    };
  }

  function tileMenu(event: MouseEvent, board: ListedBoard): void {
    event.preventDefault();

    const { id } = board;
    const had = groupOfBoard(board);
    const items: MenuItem[] = [
      { label: 'rename', run: () => (renaming = id) },
      { label: had ? 'move to group' : 'add to group', run: () => pickGroup(event, id, had) },
    ];
    if (had) items.push({ label: 'remove from group', run: () => void file([id], null) });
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
<div class="start" ondragover={(event) => event.preventDefault()} ondrop={dropFiles}>
  <nav class="sidebar" aria-label="Groups">
    <button class="chrome-row" class:on={group === null} onclick={() => (group = null)}>All boards</button>
    {#each groups as { name, boards: inside } (name)}
      <div class="group" transition:fly={{ x: -8, duration: 150 }}>
        <button class="chrome-row" class:on={group === name} onclick={() => (group = name)} oncontextmenu={(event) => groupMenu(event, name, inside.map((board) => board.id))}>
          {name}<span class="count">{inside.length}</span>
        </button>
        {#each inside as board (board.id)}
          <button class="chrome-row board" animate:flip={{ duration: 200 }} onclick={() => onopen(board.id)}>{board.id}</button>
        {/each}
      </div>
    {/each}
  </nav>

  <main>
    <header>
      <h1>{group ?? 'Boards'}</h1>
      {#if home.kind === 'folder'}<span class="muted">{home.root.name}</span>{/if}
      <button class="switch" onclick={onswitch}>Switch</button>
    </header>

    {#if home.kind === 'browser'}
      <p class="note">These boards live only in this browser. Right-click one to export a copy.</p>
    {/if}

    {#key group}
    <div class="grid" in:fly={{ y: 8, duration: 200 }}>
      {#if loading}
        {#each [0, 1, 2] as at (at)}<div class="skeleton tile"></div>{/each}
      {/if}
      {#each shownBoards as board (board.id)}
        <div animate:flip={{ duration: 200 }}>
        <BoardTile
          label={board.id}
          canvas={board.canvas}
          tag={group === null ? (groupOfBoard(board) ?? undefined) : undefined}
          renaming={renaming === board.id}
          onopen={() => onopen(board.id)}
          onmenu={(event) => tileMenu(event, board)}
          onrename={(name) => rename(board.id, name)}
        />
        </div>
      {/each}
      {#if !loading}<BoardTile label="New board" onopen={() => create()} />{/if}
    </div>
    {/key}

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
</div>

{#if menu}
  <ContextMenu {...menu} onclose={() => (menu = null)} />
{/if}

{#if filing}
  {@const { ids } = filing}
  <NamePrompt x={filing.x} y={filing.y} hint="Group" value={filing.value} onname={(name) => void file(ids, name)} onclose={() => (filing = null)} />
{/if}

<style>
  .start {
    display: flex;
    min-height: 100%;
  }
  .sidebar {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: var(--space-4);
    width: 14em;
    padding: var(--space-6) var(--space-3);
    box-sizing: border-box;
    border-right: 1px solid var(--edge);
    background: var(--surface);
  }
  .sidebar .group {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .sidebar .chrome-row {
    justify-content: space-between;
  }
  .sidebar .board {
    padding-left: var(--space-6);
    color: var(--muted);
  }
  .sidebar .board:hover {
    color: var(--fg);
  }
  .count {
    color: var(--muted);
  }
  main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-6);
    min-width: 0;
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
