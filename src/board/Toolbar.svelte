<script lang="ts">
  import type { BoardSession, SaveStatus } from './session.svelte.ts';

  interface Props {
    session: BoardSession;
    onclose: () => void;
    onaddnode: () => void;
    onaddgroup: () => void;
  }

  let { session, onclose, onaddnode, onaddgroup }: Props = $props();

  const STATUS_TEXT: Record<SaveStatus, string> = {
    saved: 'saved',
    pending: 'unsaved',
    saving: 'saving…',
    conflict: 'conflict',
    failed: 'save failed',
  };
</script>

<nav class="toolbar">
  <button onclick={onclose} title="Up to the parent board, or all boards">←</button>
  <strong>{session.id}</strong>
  <button onclick={() => session.undo()} title="Undo (⌘Z)">↶</button>
  <button onclick={() => session.redo()} title="Redo (⇧⌘Z)">↷</button>
  <button onclick={onaddnode}>+ node</button>
  <button onclick={onaddgroup} title="Groups the selection, if any">+ group</button>
  <span class="status {session.status}" title={session.error}>{STATUS_TEXT[session.status]}</span>
</nav>

<style>
  .toolbar {
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border: 1px solid var(--slot-2);
    border-radius: 6px;
    background: color-mix(in srgb, var(--slot-0) 90%, transparent);
    color: var(--slot-4);
    font-size: 12px;
  }
  button {
    padding: 3px 8px;
    border: 1px solid var(--slot-2);
    border-radius: 4px;
    background: var(--slot-0);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--slot-1);
  }
  .status {
    opacity: 0.7;
  }
  .status.conflict,
  .status.failed {
    color: var(--slot-3);
    opacity: 1;
  }
</style>
