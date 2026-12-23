<script lang="ts">
  import { untrack } from 'svelte';
  import {
    SvelteFlow,
    ViewportPortal,
    Background,
    ConnectionMode,
    useSvelteFlow,
    getViewportForBounds,
    type Connection,
    type EdgeTypes,
    type NodeTypes,
  } from '@xyflow/svelte';
  import type { Canvas, CanvasNode, Rect, Side } from '../canvas/types.ts';
  import {
    addEdge,
    addNode,
    copyNodes,
    duplicateNodes,
    nudgeNodes,
    pasteNodes,
    placeNodes,
    removeElements,
    setEdgeLabel,
    setGroupLabel,
    setNodeText,
    spreadSide,
    ungroup,
    type Added,
  } from '../canvas/edits.ts';
  import { emptiedGroups, enclosingGroups, joiningGroup, leavingGroup, scaledInside, withDescendants } from '../canvas/groups.ts';
  import { withFont, withFontAdded } from '../canvas/palette.ts';
  import { fade } from 'svelte/transition';
  import { applyEffects, freshId, setFonts, themePanel } from '../core.ts';
  import type { Effect, Value } from '../script/api.ts';
  import { newScriptEngine, scriptsOf, type Commit, type ScriptEngine } from '../script/engine.ts';
  import { createInnerBoard } from '../storage/boards.ts';
  import { isFontFile, uploadFile } from '../storage/transfer.ts';
  import { doorText } from '../start/spaces.ts';
  import { provideBoard } from './context.ts';
  import { fitted, imageSize } from './drop.ts';
  import { dataFiles } from './vars.ts';
  import { VisualLayer } from './layer.svelte.ts';
  import { absoluteRect, toFlowEdges, toFlowNodes, type FlowEdge, type FlowNode } from './mapping.ts';
  import type { BoardSession } from './session.svelte.ts';
  import type { BoardTheme } from './theme.ts';
  import TextNode from './nodes/TextNode.svelte';
  import FileNode from './nodes/FileNode.svelte';
  import LinkNode from './nodes/LinkNode.svelte';
  import GroupNode from './nodes/GroupNode.svelte';
  import CanvasEdge from './edges/CanvasEdge.svelte';
  import Toolbar from './Toolbar.svelte';
  import Palette, { type Panel } from './Palette.svelte';
  import ShapePanel, { type Target } from './ShapePanel.svelte';
  import SelectionPanel from './SelectionPanel.svelte';
  import ThemePanel from './ThemePanel.svelte';
  import ScriptPanel from './ScriptPanel.svelte';
  import ScriptPanels from './ScriptPanels.svelte';
  import ContextMenu, { type MenuItem } from './ContextMenu.svelte';
  import SearchBar from './SearchBar.svelte';
  import NamePrompt from './NamePrompt.svelte';

  interface Props {
    root: FileSystemDirectoryHandle;
    session: BoardSession;
    theme: BoardTheme;
    vars: Record<string, unknown>;
    data: Record<string, unknown>;
    path: string[];
    agents: boolean;
    onboards: () => void;
    onopenboard: (id: string, from?: string[]) => void;
    ondownload: () => void;
    onimport: (files: File[]) => void;
    oncopy?: () => void;
    naming?: boolean;
    onnamed?: () => void;
    notify: (message: string, forMs?: number) => void;
  }

  let { root, session, theme, vars, data, path, agents, onboards, onopenboard, ondownload, onimport, oncopy, naming, onnamed, notify }: Props = $props();

  const nodeTypes: NodeTypes = { text: TextNode, file: FileNode, link: LinkNode, group: GroupNode };
  const edgeTypes: EdgeTypes = { canvas: CanvasEdge };
  const NEW_NODE_SIZE = { width: 160, height: 160 };
  const DOOR_SIZE = { width: 250, height: 60 };
  const NEW_GROUP_SIZE = { width: 400, height: 300 };
  const GROUP_PADDING = 40;
  const NUDGE = { step: 1, far: 10 };
  const VIEW_MS = 400;
  const FOCUS_MS = 800;
  const MIN_ZOOM = 0.05;
  // A bare number is read as pixels; a percentage is of the window.
  const FOCUS_PADDING: `${number}%` = '15%';
  const MATCH_PADDING: `${number}%` = '35%';
  // Search dims the board with one veil between the nodes and the matches lifted over it: per-node opacity repaints every node each frame.
  const MATCH_LIFT = 100_000;
  const FOCUS_MAX_ZOOM = 1.5;
  const ZOOM_STEP = 1.15;
  // How far a Shift drag goes before it picks the axis it is locked to.
  const AXIS_LOCK_PX = 4;
  // A press that moved less than this is a click, and a click drops a node of the default size.
  const SWEEP_MIN_PX = 8;
  const MIDDLE_BUTTON = 1;
  // A Mac's Ctrl-click is a right click, so it opens the menu instead of adding to the selection.
  const MULTI_SELECT = /Mac/.test(navigator.platform) ? 'Meta' : 'Control';
  // `every()` slots are whole seconds, so checking four times a second lands on each one.
  const TICK_MS = 250;
  // The scripts panel keeps the error; the board only flags it in passing.
  const SCRIPT_NOTICE_MS = 4000;

  const flow = useSvelteFlow();
  const readOnly = $derived(session.readOnly);
  let nodes: FlowNode[] = $state.raw(toFlowNodes(untrack(() => session.canvas), []));
  let edges: FlowEdge[] = $state.raw(toFlowEdges(untrack(() => session.canvas), untrack(() => theme.colors.length), untrack(() => theme.styles), []));
  let freshNodeId: string | null = $state(null);
  let dropTargetId: string | null = $state(null);
  let labelling: string | null = $state(null);
  let leavingId: string | null = $state(null);
  let fading: Set<string> = $state.raw(new Set());
  let search: { summons: number; redraws: number; found: string | null; matches: Set<string> } | null = $state(null);
  let scaling: { from: Rect; inside: CanvasNode[]; key: string } | null = null;
  // As chrome.css's --slow, which the fade's transition uses.
  const FADE_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200;
  // Held ⌘ or Ctrl turns a left drag from a pan into drawing a node.
  let drawing = $state(false);
  let shift = $state(false);
  let dragStart: { positions: Map<string, { x: number; y: number }>; center: { x: number; y: number }; axis: 'x' | 'y' | null } | null = null;
  let guide: { horizontal: boolean; at: number } | null = $state(null);
  let panel: Panel = $state(null);
  let menu: { x: number; y: number; items: MenuItem[] } | null = $state(null);
  let draft: { x: number; y: number; at: { x: number; y: number } } | null = $state(null);
  let sweep: { from: { x: number; y: number }; to: { x: number; y: number } } | null = $state(null);
  let pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  let reselect: Set<string> | null = null;
  const committedParents = $derived(enclosingGroups(session.canvas.nodes));
  let engine: ScriptEngine | null = $state.raw(null);
  let scriptErrors: Record<string, string> = $state.raw({});
  let scriptPanels: ReturnType<ScriptEngine['panels']> = $state.raw([]);
  let fedData: Record<string, unknown> | null = null;

  // A timed `move_node` lands here once it arrives.
  function writeLanded(effect: Effect): void {
    session.apply((canvas) => {
      const applied = applyEffects(canvas, [effect]);
      if (applied.error) notify(applied.error, SCRIPT_NOTICE_MS);

      return applied.canvas ?? canvas;
    });
  }
  const layer = new VisualLayer(writeLanded, (run) => runScripts(run), (ids, ms) => frame(ids, ms));

  $effect(() => {
    const canvas = session.canvas;
    const slotCount = theme.colors.length;

    const going = fading;
    const found = search?.found;
    const matches = search?.matches;
    const classOf = (id: string): string =>
      ['nokey', going.has(id) && 'fading', found === id && 'found', matches?.has(id) && 'match'].filter(Boolean).join(' ');

    nodes = toFlowNodes(canvas, untrack(() => nodes)).map((node) => ({
      ...node,
      class: classOf(node.id),
      // A group lifted would lift its children with it, matches or not; it is ringed over the veil instead.
      zIndex: matches?.has(node.id) && node.type !== 'group' ? (node.zIndex ?? 0) + MATCH_LIFT : node.zIndex,
    }));
    edges = toFlowEdges(canvas, slotCount, theme.styles, untrack(() => edges));
    untrack(() => layer.keep(new Set([...canvas.nodes, ...canvas.edges].map((item) => item.id))));

    if (reselect) {
      const chosen = reselect;
      reselect = null;
      nodes = nodes.map((node) => ({ ...node, selected: chosen.has(node.id) }));
      edges = edges.map((edge) => ({ ...edge, selected: false }));
    }
  });

  $effect(() => {
    let alive = true;
    let made: ScriptEngine | null = null;

    newScriptEngine(layer)
      .then((created) => {
        made = created;
        if (alive) engine = created;
        else created.dispose();
      })
      .catch((error: Error) => notify(`scripts: ${error.message}`));

    return () => {
      alive = false;
      made?.dispose();
      engine = null;
      scriptPanels = [];
    };
  });

  // Scripts write through the same core calls an edit does, so they can only make writes you could.
  function runScripts(run: (commit: Commit) => void, coalesce: string | null = null): void {
    const running = engine;
    if (!running) return;

    running.host.env.colors = theme.colors;
    running.host.env.vars = vars;
    session.apply((canvas) => {
      let next = canvas;
      run((effects) => {
        const applied = applyEffects(next, effects);
        next = applied.canvas ?? next;

        return applied.error;
      });

      return next;
    }, coalesce);

    const errors = running.errors();
    for (const [name, error] of Object.entries(errors)) if (scriptErrors[name] !== error) notify(error, SCRIPT_NOTICE_MS);
    scriptErrors = errors;
    scriptPanels = running.panels();
  }

  const scriptSources = $derived(JSON.stringify(scriptsOf(session.canvas)));

  // New data reruns every top level: one that read a file before it landed threw, and only a rerun clears that.
  $effect(() => {
    const running = engine;
    const wanted: Record<string, string> = JSON.parse(scriptSources);
    const fed = data;
    if (!running) return;

    untrack(() => {
      const force = fed !== fedData;
      fedData = fed;
      running.host.env.data = new Map(dataFiles(session.canvas).map(([name, file]) => [file, fed[name]]));
      runScripts((commit) => running.load(wanted, commit, force));
    });
  });

  $effect(() => {
    const running = engine;
    if (!running) return;

    const timer = setInterval(() => {
      const at = Date.now() / 1000;
      if (running.due(at)) runScripts((commit) => running.tick(at, commit), 'script:tick');
    }, TICK_MS);

    return () => clearInterval(timer);
  });

  // A slider's drag is one undo step, not every value it passed through.
  const act = (script: string, title: string, action: number, value: Value): void =>
    runScripts((commit) => engine?.act(script, title, action, value, commit), `panel:${script}:${title}:${action}`);

  function clickNode(id: string): void {
    if (engine?.handles(id)) runScripts((commit) => engine?.fire(id, commit));
  }

  const selectedNodeIds = $derived(new Set(nodes.filter((node) => node.selected).map((node) => node.id)));
  const selectedEdgeIds = $derived(edges.filter((edge) => edge.selected).map((edge) => edge.id));

  const target: Target | null = $derived.by(() => {
    if (selectedNodeIds.size === 1 && selectedEdgeIds.length === 0) {
      const node = session.canvas.nodes.find((candidate) => selectedNodeIds.has(candidate.id));

      return node ? { kind: 'node', node } : null;
    }

    if (selectedNodeIds.size === 0 && selectedEdgeIds.length === 1) {
      const edge = session.canvas.edges.find((candidate) => candidate.id === selectedEdgeIds[0]);

      return edge ? { kind: 'edge', edge } : null;
    }

    return null;
  });

  function currentRects(): Map<string, Rect> {
    const rects = new Map<string, Rect>();

    for (const node of nodes) {
      const internal = flow.getInternalNode(node.id);
      if (internal) rects.set(node.id, absoluteRect(internal));
    }

    return rects;
  }

  function commitGeometry(rects: Map<string, Rect> = currentRects()): void {
    dropTargetId = null;
    leavingId = null;
    applyAndFade((canvas) => placeNodes(canvas, rects));
  }

  // A group the edit leaves empty fades, then goes in the same undo step as the edit.
  function applyAndFade(edit: (canvas: Canvas) => Canvas): void {
    const before = session.canvas.nodes;
    const key = `emptying:${Date.now()}`;
    session.apply(edit, key);

    const ids = emptiedGroups(before, session.canvas.nodes);
    if (ids.length === 0) return;

    fading = new Set([...fading, ...ids]);
    const timer = setTimeout(() => {
      fadeTimers.delete(timer);
      fading = new Set([...fading].filter((id) => !ids.includes(id)));

      // An undo or a drop back in during the fade fills the group again, and it stays.
      const holding = new Set(enclosingGroups(session.canvas.nodes).values());
      const empty = ids.filter((id) => !holding.has(id) && session.canvas.nodes.some((node) => node.id === id));
      if (empty.length > 0) session.apply((canvas) => removeElements(canvas, new Set(empty), new Set()), key);
      session.settle();
    }, FADE_MS);
    fadeTimers.add(timer);
  }

  const fadeTimers = new Set<ReturnType<typeof setTimeout>>();
  $effect(() => () => fadeTimers.forEach(clearTimeout));

  function startResize(id: string): void {
    const group = session.canvas.nodes.find((node) => node.id === id && node.type === 'group');
    if (!group) return;

    const inside = withDescendants(session.canvas.nodes, new Set([id]));
    scaling = { from: group, inside: session.canvas.nodes.filter((node) => node.id !== id && inside.has(node.id)), key: `resize:${id}:${Date.now()}` };
  }

  // Into the document as it goes, one undo step: the flow redraws the children from there, so nothing fights the resizer.
  function resize(id: string, size: Rect): void {
    const internal = flow.getInternalNode(id);
    if (!scaling || !internal) return;

    // The resizer reports against the group's parent; the document is absolute.
    const parent = { x: internal.internals.positionAbsolute.x - internal.position.x, y: internal.internals.positionAbsolute.y - internal.position.y };
    const to = { ...size, x: parent.x + size.x, y: parent.y + size.y };
    const landed = scaledInside(scaling.inside, scaling.from, to);
    landed.set(id, to);
    session.apply((canvas) => placeNodes(canvas, landed), scaling.key);
  }

  function endResize(): void {
    // A node resized past its group's edge has not left it the way a drag does, so nothing fades.
    if (!scaling) return session.apply((canvas) => placeNodes(canvas, currentRects()));

    scaling = null;
    session.settle();
  }

  function startDrag(dragged: readonly FlowNode[]): void {
    const lead = dragged[0] && flow.getInternalNode(dragged[0].id);
    const rect = lead ? absoluteRect(lead) : { x: 0, y: 0, width: 0, height: 0 };

    dragStart = {
      positions: new Map(dragged.map((node) => [node.id, node.position])),
      center: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      axis: null,
    };
  }

  // Held Shift locks a drag to the axis it first moved along; this is the move it takes back.
  function offAxis(dragged: readonly FlowNode[]): { x: number; y: number } | null {
    const lead = dragged[0];
    const from = lead && dragStart?.positions.get(lead.id);
    if (!shift || !dragStart || !from) return null;

    const dx = lead.position.x - from.x;
    const dy = lead.position.y - from.y;
    if (!dragStart.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= AXIS_LOCK_PX) dragStart.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';

    if (dragStart.axis === 'x') return { x: 0, y: dy };
    if (dragStart.axis === 'y') return { x: dx, y: 0 };

    return { x: dx, y: dy };
  }

  function showGuide(locked: boolean): void {
    const axis = dragStart?.axis;
    if (!locked || !axis || !dragStart) return void (guide = null);

    const at = flow.flowToScreenPosition(dragStart.center);
    guide = axis === 'x' ? { horizontal: true, at: at.y } : { horizontal: false, at: at.x };
  }

  function drag(dragged: readonly FlowNode[]): void {
    const back = offAxis(dragged);
    showGuide(back !== null);

    if (back) {
      const at = new Map(dragged.map((node) => [node.id, node.position]));
      // Svelte Flow lands the drag's own positions in a microtask, so the lock goes in after them.
      queueMicrotask(() => {
        nodes = nodes.map((node) => {
          const position = at.get(node.id);

          return position ? { ...node, position: { x: position.x - back.x, y: position.y - back.y } } : node;
        });
      });
    }

    showDropTarget(dragged);
  }

  function endDrag(dragged: readonly FlowNode[]): void {
    const back = offAxis(dragged);
    dragStart = null;
    guide = null;
    if (!back) return commitGeometry();

    queueMicrotask(() => {
      const rects = currentRects();
      for (const id of withDescendants(session.canvas.nodes, new Set(dragged.map((node) => node.id)))) {
        const rect = rects.get(id);
        if (rect) rects.set(id, { ...rect, x: rect.x - back.x, y: rect.y - back.y });
      }

      commitGeometry(rects);
      nodes = toFlowNodes(session.canvas, nodes);
    });
  }

  function showDropTarget(dragged: readonly FlowNode[]): void {
    const rects = currentRects();
    const placed = session.canvas.nodes.map((node) => ({ ...node, ...rects.get(node.id) }));

    const ids = new Set(dragged.map((node) => node.id));
    dropTargetId = joiningGroup(placed, ids, committedParents);

    leavingId = dropTargetId === null ? leavingGroup(placed, ids, committedParents) : null;
  }

  provideBoard({
    get root() {
      return root;
    },
    get theme() {
      return theme;
    },
    get vars() {
      return vars;
    },
    get freshNodeId() {
      return freshNodeId;
    },
    get dropTargetId() {
      return dropTargetId;
    },
    get labelling() {
      return labelling;
    },
    get leavingId() {
      return leavingId;
    },
    get fading() {
      return fading;
    },
    get readOnly() {
      return readOnly;
    },
    get shift() {
      return shift;
    },
    layer,
    setNodeText: (id, text) => session.apply((canvas) => setNodeText(canvas, id, text)),
    setGroupLabel: (id, label) => session.apply((canvas) => setGroupLabel(canvas, id, label)),
    editLabel: (id) => (labelling = id),
    setEdgeLabel: (id, label) => session.apply((canvas) => setEdgeLabel(canvas, id, label)),
    commitGeometry: () => commitGeometry(),
    startResize,
    resize,
    endResize,
    openBoard: (id) => onopenboard(id),
  });

  const withNode = (canvas: Canvas, node: Omit<CanvasNode, 'id'>): Added => {
    const id = freshId(canvas);

    return { canvas: addNode(canvas, { ...node, id } as CanvasNode), ids: [id] };
  };

  function createNode(node: Omit<CanvasNode, 'id'>): string {
    const { canvas, ids } = withNode(session.canvas, node);
    session.apply(() => canvas);

    return ids[0];
  }

  const centredAt = (center: { x: number; y: number }, size: { width: number; height: number }): Rect => ({
    x: Math.round(center.x - size.width / 2),
    y: Math.round(center.y - size.height / 2),
    ...size,
  });

  function createTextNode(rect: Rect): void {
    freshNodeId = createNode({ type: 'text', text: '', ...rect });
  }

  const toFlow = (screen: { x: number; y: number }): { x: number; y: number } => flow.screenToFlowPosition(screen);

  const viewportCenter = (): { x: number; y: number } => toFlow({ x: window.innerWidth / 2, y: window.innerHeight / 2 });

  function boundsOf(ids: ReadonlySet<string>): Rect | null {
    const rects = [...ids].map((id) => flow.getInternalNode(id)).filter((node) => node !== undefined).map(absoluteRect);
    if (rects.length === 0) return null;

    const { x, y, width, height } = enclosing(rects);

    return { x: x - GROUP_PADDING, y: y - GROUP_PADDING, width: width + GROUP_PADDING * 2, height: height + GROUP_PADDING * 2 };
  }

  function createGroup(ids: ReadonlySet<string>, at: { x: number; y: number } = viewportCenter()): void {
    const rect = boundsOf(ids) ?? centredAt(at, NEW_GROUP_SIZE);

    labelling = createNode({
      type: 'group',
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    });
  }

  function connect(connection: Connection): void {
    if (connection.source === connection.target) return;

    const id = freshId(session.canvas);
    const fromSide = (connection.sourceHandle ?? undefined) as Side | undefined;
    const toSide = (connection.targetHandle ?? undefined) as Side | undefined;
    session.apply((canvas) => {
      const added = addEdge(canvas, { id, fromNode: connection.source, fromSide, toNode: connection.target, toSide });

      return spreadSide(spreadSide(added, connection.source, fromSide), connection.target, toSide);
    });
  }

  function remove({ nodes: removedNodes, edges: removedEdges }: { nodes: FlowNode[]; edges: FlowEdge[] }): void {
    const chosen = new Set(removedNodes.map((node) => node.id));
    const edgeIds = new Set(removedEdges.map((edge) => edge.id));

    applyAndFade((canvas) => removeElements(canvas, withDescendants(canvas.nodes, chosen), edgeIds));
  }

  // Applied, then picked up: what a paste or a duplicate adds is what is selected after.
  function addAndSelect(add: (canvas: Canvas) => Added): void {
    const added = add(session.canvas);
    if (added.ids.length === 0) return;

    reselect = new Set(added.ids);
    session.apply(() => added.canvas);
  }

  const pasteAt = (text: string, screen: { x: number; y: number }): void =>
    addAndSelect((canvas) => pasteNodes(canvas, text, toFlow(screen)));

  async function copyToClipboard(text: string): Promise<void> {
    await navigator.clipboard.writeText(text).catch((error: Error) => notify(`clipboard: ${error.message}`));
  }

  function enclosing(rects: readonly Rect[]): Rect {
    const left = Math.min(...rects.map((rect) => rect.x));
    const top = Math.min(...rects.map((rect) => rect.y));
    const right = Math.max(...rects.map((rect) => rect.x + rect.width));
    const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));

    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  // None given frames the whole board. From the document, so a node added in the same write counts.
  function frame(ids: readonly string[], ms: number, padding: `${number}%` = FOCUS_PADDING): void {
    const chosen = session.canvas.nodes
      .filter((node) => ids.length === 0 || ids.includes(node.id))
      .map((node) => {
        // Drawn where a landed tween holds it, or where a slide is taking it.
        const at = { ...layer.get(node.id), ...layer.destination(node.id) };

        return { ...node, x: at.x ?? node.x, y: at.y ?? node.y };
      });
    if (chosen.length === 0) return;

    const view = getViewportForBounds(enclosing(chosen), window.innerWidth, window.innerHeight, MIN_ZOOM, FOCUS_MAX_ZOOM, padding);
    void flow.setViewport(view, { duration: ms });
  }

  const focusOn = (ids: ReadonlySet<string>): void => frame([...ids], FOCUS_MS);

  // Wide enough to cover the window at the furthest zoom out, wherever the board is panned.
  const veil = $derived.by(() => {
    if (!search || search.matches.size === 0) return null;

    const reach = Math.max(window.innerWidth, window.innerHeight) / MIN_ZOOM;
    const all = session.canvas.nodes.length > 0 ? enclosing(session.canvas.nodes) : { x: 0, y: 0, width: 0, height: 0 };

    return { x: all.x - reach, y: all.y - reach, width: all.width + reach * 2, height: all.height + reach * 2 };
  });

  const matchedGroups = $derived(veil ? session.canvas.nodes.filter((node) => node.type === 'group' && search?.matches.has(node.id)) : []);

  // As a CSS variable, not state: chrome drawn on the board divides by it to keep its size on screen.
  let canvasElement: HTMLDivElement;
  const trackZoom = (zoom: number): void => canvasElement.style.setProperty('--zoom', String(zoom));

  function showFound(id: string | null, matches: readonly string[]): void {
    if (!search) return;

    search.matches = new Set(matches);
    if (id === search.found) return;

    search.found = id;
    if (id) frame([id], FOCUS_MS, MATCH_PADDING);
  }

  // svelte-flow 2.0's own zoomIn holds a stale store and never moves; setZoom reads the live one.
  const zoomBy = (factor: number): void => void flow.setZoom(flow.getViewport().zoom * factor, { duration: VIEW_MS });

  const selectAll = (): void => {
    nodes = nodes.map((node) => ({ ...node, selected: true }));
  };

  // Core's style with neither fill nor outline; a theme without it gets the same from a key a style pick clears.
  const UNFRAMED = 'transparent';

  async function upload(file: File, screen: { x: number; y: number }): Promise<void> {
    try {
      const path = await uploadFile(root, file);

      // A font is the board's, not a node's: it joins the library and takes the primary text.
      if (isFontFile(path)) {
        session.apply((canvas) => setFonts(canvas, withFont(withFontAdded(themePanel(canvas).fonts, path), 0, path)));

        return;
      }

      const size = fitted(await imageSize(file));
      const unframed = theme.styles.some((style) => style.name === UNFRAMED) ? { style: UNFRAMED } : { outlineColorOpacity: 0 };
      createNode({ type: 'file', file: path, ...unframed, ...centredAt(toFlow(screen), size) });
    } catch (error) {
      notify((error as Error).message);
    }
  }

  const uploadAll = (files: File[], screen: { x: number; y: number }): void => {
    for (const file of files) void upload(file, screen);
  };

  async function makeInnerBoard(name: string, at: { x: number; y: number }): Promise<boolean> {
    try {
      const id = await createInnerBoard(root, session.id, name);
      createNode({ type: 'text', text: doorText(name, id), ...centredAt(at, DOOR_SIZE) });

      return true;
    } catch (error) {
      notify((error as Error).message);

      return false;
    }
  }

  function nodeMenu(event: MouseEvent, id: string): void {
    event.preventDefault();

    const isGroup = session.canvas.nodes.some((node) => node.id === id && node.type === 'group');
    const chosen = selectedNodeIds.has(id) ? selectedNodeIds : new Set([id]);
    const items: MenuItem[] = [
      ...(readOnly ? [] : [{ label: 'group', run: () => createGroup(chosen) }]),
      ...(readOnly || !isGroup
        ? []
        : [
            { label: 'rename', run: () => (labelling = id) },
            { label: 'ungroup', run: () => session.apply((canvas) => removeElements(canvas, new Set([id]), new Set())) },
          ]),
      { label: 'copy', run: () => void copyToClipboard(copyNodes(session.canvas, new Set([id]))) },
      ...(readOnly ? [] : [{ label: 'duplicate', run: () => addAndSelect((canvas) => duplicateNodes(canvas, new Set([id]))) }]),
      { label: 'focus', run: () => focusOn(new Set([id])) },
      { label: 'copy node id', run: () => void copyToClipboard(id) },
    ];
    if (!readOnly && committedParents.has(id)) items.push({ label: 'remove from group', run: () => applyAndFade((canvas) => ungroup(canvas, id)) });

    menu = { x: event.clientX, y: event.clientY, items };
  }

  function paneMenu(event: MouseEvent): void {
    event.preventDefault();

    const screen = { x: event.clientX, y: event.clientY };
    const at = toFlow(screen);

    if (readOnly) return void (menu = { ...screen, items: [{ label: 'select all', run: selectAll }] });

    menu = {
      ...screen,
      items: [
        { label: 'new node', run: () => createTextNode(centredAt(at, NEW_NODE_SIZE)) },
        { label: 'new group', run: () => createGroup(new Set(), at) },
        { label: 'new board', run: () => (draft = { ...screen, at }) },
        {
          label: 'paste',
          run: () =>
            void navigator.clipboard
              .readText()
              .then((text) => pasteAt(text, screen))
              .catch((error: Error) => notify(`clipboard: ${error.message}`)),
        },
        { label: 'select all', run: selectAll },
        { label: panel === 'theme' ? 'close theme' : 'open theme', run: () => (panel = panel === 'theme' ? null : 'theme') },
      ],
    };
  }

  const isPane = (target: EventTarget | null): boolean =>
    target instanceof Element && target.classList.contains('svelte-flow__pane');

  function createOnPaneDoubleClick(event: MouseEvent): void {
    if (!readOnly && isPane(event.target)) createTextNode(centredAt(toFlow({ x: event.clientX, y: event.clientY }), NEW_NODE_SIZE));
  }

  const watchKeys = (event: KeyboardEvent): void => {
    drawing = event.metaKey || event.ctrlKey;
    shift = event.shiftKey;
  };

  function startSweep(event: PointerEvent): void {
    if (readOnly || !(event.metaKey || event.ctrlKey) || event.button !== 0 || !isPane(event.target)) return;

    const at = { x: event.clientX, y: event.clientY };
    sweep = { from: at, to: at };
  }

  function track(event: PointerEvent): void {
    pointer = { x: event.clientX, y: event.clientY };
    if (sweep) sweep = { ...sweep, to: pointer };
  }

  function endSweep(): void {
    if (!sweep) return;

    const { from, to } = sweep;
    sweep = null;

    if (Math.abs(to.x - from.x) < SWEEP_MIN_PX || Math.abs(to.y - from.y) < SWEEP_MIN_PX) {
      return createTextNode(centredAt(toFlow(from), NEW_NODE_SIZE));
    }

    const [a, b] = [toFlow(from), toFlow(to)];
    createTextNode({
      x: Math.round(Math.min(a.x, b.x)),
      y: Math.round(Math.min(a.y, b.y)),
      width: Math.round(Math.abs(b.x - a.x)),
      height: Math.round(Math.abs(b.y - a.y)),
    });
  }

  const isTyping = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  function shortcut(event: KeyboardEvent): boolean {
    const key = event.key.toLowerCase();
    const command = event.metaKey || event.ctrlKey;
    const chosen = selectedNodeIds;

    if (command && key === 'c' && chosen.size > 0) void copyToClipboard(copyNodes(session.canvas, chosen));
    else if (command && key === 'a') selectAll();
    else if (command && key === 'f') search = { summons: (search?.summons ?? 0) + 1, redraws: search?.redraws ?? 0, found: search?.found ?? null, matches: search?.matches ?? new Set() };
    else if (!command && key === 'f') focusOn(chosen);
    else if (!command && (key === '=' || key === '+')) zoomBy(ZOOM_STEP);
    else if (!command && key === '-') zoomBy(1 / ZOOM_STEP);
    else if (readOnly) return false;
    else if (command && key === 'z' && event.shiftKey) session.redo();
    else if (command && key === 'z') session.undo();
    else if (command && key === 'y') session.redo();
    else if (command && key === 'd' && chosen.size > 0) addAndSelect((canvas) => duplicateNodes(canvas, chosen));
    else if (command && key === 'g' && chosen.size > 0) createGroup(chosen);
    else if (!command && ARROWS[event.key] && chosen.size > 0) {
      const step = event.shiftKey ? NUDGE.far : NUDGE.step;
      const [dx, dy] = ARROWS[event.key];
      session.apply((canvas) => nudgeNodes(canvas, chosen, dx * step, dy * step), 'nudge');
    } else return false;

    return true;
  }

  function keys(event: KeyboardEvent): void {
    watchKeys(event);
    if (!isTyping(event.target) && shortcut(event)) event.preventDefault();
  }

  // The tab's own paste event is the only way to read a pasted image.
  function paste(event: ClipboardEvent): void {
    if (readOnly || isTyping(event.target) || !event.clipboardData) return;

    const files = [...event.clipboardData.files];
    const text = event.clipboardData.getData('text/plain');

    if (files.length > 0) uploadAll(files, pointer);
    else if (text) pasteAt(text, pointer);
    else return;

    event.preventDefault();
  }

  function dropFiles(event: DragEvent): void {
    event.preventDefault();
    if (readOnly) return;

    uploadAll([...(event.dataTransfer?.files ?? [])], { x: event.clientX, y: event.clientY });
  }
