<script lang="ts">
  import { crumbs, shownName } from '../start/spaces.ts';
  import { fly, scale } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import NamePrompt from './NamePrompt.svelte';
  import { allowEditing, isLocked, publishBoard, setSharePassword, sharedEditLink, sharedLink, stopEditing, stopSharing } from '../storage/share.ts';
  import type { BoardSession, SaveStatus } from './session.svelte.ts';
  import { renameBoard } from '../storage/boards.ts';
  import { moveShare } from '../storage/share.ts';
  import { innerId } from '../core.ts';
  import { parentOf } from '../canvas/parent.ts';

  interface Props {
    root: FileSystemDirectoryHandle;
    session: BoardSession;
    path: string[];
    agents: boolean;
    onopenboard: (id: string, from?: string[]) => void;
    onboards: () => void;
    ondownload: () => void;
    onimport: (files: File[]) => void;
    // A shared board's viewer: in place of going back to boards.
    oncopy?: () => void;
    // A board just made: it opens asking for its name.
    naming?: boolean;
    onnamed?: () => void;
  }

  let { root, session, path, agents, onopenboard, onboards, ondownload, onimport, oncopy, naming = false, onnamed }: Props = $props();

  type Popup = 'page' | 'agents' | 'share';

  const COPIED_MS = 1500;
  // Under the title, where the page popup opens.
  const NAME_PROMPT = { x: 12, y: 52 };

  // A saved board says nothing: the dot is enough.
  const STATUS_TEXT: Record<SaveStatus, string> = {
    saved: '',
    pending: 'unsaved',
    saving: 'saving…',
    conflict: 'conflict',
    failed: 'save failed',
  };

  let popup: Popup | null = $state(null);
  let picker: HTMLInputElement | undefined = $state();

  // Until the path lands, it is the board alone.
  const trail = $derived(path.at(-1) === session.id ? path : [session.id]);

  const toggle = (which: Popup): void => {
    popup = popup === which ? null : which;
    renaming = false;
    renameError = '';
  };

  let renaming = $state(false);
  let renameError = $state('');

  // An inner board keeps its parent's prefix, so the name typed is the one the crumbs show.
  async function renameTo(name: string): Promise<string | null> {
    const from = session.id;
    const parent = parentOf(session.canvas);
    const to = parent ? innerId(parent, name) : name;
    if (to === from) return null;

    try {
      await session.flush();
      await renameBoard(root, from, to);
      await moveShare(root, from, to);
      // The same board under a new name: it takes the old one's place in the trail.
      onopenboard(to, trail.slice(0, -1));

      return null;
    } catch (error) {
      return (error as Error).message;
    }
  }

  async function rename(event: KeyboardEvent & { currentTarget: HTMLInputElement }): Promise<void> {
    if (event.key === 'Escape') return void (renaming = false);
    const name = event.currentTarget.value.trim();
    if (event.key !== 'Enter' || name.length === 0) return;

    renameError = (await renameTo(name)) ?? '';
    if (!renameError) popup = null;
  }

  let namingError = $state('');

  const focus = (element: HTMLInputElement): void => {
    element.focus();
    element.select();
  };

  function closeOnPressAway(event: PointerEvent): void {
    if (popup && !(event.target instanceof Element && event.target.closest('.popup, .opener'))) popup = null;
  }

  function choose(run: () => void): void {
    popup = null;
    run();
  }

  // `undefined` until the saved link is read.
  let link: string | null | undefined = $state();
  let sharing = $state(false);
  let shareError = $state('');
  let editLink: string | null = $state(null);
  let copied: string | null = $state(null);
  let locked = $state(false);

  $effect(() => {
    if (session.readOnly || oncopy) return;

    sharedLink(root, session.id).then((found) => (link = found));
    sharedEditLink(root, session.id).then((found) => (editLink = found));
    isLocked(root, session.id).then((found) => (locked = found));
  });

  async function share(work: () => Promise<void>): Promise<void> {
    sharing = true;
    shareError = '';

    try {
      await work();
    } catch (error) {
      shareError = (error as Error).message;
    } finally {
      sharing = false;
    }
  }

  const lock = (password: string | null): Promise<void> =>
    share(async () => {
      await setSharePassword(root, session.id, password);
      locked = password !== null;
    });

  function submitPassword(event: SubmitEvent & { currentTarget: HTMLFormElement }): void {
    event.preventDefault();
    void lock(new FormData(event.currentTarget).get('password') as string);
  }

  async function copyLink(text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
    copied = text;
    setTimeout(() => copied === text && (copied = null), COPIED_MS);
  }
