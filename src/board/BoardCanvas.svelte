<script lang="ts">
  import { untrack } from 'svelte';
  import {
    SvelteFlow,
    Background,
    ConnectionMode,
    useSvelteFlow,
    type Connection,
    type EdgeTypes,
    type NodeTypes,
  } from '@xyflow/svelte';
  import type { CanvasNode, Rect, Side } from '../canvas/types.ts';
  import { addEdge, addNode, placeNodes, removeElements, setEdgeLabel, setGroupLabel, setNodeText } from '../canvas/edits.ts';
  import { enclosingGroups, joiningGroup, withDescendants } from '../canvas/groups.ts';
  import { freshId } from '../core.ts';
  import { provideBoard } from './context.ts';
  import { absoluteRect, toFlowEdges, toFlowNodes, type FlowEdge, type FlowNode } from './mapping.ts';
  import type { BoardSession } from './session.svelte.ts';
  import type { BoardTheme } from './theme.ts';
  import TextNode from './nodes/TextNode.svelte';
  import FileNode from './nodes/FileNode.svelte';
  import LinkNode from './nodes/LinkNode.svelte';
  import GroupNode from './nodes/GroupNode.svelte';
  import CanvasEdge from './edges/CanvasEdge.svelte';
  import Toolbar from './Toolbar.svelte';

  interface Props {
    root: FileSystemDirectoryHandle;
    session: BoardSession;
    theme: BoardTheme;
    vars: Record<string, unknown>;
    onclose: () => void;
    onopenboard: (id: string) => void;
  }

  let { root, session, theme, vars, onclose, onopenboard }: Props = $props();

  const nodeTypes: NodeTypes = { text: TextNode, file: FileNode, link: LinkNode, group: GroupNode };
  const edgeTypes: EdgeTypes = { canvas: CanvasEdge };
  const NEW_NODE_SIZE = { width: 250, height: 60 };
  const NEW_GROUP_SIZE = { width: 400, height: 300 };
  const GROUP_PADDING = 40;

  const flow = useSvelteFlow();
  let nodes: FlowNode[] = $state.raw(toFlowNodes(untrack(() => session.canvas), []));
  let edges: FlowEdge[] = $state.raw(toFlowEdges(untrack(() => session.canvas), untrack(() => theme.colors.length), []));
  let freshNodeId: string | null = $state(null);
  let dropTargetId: string | null = $state(null);
  const committedParents = $derived(enclosingGroups(session.canvas.nodes));

  $effect(() => {
    const canvas = session.canvas;
    const slotCount = theme.colors.length;

    nodes = toFlowNodes(canvas, untrack(() => nodes));
    edges = toFlowEdges(canvas, slotCount, untrack(() => edges));
  });

  function currentRects(): Map<string, Rect> {
    const rects = new Map<string, Rect>();

    for (const node of nodes) {
      const internal = flow.getInternalNode(node.id);
      if (internal) rects.set(node.id, absoluteRect(internal));
    }

    return rects;
  }

  function commitGeometry(): void {
    dropTargetId = null;

    const rects = currentRects();
    session.apply((canvas) => placeNodes(canvas, rects));
  }

  function showDropTarget(dragged: readonly FlowNode[]): void {
    const rects = currentRects();
    const placed = session.canvas.nodes.map((node) => ({ ...node, ...rects.get(node.id) }));

    dropTargetId = joiningGroup(placed, new Set(dragged.map((node) => node.id)), committedParents);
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
    setNodeText: (id, text) => session.apply((canvas) => setNodeText(canvas, id, text)),
    setGroupLabel: (id, label) => session.apply((canvas) => setGroupLabel(canvas, id, label)),
    setEdgeLabel: (id, label) => session.apply((canvas) => setEdgeLabel(canvas, id, label)),
    commitGeometry,
    openBoard: (id) => onopenboard(id),
  });

  function createNode(node: Omit<CanvasNode, 'id'>): string {
    const id = freshId(session.canvas);
    session.apply((canvas) => addNode(canvas, { ...node, id } as CanvasNode));

    return id;
  }

  function createNodeAt(center: { x: number; y: number }): void {
    freshNodeId = createNode({
      type: 'text',
      text: '',
      x: Math.round(center.x - NEW_NODE_SIZE.width / 2),
      y: Math.round(center.y - NEW_NODE_SIZE.height / 2),
      ...NEW_NODE_SIZE,
    });
  }

  const viewportCenter = (): { x: number; y: number } =>
    flow.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });

  function boundsOfSelection(): Rect | null {
    const rects = nodes.filter((node) => node.selected).map((node) => flow.getInternalNode(node.id)).filter((node) => node !== undefined).map(absoluteRect);
    if (rects.length === 0) return null;

    const left = Math.min(...rects.map((rect) => rect.x));
    const top = Math.min(...rects.map((rect) => rect.y));
    const right = Math.max(...rects.map((rect) => rect.x + rect.width));
    const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));

    return {
      x: left - GROUP_PADDING,
      y: top - GROUP_PADDING,
      width: right - left + GROUP_PADDING * 2,
      height: bottom - top + GROUP_PADDING * 2,
    };
  }

  function createGroup(): void {
    const center = viewportCenter();
    const rect = boundsOfSelection() ?? {
      x: center.x - NEW_GROUP_SIZE.width / 2,
      y: center.y - NEW_GROUP_SIZE.height / 2,
      ...NEW_GROUP_SIZE,
    };

    createNode({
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
    session.apply((canvas) =>
      addEdge(canvas, {
        id,
        fromNode: connection.source,
        fromSide: (connection.sourceHandle ?? undefined) as Side | undefined,
        toNode: connection.target,
        toSide: (connection.targetHandle ?? undefined) as Side | undefined,
      }),
    );
  }

  function remove({ nodes: removedNodes, edges: removedEdges }: { nodes: FlowNode[]; edges: FlowEdge[] }): void {
    const chosen = new Set(removedNodes.map((node) => node.id));
    const edgeIds = new Set(removedEdges.map((edge) => edge.id));

    session.apply((canvas) => removeElements(canvas, withDescendants(canvas.nodes, chosen), edgeIds));
  }

  function createOnPaneDoubleClick(event: MouseEvent): void {
    if (!(event.target instanceof Element) || !event.target.classList.contains('svelte-flow__pane')) return;

    createNodeAt(flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  }

  const isTyping = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

  function undoRedoKeys(event: KeyboardEvent): void {
    if (!(event.metaKey || event.ctrlKey) || isTyping(event.target)) return;

    const key = event.key.toLowerCase();

    if (key === 'z' && event.shiftKey) session.redo();
    else if (key === 'z') session.undo();
    else if (key === 'y') session.redo();
    else return;

    event.preventDefault();
  }
</script>

<svelte:window onkeydown={undoRedoKeys} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="canvas" ondblclick={createOnPaneDoubleClick}>
  <SvelteFlow
    bind:nodes
    bind:edges
    {nodeTypes}
    {edgeTypes}
    connectionMode={ConnectionMode.Loose}
    deleteKey={['Backspace', 'Delete']}
    zoomOnDoubleClick={false}
    onlyRenderVisibleElements
    minZoom={0.05}
    maxZoom={8}
    fitView
    forceColorMode="dark"
    proOptions={{ hideAttribution: true }}
    onnodedrag={({ nodes: dragged }) => showDropTarget(dragged)}
    onselectiondrag={(_, dragged) => showDropTarget(dragged)}
    onnodedragstop={commitGeometry}
    onselectiondragstop={commitGeometry}
    onconnect={connect}
    ondelete={remove}
  >
    <Background bgColor="var(--slot-0)" patternColor="var(--slot-2)" />
  </SvelteFlow>
  <Toolbar
    {session}
    {onclose}
    onaddnode={() => createNodeAt(viewportCenter())}
    onaddgroup={createGroup}
  />
</div>

<style>
  .canvas {
    position: absolute;
    inset: 0;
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
  }
  .canvas :global(.svelte-flow__node:hover .svelte-flow__handle),
  .canvas :global(.svelte-flow__node.selected .svelte-flow__handle) {
    opacity: 1;
  }
</style>