</script>

<svelte:window onkeydown={keys} onpaste={paste} onpointermove={track} onpointerup={endSweep} onblur={() => (drawing = shift = false)} onkeyup={(event) => {
    watchKeys(event);
    if (event.key.startsWith('Arrow')) session.settle();
  }} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={canvasElement}
  class="canvas"
  class:drawing
  class:read-only={readOnly}
  ondblclick={createOnPaneDoubleClick}
  onpointerdown={startSweep}
  ondragover={(event) => event.preventDefault()}
  ondrop={dropFiles}
>
  <SvelteFlow
    bind:nodes
    bind:edges
    {nodeTypes}
    {edgeTypes}
    connectionMode={ConnectionMode.Loose}
    deleteKey={readOnly ? null : ['Backspace', 'Delete']}
    zoomOnDoubleClick={false}
    panOnDrag={drawing ? [MIDDLE_BUTTON] : true}
    elevateNodesOnSelect={false}
    nodesConnectable={!readOnly}
    nodesDraggable={!readOnly}
    nodeDragThreshold={5}
    multiSelectionKey={['Shift', MULTI_SELECT]}
    disableKeyboardA11y
    nodesFocusable={false}
    onlyRenderVisibleElements
    minZoom={MIN_ZOOM}
    maxZoom={8}
    fitView
    forceColorMode="dark"
    proOptions={{ hideAttribution: true }}
    onnodedragstart={({ nodes: dragged }) => startDrag(dragged)}
    onselectiondragstart={(_, dragged) => startDrag(dragged)}
    onnodedrag={({ nodes: dragged }) => drag(dragged)}
    onselectiondrag={(_, dragged) => drag(dragged)}
    onnodedragstop={({ nodes: dragged }) => endDrag(dragged)}
    onselectiondragstop={(_, dragged) => endDrag(dragged)}
    onconnect={connect}
    ondelete={remove}
    onnodeclick={({ node }) => clickNode(node.id)}
    onnodecontextmenu={({ event, node }) => nodeMenu(event, node.id)}
    onpanecontextmenu={({ event }) => paneMenu(event)}
    onmove={(_, viewport) => trackZoom(viewport.zoom)}
    onmoveend={(_, viewport) => {
      trackZoom(viewport.zoom);
      if (search) search.redraws++;
    }}
  >
    <Background bgColor="var(--slot-0)" patternColor="var(--slot-2)" />
    <ViewportPortal target="front">
      {#if veil}
        <div
          class="veil"
          style:left="{veil.x}px"
          style:top="{veil.y}px"
          style:width="{veil.width}px"
          style:height="{veil.height}px"
          style:z-index={MATCH_LIFT - 1}
          transition:fade={{ duration: 200 }}
        ></div>
      {/if}
      {#each matchedGroups as group (group.id)}
        <div
          class="group-hit"
          class:current={search?.found === group.id}
          style:left="{group.x}px"
          style:top="{group.y}px"
          style:width="{group.width}px"
          style:height="{group.height}px"
          style:z-index={MATCH_LIFT}
        ></div>
      {/each}
    </ViewportPortal>
  </SvelteFlow>
  <Toolbar {root} {session} {path} {agents} {onopenboard} {onboards} {ondownload} {onimport} {oncopy} {naming} {onnamed} />
  {#if !readOnly}
    <Palette bind:panel />
  {/if}
  {#if target && !readOnly}
    <ShapePanel {session} {theme} {target} />
  {:else if selectedNodeIds.size > 1 && !readOnly}
    <SelectionPanel {session} {theme} ids={selectedNodeIds} />
  {/if}
  <ScriptPanels panels={scriptPanels} {vars} onact={act} onsettle={() => session.settle()} />
  {#if panel === 'theme'}
    <ThemePanel {session} node={target?.kind === 'node' ? target.node : undefined} />
  {:else if panel === 'scripts'}
    <ScriptPanel {session} {engine} errors={scriptErrors} onclose={() => (panel = null)} />
  {/if}
  {#if guide}
    <div class="guide" class:horizontal={guide.horizontal} style:top={guide.horizontal ? `${guide.at}px` : undefined} style:left={guide.horizontal ? undefined : `${guide.at}px`}></div>
  {/if}
  {#if search}
    <SearchBar nodes={session.canvas.nodes} {vars} redraws={search.redraws} summons={search.summons} onfound={showFound} onclose={() => (search = null)} />
  {/if}
  {#if sweep}
    <div
      class="sweep"
      style:left="{Math.min(sweep.from.x, sweep.to.x)}px"
      style:top="{Math.min(sweep.from.y, sweep.to.y)}px"
      style:width="{Math.abs(sweep.to.x - sweep.from.x)}px"
      style:height="{Math.abs(sweep.to.y - sweep.from.y)}px"
    ></div>
  {/if}
</div>

{#if menu}
  <ContextMenu {...menu} onclose={() => (menu = null)} />
{/if}
{#if draft}
  {@const at = draft.at}
  <NamePrompt x={draft.x} y={draft.y} hint="Name the inner board" onname={(name) => makeInnerBoard(name, at)} onclose={() => (draft = null)} />
{/if}

<style>
  .canvas {
    position: absolute;
    inset: 0;
  }
  .canvas.read-only :global(.svelte-flow__handle) {
    display: none;
  }
  .canvas.drawing :global(.svelte-flow__pane) {
    cursor: crosshair;
  }
  .canvas :global(.svelte-flow__node-group) {
    padding: 0;
    border: none;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }
  .canvas :global(.svelte-flow__node) {
    font-size: 14px;
  }
  .canvas :global(.svelte-flow__handle) {
    width: 10px;
    height: 10px;
    background: var(--slot-1);
    border: 2px solid var(--slot-0);
    opacity: 0;
    pointer-events: none;
  }
  /* Drag from an anchor to connect: shown on hover and selection. */
  .canvas :global(.svelte-flow__node:hover .svelte-flow__handle),
  .canvas :global(.svelte-flow__node.selected .svelte-flow__handle) {
    opacity: 1;
    pointer-events: all;
  }
  .guide {
    position: fixed;
    z-index: 13;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--guide);
    pointer-events: none;
  }
  .guide.horizontal {
    right: 0;
    bottom: auto;
    left: 0;
    width: auto;
    height: 1px;
  }
  .veil {
    position: absolute;
    background: color-mix(in srgb, var(--bg) 75%, transparent);
    pointer-events: none;
  }
  .group-hit {
    position: absolute;
    box-sizing: border-box;
    border: calc(1px / var(--zoom, 1)) solid var(--accent);
    border-radius: var(--radius);
    pointer-events: none;
  }
  .group-hit.current {
    border-width: calc(2px / var(--zoom, 1));
  }
  /* Divided by the zoom, so the current match stays ringed when the board is zoomed far out. */
  .canvas :global(.svelte-flow__node.found) {
    outline: calc(2px / var(--zoom, 1)) solid var(--accent);
    outline-offset: calc(var(--space-1) / var(--zoom, 1));
    border-radius: var(--radius-s);
  }
  .canvas :global(.svelte-flow__node.fading) {
    opacity: 0;
    transition: opacity var(--slow) var(--ease);
  }
  .sweep {
    position: fixed;
    z-index: 13;
    border: 1px dashed var(--slot-1);
    pointer-events: none;
  }
</style>
