import {
  Background,
  BackgroundVariant,
  ConnectionLineType,
  ControlButton,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  useViewport,
  ViewportPortal,
  type FinalConnectionState,
  type OnNodeDrag,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NodeKind } from '../engine/types';
import { edgeTypes } from '../edges/Edges';
import { nodeTypes, SIZES } from '../nodes/Nodes';
import { colorHex, useApp, type FEdge, type FNode } from '../store';
import { openDiagram, saveDiagram } from '../fileio';
import { useUi } from '../ui';
import { ContextMenu, type MenuEntry } from './ContextMenu';
import { Icon } from './Icons';
import { ALIGN, SPREAD } from './Inspector';
import { RunBar } from './RunBar';
import { BUILTIN_TEMPLATES, loadUserTemplates } from '../templates';

function Markers() {
  const colors = useApp((s) => s.colors);
  const marker = (id: string, fill: string, hollow = false) => (
    <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" style={{ fill: hollow ? 'var(--canvas)' : fill, stroke: fill, strokeWidth: hollow ? 1.5 : 0 }} />
    </marker>
  );
  return (
    <svg style={{ position: 'absolute', width: 0, height: 0 }}>
      <defs>
        {marker('arr-none', 'var(--edge)')}
        {colors.map((c) => marker(`arr-${c.name}`, colorHex(colors, c.name)))}
        {marker('arr-state', 'var(--state)')}
        {marker('arr-activator', 'var(--state)', true)}
      </defs>
    </svg>
  );
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}

/** Which kind of connection a drag from a node creates. Lives on the canvas, next to where connections are drawn. */
function ConnectSwitch() {
  const kind = useApp((s) => s.connectKind);
  const setKind = useApp((s) => s.setConnectKind);
  return (
    <div className="connect-switch seg" role="group" aria-label="Connection type for new connections">
      <button className={kind === 'resource' ? 'on' : ''} aria-pressed={kind === 'resource'} onClick={() => setKind('resource')} title="Drag from a node to create a resource connection (R)">
        <Icon name="resource" /> Resource
      </button>
      <button className={kind === 'state' ? 'on state' : ''} aria-pressed={kind === 'state'} onClick={() => setKind('state')} title="Drag from a node to create a state connection (S)">
        <Icon name="state" /> State
      </button>
    </div>
  );
}

/** Current zoom; click to go back to 100%. */
function ZoomReadout() {
  const { zoom } = useViewport();
  const rf = useReactFlow();
  return (
    <ControlButton className="zoom-readout" onClick={() => rf.zoomTo(1, { duration: 200 })} title="Zoom level: click for 100%" aria-label={`Zoom ${Math.round(zoom * 100)}%, reset to 100%`}>
      {Math.round(zoom * 100)}%
    </ControlButton>
  );
}

/** A dashed line between two nodes whose centres line up, in diagram coordinates. */
interface Guide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const SNAP_DISTANCE = 6;
const ADD_HERE: NodeKind[] = ['pool', 'source', 'drain', 'converter', 'gate', 'register'];
/** Nodes offered when a connection is released on empty canvas: the ones that connection can usefully end at. */
const CONNECT_TO: Record<'resource' | 'state', NodeKind[]> = {
  resource: ['pool', 'drain', 'converter', 'gate', 'trader', 'delay', 'queue'],
  state: ['pool', 'source', 'drain', 'converter', 'gate', 'register', 'delay', 'queue', 'end'],
};