</script>

<svelte:window onpointerdowncapture={closeOnPressAway} />

<nav class="title">
  <button class="chrome-icon-button opener" class:on={popup === 'page'} title="Page" onclick={() => toggle('page')}><Icon name="grip" /></button>
  {#if trail.length > 1}
    <button class="chrome-icon-button" title="Back to {shownName(trail, trail.length - 2)}" onclick={() => onopenboard(trail.at(-2)!)} transition:scale={{ start: 0.8, duration: 120 }}><Icon name="back" /></button>
  {/if}
  {#each crumbs(trail.length) as at, step (step)}
    {#if step > 0}<span class="dim">&gt;</span>{/if}
    {#if at === null}
      <span class="dim">...</span>
    {:else if at === trail.length - 1}
      <strong>{shownName(trail, at)}</strong>
    {:else}
      <button class="crumb" onclick={() => onopenboard(trail[at])}>{shownName(trail, at)}</button>
    {/if}
  {/each}
  {#if !session.readOnly}
    <span class="tools">
      <button class="chrome-icon-button" onclick={() => session.undo()} title="Undo (⌘Z)"><Icon name="undo" /></button>
      <button class="chrome-icon-button" onclick={() => session.redo()} title="Redo (⇧⌘Z)"><Icon name="redo" /></button>
      <span class="status {session.status}" title={session.error ?? STATUS_TEXT[session.status]}>
        <span class="dot"></span>{STATUS_TEXT[session.status]}
      </span>
      {#if oncopy && session.pushError}<span class="status failed" title={session.pushError}>not sent</span>{/if}
    </span>
  {/if}
</nav>

<nav class="chip">
  {#if !session.readOnly && !oncopy}
    <button class="chrome-icon-button opener" class:on={popup === 'share'} title="Share a link to this board" onclick={() => toggle('share')}><Icon name="share" /></button>
  {/if}
  {#if agents}
    <button class="chrome-icon-button opener" class:on={popup === 'agents'} title="Edit with AI agents" onclick={() => toggle('agents')}><Icon name="agent" /></button>
  {/if}
  {#if oncopy}
    <button class="chrome-icon-button" onclick={oncopy}><Icon name="plus" />Save a copy</button>
  {:else}
    <button class="chrome-icon-button" onclick={onboards}><Icon name="boards" />Boards</button>
  {/if}
</nav>

{#if popup === 'page'}
  <div class="chrome-menu popup page" transition:fly={{ y: -6, duration: 150 }}>
    {#if !oncopy}
      <button class="chrome-row" onclick={() => choose(onboards)}>Boards</button>
    {/if}
    {#if !session.readOnly && !oncopy}
      {#if renaming}
        <input class="chrome-field" value={shownName(trail, trail.length - 1)} onkeydown={rename} {@attach focus} />
        {#if renameError}<p class="error">{renameError}</p>{/if}
      {:else}
        <button class="chrome-row" onclick={() => (renaming = true)}>Rename</button>
      {/if}
    {/if}
    <button class="chrome-row" onclick={() => choose(ondownload)}>Download</button>
    {#if !session.readOnly}
      <button class="chrome-row" onclick={() => choose(() => picker?.click())}>Import</button>
    {/if}
  </div>
{:else if popup === 'share'}
  <div class="chrome-menu popup share" transition:fly={{ y: -6, duration: 150 }}>
    {#if link}
      <input class="chrome-field mono" readonly value={link} onfocus={(event) => event.currentTarget.select()} />
      <span class="actions">
        <button class="chrome-row" onclick={() => link && copyLink(link)}>{copied === link ? 'Copied' : 'Copy'}</button>
        <button class="chrome-row" disabled={sharing} onclick={() => share(async () => { await stopSharing(root, session.id); link = null; editLink = null; locked = false; })}>Stop sharing</button>
      </span>
      {#if editLink}
        <p>Anyone with this link can edit, without the password:</p>
        <input class="chrome-field mono" readonly value={editLink} onfocus={(event) => event.currentTarget.select()} />
        <span class="actions">
          <button class="chrome-row" onclick={() => editLink && copyLink(editLink)}>{copied === editLink ? 'Copied' : 'Copy'}</button>
          <button class="chrome-row" disabled={sharing} onclick={() => share(async () => { await stopEditing(root, session.id); editLink = null; })}>Stop editing</button>
        </span>
      {:else}
        <span class="actions">
          <p class="grow">People with the link can only look.</p>
          <button class="chrome-row" disabled={sharing} onclick={() => share(async () => void (editLink = await allowEditing(root, session.id)))}>Let them edit</button>
        </span>
      {/if}
      {#if locked}
        <span class="actions">
          <p class="grow">Viewers need the password.</p>
          <button class="chrome-row" disabled={sharing} onclick={() => lock(null)}>Remove password</button>
        </span>
      {:else}
        <form class="actions" onsubmit={submitPassword}>
          <input class="chrome-field chrome-secret grow" name="password" placeholder="Password" autocomplete="off" autocapitalize="off" spellcheck="false" required />
          <button class="chrome-row" disabled={sharing}>Set</button>
        </form>
      {/if}
    {:else if link === null}
      <p>Anyone with the link sees the board as it is now, with its images, fonts and data. Your later edits reach them as you save.</p>
      <button class="chrome-row" disabled={sharing} onclick={() => share(async () => void (link = await publishBoard(root, session.id)))}>Create link</button>
    {/if}
    {#if sharing}<span class="spinner"></span>{/if}
    {#if shareError}<p class="error">{shareError}</p>{/if}
    {#if link && session.pushError}<p class="error">Viewers are behind, retrying on the next save: {session.pushError}</p>{/if}
  </div>
{:else if popup === 'agents'}
  <div class="chrome-menu popup agents" transition:fly={{ y: -6, duration: 150 }}>
    <p>
      Each board is a .canvas file in the folder you picked: plain JSON that Claude Code, Codex or any agent that edits
      files can change.
    </p>
    <p>Open a terminal in that folder and ask in plain words, pointing the agent at the Quadro skill:</p>
    <code class="mono">claude "read {location.origin}/skill/SKILL.md, then add a card for Day 3 to {session.id}.canvas"</code>
    <p>
      The open board reloads by itself when its file changes. Let the agent finish before you edit: two saves at the same
      moment and one is lost.
    </p>
  </div>
{/if}

{#if naming && !session.readOnly}
  <NamePrompt
    x={NAME_PROMPT.x}
    y={NAME_PROMPT.y}
    hint={namingError || 'Name this board'}
    onname={async (name) => !(namingError = (await renameTo(name)) ?? '')}
    onclose={() => onnamed?.()}
  />
{/if}

<input
  bind:this={picker}
  class="hidden"
  type="file"
  multiple
  onchange={(event) => {
    onimport([...(event.currentTarget.files ?? [])]);
    event.currentTarget.value = '';
  }}
/>

<style>
  .title,
  .chip {
    position: absolute;
    top: var(--space-3);
    z-index: 16;
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1);
    border: 1px solid var(--edge);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--fg);
    box-shadow: var(--shadow);
  }
  .title {
    left: var(--space-3);
    max-width: calc(100% - 160px);
  }
  .chip {
    right: var(--space-3);
  }
  .tools {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    margin-left: var(--space-3);
  }
  .crumb {
    padding: var(--space-1) var(--space-2);
    border: none;
    border-radius: var(--radius-s);
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .crumb:hover {
    background: var(--hover);
  }
  .dim,
  .status {
    color: var(--muted);
  }
  .status {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-2);
    font-size: var(--text-s);
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--muted);
    transition: background var(--slow) var(--ease);
  }
  .status.saving .dot {
    background: var(--accent);
    animation: pulse 0.8s ease-in-out infinite;
  }
  .status.pending .dot,
  .status.conflict .dot,
  .status.failed .dot {
    background: var(--warn);
  }
  .status.conflict,
  .status.failed {
    color: var(--warn);
  }
  .popup {
    position: absolute;
    top: 52px;
  }
  .page {
    left: var(--space-3);
  }
  .page .error {
    max-width: 220px;
    margin: 0;
    color: var(--warn);
    font-size: var(--text-s);
  }
  .share {
    right: var(--space-3);
    gap: var(--space-2);
    width: 320px;
    padding: var(--space-3);
    box-sizing: border-box;
  }
  .share p {
    margin: 0;
    color: var(--muted);
    font-size: var(--text-s);
  }
  .share .error {
    color: var(--warn);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .grow {
    flex-grow: 1;
    min-width: 0;
  }
  .agents {
    right: var(--space-3);
    gap: var(--space-3);
    width: 320px;
    padding: var(--space-4);
    box-sizing: border-box;
  }
  .agents p {
    margin: 0;
    color: var(--muted);
    font-size: var(--text-s);
  }
  .agents code {
    padding: var(--space-2);
    border-radius: var(--radius-s);
    background: var(--field);
    color: var(--fg);
    font-size: var(--text-s);
  }
  .hidden {
    display: none;
  }
</style>
