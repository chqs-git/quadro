<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { fly } from 'svelte/transition';
  import type { Value, Widget } from '../script/api.ts';
  import Icon from './Icon.svelte';

  interface Props {
    panels: { script: string; title: string; widgets: Widget[] }[];
    vars: Record<string, unknown>;
    onact: (script: string, title: string, action: number, value: Value) => void;
    // The gesture is over: the next change is an undo step of its own.
    onsettle: () => void;
  }

  let { panels, vars, onact, onsettle }: Props = $props();

  const collapsed = new SvelteSet<string>();

  // A bound widget shows the var, so another tab's write moves it too.
  const bound = (bind: string | null): unknown => (bind === null ? undefined : vars[bind]);
  const numberOf = (bind: string | null, fallback: number): number => {
    const value = Number(bound(bind) ?? NaN);

    return Number.isFinite(value) ? value : fallback;
  };
  const toggleOf = (bind: string | null, fallback: boolean): boolean => {
    const value = bound(bind);

    return value === undefined ? fallback : value === true || value === 'true';
  };
  const textOf = (bind: string | null, fallback: string): string => {
    const value = bound(bind);

    return value === undefined ? fallback : String(value);
  };
</script>

{#snippet tree(widgets: Widget[], act: (action: number, value: Value) => void)}
  {#each widgets as widget, index (index)}
    {#if widget.type === 'text'}
      <p class="text">{widget.text}</p>
    {:else if widget.type === 'button'}
      <button class="chrome-row button" onclick={() => (act(widget.action, true), onsettle())}>{widget.label}</button>
    {:else if widget.type === 'slider'}
      {@const value = numberOf(widget.bind, widget.value)}
      <label class="field">
        {#if widget.label}<span class="label">{widget.label}</span>{/if}
        <span class="control">
          <input
            type="range"
            min={widget.min}
            max={widget.max}
            step={widget.step}
            {value}
            oninput={(event) => act(widget.action, event.currentTarget.valueAsNumber)}
            onchange={onsettle}
          />
          <span class="value">{value}</span>
        </span>
      </label>
    {:else if widget.type === 'toggle'}
      <label class="field toggle">
        <input type="checkbox" checked={toggleOf(widget.bind, widget.value)} onchange={(event) => (act(widget.action, event.currentTarget.checked), onsettle())} />
        {widget.label}
      </label>
    {:else if widget.type === 'input'}
      <label class="field">
        {#if widget.label}<span class="label">{widget.label}</span>{/if}
        <input
          class="chrome-field"
          value={textOf(widget.bind, widget.value)}
          oninput={(event) => act(widget.action, event.currentTarget.value)}
          onchange={onsettle}
        />
      </label>
    {:else if widget.type === 'select'}
      <label class="field">
        {#if widget.label}<span class="label">{widget.label}</span>{/if}
        <select class="chrome-field" value={textOf(widget.bind, widget.value)} onchange={(event) => (act(widget.action, event.currentTarget.value), onsettle())}>
          {#each widget.options as option (option)}
            <option>{option}</option>
          {/each}
        </select>
      </label>
    {:else if widget.type !== 'error'}
      <div class={widget.type}>{@render tree(widget.children, act)}</div>
    {:else}
      <p class="error">{widget.message}</p>
    {/if}
  {/each}
{/snippet}

{#if panels.length > 0}
  <div class="stack">
    {#each panels as { script, title, widgets } (`${script}/${title}`)}
      {@const key = `${script}/${title}`}
      <section class="chrome-panel" aria-label={title} transition:fly={{ x: -8, duration: 150 }}>
        <button class="chrome-row title" class:collapsed={collapsed.has(key)} aria-expanded={!collapsed.has(key)} onclick={() => (collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key))}>
          <span class="name">{title}</span>
          <Icon name="chevron" />
        </button>
        {#if !collapsed.has(key)}
          <div class="column">{@render tree(widgets, (action, value) => onact(script, title, action, value))}</div>
        {/if}
      </section>
    {/each}
  </div>
{/if}

<style>
  /* Down the left edge, then a new column once the height runs out; each panel keeps its own height. */
  .stack {
    position: absolute;
    top: 64px;
    right: var(--space-3);
    bottom: 72px;
    left: var(--space-3);
    z-index: 14;
    display: flex;
    flex-flow: column wrap;
    align-content: flex-start;
    gap: var(--space-2);
    overflow-x: auto;
    pointer-events: none;
  }
  .chrome-panel {
    position: static;
    width: 18em;
    max-width: 100%;
    max-height: 100%;
    overflow-y: auto;
    pointer-events: auto;
  }
  .title {
    justify-content: space-between;
    font-size: var(--text);
  }
  .title :global(.icon) {
    color: var(--muted);
    transition: transform var(--fast) var(--ease);
  }
  .title.collapsed :global(.icon) {
    transform: rotate(-90deg);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .column,
  .row {
    display: flex;
    gap: var(--space-2);
  }
  .column {
    flex-direction: column;
  }
  .row {
    align-items: center;
  }
  .row > :global(*) {
    flex: 1;
    min-width: 0;
  }
  .text,
  .error {
    margin: 0;
    white-space: pre-wrap;
  }
  .error {
    color: var(--warn);
  }
  .button {
    justify-content: center;
    background: var(--field);
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .field.toggle {
    flex-direction: row;
    align-items: center;
    gap: var(--space-2);
  }
  .label {
    color: var(--muted);
  }
  .control {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .control input {
    flex: 1;
    min-width: 0;
    accent-color: var(--accent);
  }
  .toggle input {
    accent-color: var(--accent);
  }
  .value {
    font-variant-numeric: tabular-nums;
  }
</style>