export function Canvas() {
  const nodes = useApp((s) => s.nodes);
  const edges = useApp((s) => s.edges);
  const onNodesChange = useApp((s) => s.onNodesChange);
  const onEdgesChange = useApp((s) => s.onEdgesChange);
  const onConnect = useApp((s) => s.onConnect);
  const connectKind = useApp((s) => s.connectKind);
  const running = useApp((s) => !!s.view);
  const rf = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);
  const frameDrag = useRef<Map<string, { start: { x: number; y: number }; children: Map<string, { x: number; y: number }> }>>(new Map());
  const snap = useRef<{ id: string; x: number; y: number } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[] } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  // During a run a click on an interactive node plays it; it should not also change the selection.
  const shownNodes = useMemo(
    () =>
      running
        ? nodes.map((n) => (n.type === 'mach' && n.data.activation === 'interactive' && n.data.kind !== 'register' ? { ...n, selectable: false } : n))
        : nodes,
    [nodes, running],
  );

  const onConnectEnd = useCallback((event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    if (state.isValid || !state.fromNode) return;
    const s = useApp.getState();
    const pt = 'changedTouches' in event ? event.changedTouches[0] : event;
    const under = document.elementFromPoint(pt.clientX, pt.clientY);
    const el = under?.closest<HTMLElement>('[data-edgeid]');
    if (el?.dataset.edgeid) {
      if (s.connectKind === 'state') s.connectToEdge(state.fromNode.id, el.dataset.edgeid);
      return;
    }
    // Released on empty canvas (a group's background counts): offer the node to create at that spot.
    if (!under || !wrapper.current?.querySelector('.react-flow')?.contains(under)) return;
    if (under.closest('.react-flow__panel, .react-flow__edge, .react-flow__node:not(.react-flow__node-frame)')) return;
    const from = state.fromNode.id;
    const handle = state.fromHandle?.id ?? null;
    const at = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
    const items = CONNECT_TO[s.connectKind].map((kind): MenuEntry => {
      const [w, h] = SIZES[kind] ?? [56, 56];
      const pos = { x: Math.round((at.x - w / 2) / 10) * 10, y: Math.round((at.y - h / 2) / 10) * 10 };
      return { label: `New ${kind}`, onClick: () => useApp.getState().addNodeFrom(from, handle, kind, pos) };
    });
    setMenu({ x: pt.clientX, y: pt.clientY, items });
  }, [rf]);

  const onNodeDragStart: OnNodeDrag<FNode> = useCallback((_e, _node, dragged) => {
    const s = useApp.getState();
    s.commit();
    frameDrag.current.clear();
    const draggedIds = new Set(dragged.map((n) => n.id));
    for (const f of dragged) {
      if (f.type !== 'frame') continue;
      const w = f.measured?.width ?? (f.style?.width as number) ?? 0;
      const h = f.measured?.height ?? (f.style?.height as number) ?? 0;
      const children = new Map<string, { x: number; y: number }>();
      for (const n of s.nodes) {
        if (n.id === f.id || draggedIds.has(n.id) || n.type === 'frame') continue;
        const cx = n.position.x + (n.measured?.width ?? 40) / 2;
        const cy = n.position.y + (n.measured?.height ?? 40) / 2;
        if (cx > f.position.x && cx < f.position.x + w && cy > f.position.y && cy < f.position.y + h)
          children.set(n.id, { ...n.position });
      }
      frameDrag.current.set(f.id, { start: { ...f.position }, children });
    }
  }, []);

  const onNodeDrag: OnNodeDrag<FNode> = useCallback((e, _node, dragged) => {
    // One node dragged alone snaps its centre to the centre of a node it lines up with (Alt = free).
    snap.current = null;
    let lines: Guide[] = [];
    const d = dragged[0];
    if (dragged.length === 1 && d.type === 'mach' && !e.altKey) {
      const w = d.measured?.width ?? 56;
      const h = d.measured?.height ?? 56;
      const cx = d.position.x + w / 2;
      const cy = d.position.y + h / 2;
      let bx: { delta: number; ox: number; oy: number } | null = null;
      let by: { delta: number; ox: number; oy: number } | null = null;
      for (const o of useApp.getState().nodes) {
        if (o.id === d.id || o.type !== 'mach') continue;
        const ox = o.position.x + (o.measured?.width ?? 56) / 2;
        const oy = o.position.y + (o.measured?.height ?? 56) / 2;
        const dx = ox - cx;
        const dy = oy - cy;
        if (Math.abs(dx) <= SNAP_DISTANCE && (!bx || Math.abs(dy) < Math.abs(bx.oy - cy))) bx = { delta: dx, ox, oy };
        if (Math.abs(dy) <= SNAP_DISTANCE && (!by || Math.abs(dx) < Math.abs(by.ox - cx))) by = { delta: dy, ox, oy };
      }
      if (bx || by) {
        const x = d.position.x + (bx?.delta ?? 0);
        const y = d.position.y + (by?.delta ?? 0);
        const ncx = x + w / 2;
        const ncy = y + h / 2;
        snap.current = { id: d.id, x, y };
        if (bx) lines.push({ x1: ncx, y1: Math.min(ncy, bx.oy) - 40, x2: ncx, y2: Math.max(ncy, bx.oy) + 40 });
        if (by) lines.push({ x1: Math.min(ncx, by.ox) - 40, y1: ncy, x2: Math.max(ncx, by.ox) + 40, y2: ncy });
        useApp.getState().setNodes((ns) => ns.map((n) => (n.id === d.id ? { ...n, position: { x, y } } : n)));
      }
    }
    setGuides((g) => (g.length || lines.length ? lines : g));
    if (!frameDrag.current.size) return;
    const moves = new Map<string, { x: number; y: number }>();
    for (const f of dragged) {
      const info = frameDrag.current.get(f.id);
      if (!info) continue;
      const dx = f.position.x - info.start.x;
      const dy = f.position.y - info.start.y;
      for (const [id, p] of info.children) moves.set(id, { x: p.x + dx, y: p.y + dy });
    }
    if (moves.size) useApp.getState().setNodes((ns) => ns.map((n) => (moves.has(n.id) ? { ...n, position: moves.get(n.id)! } : n)));
  }, []);

  const onNodeDragStop: OnNodeDrag<FNode> = useCallback(() => {
    // the library ends the drag on its own grid position: put the node back on the line it snapped to
    const s = snap.current;
    if (s) useApp.getState().setNodes((ns) => ns.map((n) => (n.id === s.id ? { ...n, position: { x: s.x, y: s.y } } : n)));
    snap.current = null;
    setGuides([]);
  }, []);

  // ----- right-click menus -----
  const selectionItems = useCallback((): MenuEntry[] => {
    const s = useApp.getState();
    const sel = s.nodes.filter((n) => n.selected);
    const one = sel.length === 1 ? sel[0] : null;
    const items: MenuEntry[] = [];
    if (one && one.type !== 'note' && !s.sim) items.push({ label: 'Rename', shortcut: 'F2', onClick: () => useUi.getState().setEditing(one.id) });
    items.push(
      {
        label: 'Duplicate',
        shortcut: 'Ctrl+D',
        onClick: () => {
          useApp.getState().copy();
          useApp.getState().paste();
        },
      },
      { label: 'Copy', shortcut: 'Ctrl+C', onClick: () => useApp.getState().copy() },
    );
    if (sel.length > 1) {
      items.push('sep');
      for (const [mode, , label] of ALIGN) items.push({ label, onClick: () => useApp.getState().alignSelection(mode) });
      for (const [mode, , label] of SPREAD) items.push({ label, disabled: sel.length < 3, onClick: () => useApp.getState().alignSelection(mode) });
    }
    items.push('sep', { label: sel.length > 1 ? `Delete ${sel.length} nodes` : 'Delete', shortcut: 'Del', danger: true, onClick: () => useApp.getState().deleteSelection() });
    return items;
  }, []);

  const onNodeContextMenu = useCallback(
    (e: React.MouseEvent, node: FNode) => {
      e.preventDefault();
      const s = useApp.getState();
      // right-clicking outside the selection acts on that node alone
      if (!s.nodes.find((n) => n.id === node.id)?.selected) {
        useApp.setState({
          nodes: s.nodes.map((n) => ({ ...n, selected: n.id === node.id })),
          edges: s.edges.map((x) => (x.selected ? { ...x, selected: false } : x)),
        });
      }
      setMenu({ x: e.clientX, y: e.clientY, items: selectionItems() });
    },
    [selectionItems],
  );

  const onSelectionContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, items: selectionItems() });
    },
    [selectionItems],
  );

  const onEdgeContextMenu = useCallback((e: React.MouseEvent, edge: FEdge) => {
    e.preventDefault();
    const s = useApp.getState();
    s.selectEdge(edge.id);
    const editable = edge.data?.kind === 'resource' || edge.data?.role !== 'trigger';
    const items: MenuEntry[] = [];
    if (editable && !s.sim)
      items.push({ label: edge.data?.kind === 'resource' ? 'Edit amount' : 'Edit label', shortcut: 'F2', onClick: () => useUi.getState().setEditing(edge.id) }, 'sep');
    items.push({ label: 'Delete connection', shortcut: 'Del', danger: true, onClick: () => useApp.getState().deleteSelection() });
    setMenu({ x: e.clientX, y: e.clientY, items });
  }, []);

  const onPaneContextMenu = useCallback(
    (e: React.MouseEvent | MouseEvent) => {
      e.preventDefault();
      const at = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const here = { x: Math.round(at.x / 10) * 10, y: Math.round(at.y / 10) * 10 };
      const s = useApp.getState();
      const items: MenuEntry[] = [
        { label: 'Paste here', shortcut: 'Ctrl+V', disabled: !s.clipboard, onClick: () => useApp.getState().paste(here) },
        { label: 'Select all', shortcut: 'Ctrl+A', onClick: () => useApp.getState().setNodes((ns) => ns.map((n) => ({ ...n, selected: true }))) },
        { label: 'Fit diagram in view', shortcut: 'F', onClick: () => rf.fitView({ maxZoom: 1.1, padding: 0.25, duration: 200 }) },
        'sep',
        ...ADD_HERE.map((kind): MenuEntry => {
          const [w, h] = SIZES[kind] ?? [56, 56];
          return { label: `Add ${kind} here`, onClick: () => useApp.getState().addNode(kind, { x: here.x - Math.round(w / 20) * 10, y: here.y - Math.round(h / 20) * 10 }) };
        }),
      ];
      setMenu({ x: e.clientX, y: e.clientY, items });
    },
    [rf],
  );

  const onNodeClick = useCallback((_e: React.MouseEvent, node: FNode) => {
    const s = useApp.getState();
    if (s.sim && node.type === 'mach') s.clickNode(node.id);
  }, []);

  const onNodeDoubleClick = useCallback((_e: React.MouseEvent, node: FNode) => {
    // renaming is an edit: not while a run is in progress, where a double-click is two plays
    if (!useApp.getState().sim && node.type !== 'note') useUi.getState().setEditing(node.id);
  }, []);

  // A selected connection is raised above its label, so the second click of a double-click lands on the line.
  const onEdgeDoubleClick = useCallback((_e: React.MouseEvent, edge: FEdge) => {
    const editable = edge.data?.kind === 'resource' || edge.data?.role !== 'trigger';
    if (!useApp.getState().sim && editable) useUi.getState().setEditing(edge.id);
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const pos = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const kind = e.dataTransfer.getData('application/flowcraft-node') as NodeKind;
      if (kind) {
        const [w, h] = SIZES[kind] ?? [0, 0];
        useApp.getState().addNode(kind, { x: Math.round((pos.x - w / 2) / 10) * 10, y: Math.round((pos.y - h / 2) / 10) * 10 });
        return;
      }
      const tpl = e.dataTransfer.getData('application/flowcraft-template');
      if (tpl) {
        const t = [...BUILTIN_TEMPLATES, ...loadUserTemplates()].find((x) => x.name === tpl);
        if (t) useApp.getState().insertFragment(t.nodes, t.edges, pos);
      }
    },
    [rf],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useApp.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveDiagram(e.shiftKey);
        return;
      }
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openDiagram();
        return;
      }
      if (isTyping(e)) return;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        s.redo();
      } else if (mod && e.key.toLowerCase() === 'c') s.copy();
      else if (mod && e.key.toLowerCase() === 'v') s.paste();
      else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        s.copy();
        s.paste();
      } else if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        s.setNodes((ns) => ns.map((n) => ({ ...n, selected: true })));
      } else if (!mod && e.key.toLowerCase() === 'r') s.setConnectKind('resource');
      else if (!mod && e.key.toLowerCase() === 's') s.setConnectKind('state');
      else if (e.key === ' ') {
        e.preventDefault();
        s.setPlaying(!s.playing);
      } else if (e.key === '.' || e.key === 'Enter') {
        // a focused button or menu already handles Enter itself
        if (e.key === 'Enter' && (e.target as HTMLElement).closest('button, summary, a')) return;
        s.stepSim();
      }
      else if (e.key === 'F2') {
        // rename the one selected node, or edit the one selected connection (same rules as a double-click)
        if (s.sim) return;
        const sel = s.nodes.filter((n) => n.selected);
        const selEdges = s.edges.filter((x) => x.selected);
        if (sel.length === 1 && !selEdges.length && sel[0].type !== 'note') {
          e.preventDefault();
          useUi.getState().setEditing(sel[0].id);
        } else if (!sel.length && selEdges.length === 1 && (selEdges[0].data?.kind === 'resource' || selEdges[0].data?.role !== 'trigger')) {
          e.preventDefault();
          useUi.getState().setEditing(selEdges[0].id);
        }
      }
      else if (e.key === 'Escape') s.resetSim();
      else if (e.key === '?') useUi.getState().setShortcutsOpen(true);
      else if (!mod && e.key.toLowerCase() === 'f') rf.fitView({ maxZoom: 1.1, padding: 0.25, duration: 200 });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rf]);

  return (
    <div className={`canvas connect-${connectKind} ${running ? 'running' : ''}`} ref={wrapper} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <ReactFlow
        nodes={shownNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectEnd={onConnectEnd}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onNodeContextMenu={onNodeContextMenu}
        onSelectionContextMenu={onSelectionContextMenu}
        onEdgeContextMenu={onEdgeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onEdgeDoubleClick={onEdgeDoubleClick}
        connectionLineType={ConnectionLineType.Straight}
        connectionLineStyle={{ stroke: connectKind === 'state' ? 'var(--state)' : 'var(--edge)', strokeDasharray: connectKind === 'state' ? '5 4' : undefined, strokeWidth: 1.8 }}
        snapToGrid
        snapGrid={[10, 10]}
        deleteKeyCode={['Delete', 'Backspace']}
        multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
        selectionKeyCode="Shift"
        elevateNodesOnSelect={false}
        elevateEdgesOnSelect
        zoomOnDoubleClick={false}
        minZoom={0.1}
        maxZoom={3}
        fitView
        fitViewOptions={{ maxZoom: 1.1, padding: 0.25 }}
      >
        <ViewportPortal>
          <Markers />
          {guides.map((g, i) => (
            <div
              key={i}
              className="align-guide"
              style={{ left: g.x1, top: g.y1, width: Math.max(0, g.x2 - g.x1), height: Math.max(0, g.y2 - g.y1) }}
            />
          ))}
        </ViewportPortal>
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--grid)" />
        <Controls showInteractive={false}>
          <ZoomReadout />
        </Controls>
        <MiniMap pannable zoomable maskColor="var(--minimap-mask)" nodeColor="var(--muted)" style={{ width: 150, height: 100 }} />
      </ReactFlow>
      {!running && <ConnectSwitch />}
      <RunBar />
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
    </div>
  );
}
