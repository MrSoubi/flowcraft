import {
  Background,
  BackgroundVariant,
  ConnectionLineType,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  ViewportPortal,
  type FinalConnectionState,
  type OnNodeDrag,
} from '@xyflow/react';
import { useCallback, useEffect, useRef } from 'react';
import type { NodeKind } from '../engine/types';
import { edgeTypes } from '../edges/Edges';
import { nodeTypes, SIZES } from '../nodes/Nodes';
import { colorHex, useApp, type FEdge, type FNode } from '../store';
import { openDiagram, saveDiagram } from '../fileio';
import { useUi } from '../ui';
import { Icon } from './Icons';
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

  const onConnectEnd = useCallback((event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    if (state.isValid || !state.fromNode) return;
    const s = useApp.getState();
    if (s.connectKind !== 'state') return;
    const pt = 'changedTouches' in event ? event.changedTouches[0] : event;
    const el = document.elementFromPoint(pt.clientX, pt.clientY)?.closest<HTMLElement>('[data-edgeid]');
    if (el?.dataset.edgeid) s.connectToEdge(state.fromNode.id, el.dataset.edgeid);
  }, []);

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

  const onNodeDrag: OnNodeDrag<FNode> = useCallback((_e, _node, dragged) => {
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
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectEnd={onConnectEnd}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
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
        </ViewportPortal>
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--grid)" />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable maskColor="var(--minimap-mask)" nodeColor="var(--muted)" style={{ width: 150, height: 100 }} />
      </ReactFlow>
      {!running && <ConnectSwitch />}
      <RunBar />
    </div>
  );
}
