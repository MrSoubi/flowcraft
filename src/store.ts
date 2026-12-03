import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
  type XYPosition,
} from '@xyflow/react';
import { create } from 'zustand';
import { DEFAULT_COLORS, docToModel, edgeFromData, makeNode, newId, type Doc, type FEdge, type FNode } from './doc';
import type { BatchResult } from './engine/batch';
import { Simulator } from './engine/sim';
import { toast } from './ui';
import {
  defaultEdgeData,
  defaultNodeData,
  defaultSettings,
  type EdgeData,
  type GlobalVar,
  type Model,
  type NodeData,
  type NodeKind,
  type ResourceColor,
  type Settings,
} from './engine/types';

export type { Doc, FEdge, FNode } from './doc';
export { DEFAULT_COLORS, edgeFromData, makeNode, newId } from './doc';

interface Snapshot {
  nodes: FNode[];
  edges: FEdge[];
  globals: GlobalVar[];
  colors: ResourceColor[];
  settings: Settings;
}

export interface SimView {
  step: number;
  /** node id -> total value */
  values: Record<string, number>;
  /** pool id -> per-color counts */
  bags: Record<string, Record<string, number>>;
  flows: Record<string, number>;
  fired: string[];
  ended: Simulator['ended'];
}

export interface BatchSnapshot {
  id: string;
  name: string;
  result: BatchResult;
  labels: Record<string, string>;
}

interface State extends Snapshot {
  filePath: string | null;
  dirty: boolean;
  connectKind: 'resource' | 'state';
  past: Snapshot[];
  future: Snapshot[];
  lastCommitKey: string | null;
  lastCommitAt: number;
  errors: Record<string, string>;
  clipboard: { nodes: FNode[]; edges: FEdge[] } | null;

  sim: Simulator | null;
  view: SimView | null;
  playing: boolean;
  autoPlay: boolean;
  queued: string[];
  actionsUsed: number;

  batchRunning: boolean;
  batchProgress: number;
  batchRuns: number;
  batchResult: BatchResult | null;
  batchLabels: Record<string, string>;
  /** The diagram changed since the batch result was computed. */
  batchStale: boolean;
  /** Fingerprint of the model the batch result was computed from. */
  batchKey: string | null;
  snapshots: BatchSnapshot[];
  bottomTab: 'chart' | 'batch';
  bottomOpen: boolean;
  /** Last agent (MCP) action, shown in the toolbar. */
  agentActivity: { method: string; at: number; error?: string } | null;
}

interface Actions {
  onNodesChange(changes: NodeChange<FNode>[]): void;
  onEdgesChange(changes: EdgeChange<FEdge>[]): void;
  onConnect(c: Connection): void;
  connectToEdge(sourceId: string, edgeId: string): void;
  addNode(kind: NodeKind, pos: XYPosition): string;
  /** Add a node and connect `sourceId` to it with the current connection type, as one undoable step. */
  addNodeFrom(sourceId: string, sourceHandle: string | null, kind: NodeKind, pos: XYPosition): string;
  updateNode(id: string, patch: Partial<NodeData>): void;
  updateEdge(id: string, patch: Partial<EdgeData>): void;
  setSettings(patch: Partial<Settings>): void;
  setGlobals(g: GlobalVar[]): void;
  setColors(c: ResourceColor[]): void;
  setNodes(fn: (n: FNode[]) => FNode[]): void;
  setConnectKind(k: 'resource' | 'state'): void;
  commit(key?: string): void;
  undo(): void;
  redo(): void;
  copy(): void;
  paste(at?: XYPosition): void;
  insertFragment(nodes: FNode[], edges: FEdge[], at: XYPosition): void;
  selectEdge(id: string): void;
  deleteSelection(): void;
  /** Line up or evenly space the selected nodes, as one undoable step. */
  alignSelection(mode: AlignMode): void;

  newDoc(): void;
  loadDoc(doc: Doc, path?: string | null): void;
  toDoc(): Doc;
  toModel(): Model;
  setFilePath(p: string | null): void;
  markSaved(): void;

  ensureSim(): Simulator;
  stepSim(): void;
  resetSim(): void;
  setPlaying(p: boolean): void;
  setAutoPlay(p: boolean): void;
  clickNode(id: string): void;
  setPlayerValue(id: string, v: number): void;

  setBatchRuns(n: number): void;
  startBatch(): void;
  saveSnapshot(name: string): void;
  removeSnapshot(id: string): void;
  setBottom(tab: 'chart' | 'batch' | null): void;
  /** Replace the document with an agent-edited version as one undoable step. */
  applyAgentDoc(doc: Doc): void;
  setAgentActivity(method: string, error?: string): void;
}

const clone = <T,>(v: T): T => structuredClone(v);

function snapshot(s: State): Snapshot {
  return {
    nodes: s.nodes.map((n) => ({ ...n, selected: false })),
    edges: s.edges.map((e) => ({ ...e, selected: false })),
    globals: s.globals,
    colors: s.colors,
    settings: s.settings,
  };
}

function emptyState(): Snapshot {
  return { nodes: [], edges: [], globals: [], colors: clone(DEFAULT_COLORS), settings: defaultSettings() };
}

export function computeView(sim: Simulator): SimView {
  const values: Record<string, number> = {};
  const bags: Record<string, Record<string, number>> = {};
  for (const n of sim.model.nodes) {
    values[n.id] = sim.value(n.id);
    if (sim.pools[n.id]) bags[n.id] = { ...sim.pools[n.id] };
  }
  return { step: sim.step, values, bags, flows: { ...sim.flows }, fired: [...sim.fired], ended: sim.ended };
}

/** What a batch result depends on: everything in the model except the playback speed. */
function modelKey(m: Model): string {
  return JSON.stringify({ ...m, settings: { ...m.settings, stepsPerSecond: 0 } });
}

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spread-h' | 'spread-v';

let validateTimer: ReturnType<typeof setTimeout> | null = null;
let worker: Worker | null = null;

export const useApp = create<State & Actions>()((set, get) => {
  /** Structural edit: invalidates the running simulation. */
  const edited = () => {
    const s = get();
    if (s.sim) set({ sim: null, view: null, playing: false, queued: [], actionsUsed: 0 });
    set({ dirty: true });
    if (validateTimer) clearTimeout(validateTimer);
    validateTimer = setTimeout(() => {
      try {
        const model = get().toModel();
        // compared by content, so undoing an edit clears the notice again
        set({ errors: new Simulator(model).errors, batchStale: !!get().batchResult && get().batchKey !== modelKey(model) });
      } catch (e) {
        console.error(e);
      }
    }, 120);
  };

  return {
    ...emptyState(),
    filePath: null,
    dirty: false,
    connectKind: 'resource',
    past: [],
    future: [],
    lastCommitKey: null,
    lastCommitAt: 0,
    errors: {},
    clipboard: null,
    sim: null,
    view: null,
    playing: false,
    autoPlay: false,
    queued: [],
    actionsUsed: 0,
    batchRunning: false,
    batchProgress: 0,
    batchRuns: 500,
    batchResult: null,
    batchLabels: {},
    batchStale: false,
    batchKey: null,
    snapshots: [],
    bottomTab: 'chart',
    bottomOpen: true,
    agentActivity: null,

    onNodesChange(changes) {
      const structural = changes.some((c) => c.type === 'remove' || c.type === 'add');
      if (structural) get().commit();
      set({ nodes: applyNodeChanges(changes, get().nodes) });
      if (structural) {
        const ids = new Set(get().nodes.map((n) => n.id));
        const edgeIds = new Set<string>();
        const edges = get().edges.filter((e) => ids.has(e.source) && ids.has(e.target));
        edges.forEach((e) => edgeIds.add(e.id));
        set({ edges: edges.filter((e) => !e.data?.targetEdge || edgeIds.has(e.data.targetEdge)) });
        edited();
      } else if (changes.some((c) => (c.type === 'position' && c.dragging) || (c.type === 'dimensions' && c.resizing)))
        set({ dirty: true });
    },

    onEdgesChange(changes) {
      const structural = changes.some((c) => c.type === 'remove' || c.type === 'add');
      if (structural) get().commit();
      let edges = applyEdgeChanges(changes, get().edges);
      if (structural) {
        const ids = new Set(edges.map((e) => e.id));
        edges = edges.filter((e) => !e.data?.targetEdge || ids.has(e.data.targetEdge));
      }
      set({ edges });
      if (structural) edited();
    },

    onConnect(c) {
      if (!c.source || !c.target) return;
      const kind = get().connectKind;
      const src = get().nodes.find((n) => n.id === c.source);
      const tgt = get().nodes.find((n) => n.id === c.target);
      if (!src || !tgt || src.type !== 'mach' || tgt.type !== 'mach') return;
      if (c.source === c.target) return;
      get().commit();
      const data = defaultEdgeData(kind);
      if (kind === 'state') {
        // sensible default role from the target
        const tk = tgt.data.kind;
        if (tk === 'register') data.role = 'modifier';
        else if (tk === 'end') {
          data.role = 'activator';
          data.label = '>=10';
        } else {
          data.role = 'trigger';
          data.label = '';
        }
      }
      const e = edgeFromData(c.source, c.target, data);
      set({ edges: addEdge({ ...e, sourceHandle: c.sourceHandle, targetHandle: c.targetHandle }, get().edges) });
      edited();
      get().selectEdge(e.id);
    },

    connectToEdge(sourceId, edgeId) {
      const target = get().edges.find((e) => e.id === edgeId);
      if (!target || target.data?.kind !== 'resource') return;
      get().commit();
      const data: EdgeData = { ...defaultEdgeData('state'), role: 'modifier', label: '+1', targetEdge: edgeId };
      const e = edgeFromData(sourceId, target.source, data);
      set({ edges: [...get().edges, e] });
      edited();
      get().selectEdge(e.id);
    },

    addNode(kind, pos) {
      get().commit();
      const used = new Set(get().nodes.map((n) => n.data.label));
      const base = defaultNodeData(kind).label;
      let label = base;
      for (let i = 2; used.has(label) && kind !== 'note'; i++) label = `${base} ${i}`;
      const n = makeNode(kind, pos, { label });
      set({
        nodes: [...get().nodes.map((x) => ({ ...x, selected: false })), { ...n, selected: true }],
        edges: get().edges.map((e) => ({ ...e, selected: false })),
      });
      edited();
      return n.id;
    },

    addNodeFrom(sourceId, sourceHandle, kind, pos) {
      const id = get().addNode(kind, pos);
      const past = get().past;
      get().onConnect({ source: sourceId, target: id, sourceHandle, targetHandle: 't' });
      // one undo step for the pair, and the new node (not the connection) stays selected, ready to rename
      set({
        past,
        nodes: get().nodes.map((n) => (n.selected !== (n.id === id) ? { ...n, selected: n.id === id } : n)),
        edges: get().edges.map((e) => (e.selected ? { ...e, selected: false } : e)),
      });
      return id;
    },

    updateNode(id, patch) {
      get().commit(`node:${id}:${Object.keys(patch).join(',')}`);
      set({ nodes: get().nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)) });
      edited();
    },

    updateEdge(id, patch) {
      get().commit(`edge:${id}:${Object.keys(patch).join(',')}`);
      set({
        edges: get().edges.map((e) => (e.id === id ? { ...e, data: { ...(e.data as EdgeData), ...patch } } : e)),
      });
      edited();
    },

    setSettings(patch) {
      get().commit(`settings:${Object.keys(patch).join(',')}`);
      set({ settings: { ...get().settings, ...patch } });
      if (!('stepsPerSecond' in patch && Object.keys(patch).length === 1)) edited();
      else set({ dirty: true });
    },
    setGlobals(globals) {
      get().commit('globals');
      set({ globals });
      edited();
    },
    setColors(colors) {
      get().commit('colors');
      set({ colors });
      edited();
    },
    setNodes(fn) {
      set({ nodes: fn(get().nodes), dirty: true });
    },
    setConnectKind(connectKind) {
      set({ connectKind });
    },

    commit(key) {
      const s = get();
      const now = Date.now();
      if (key && key === s.lastCommitKey && now - s.lastCommitAt < 1200) {
        set({ lastCommitAt: now });
        return;
      }
      set({ past: [...s.past.slice(-99), snapshot(s)], future: [], lastCommitKey: key ?? null, lastCommitAt: now });
    },
    undo() {
      const s = get();
      const prev = s.past[s.past.length - 1];
      if (!prev) return;
      set({ ...prev, past: s.past.slice(0, -1), future: [snapshot(s), ...s.future], lastCommitKey: null });
      edited();
    },
    redo() {
      const s = get();
      const next = s.future[0];
      if (!next) return;
      set({ ...next, past: [...s.past, snapshot(s)], future: s.future.slice(1), lastCommitKey: null });
      edited();
    },

    copy() {
      const s = get();
      const nodes = s.nodes.filter((n) => n.selected);
      const ids = new Set(nodes.map((n) => n.id));
      const edges = s.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
      if (nodes.length) set({ clipboard: clone({ nodes, edges }) });
    },
    paste(at) {
      const cb = get().clipboard;
      if (!cb) return;
      const minX = Math.min(...cb.nodes.map((n) => n.position.x));
      const minY = Math.min(...cb.nodes.map((n) => n.position.y));
      get().insertFragment(cb.nodes, cb.edges, at ?? { x: minX + 40, y: minY + 40 });
    },
    insertFragment(nodes, edges, at) {
      if (!nodes.length) return;
      get().commit();
      const minX = Math.min(...nodes.map((n) => n.position.x));
      const minY = Math.min(...nodes.map((n) => n.position.y));
      const map = new Map<string, string>();
      const newNodes = nodes.map((n) => {
        const id = newId('n');
        map.set(n.id, id);
        return {
          ...clone(n),
          id,
          selected: true,
          position: { x: n.position.x - minX + at.x, y: n.position.y - minY + at.y },
        };
      });
      const edgeMap = new Map<string, string>();
      edges.forEach((e) => edgeMap.set(e.id, newId('e')));
      const newEdges = edges
        .filter((e) => map.has(e.source) && map.has(e.target))
        .map((e) => {
          const data = clone(e.data!) as EdgeData;
          if (data.targetEdge) data.targetEdge = edgeMap.get(data.targetEdge);
          return { ...e, id: edgeMap.get(e.id)!, source: map.get(e.source)!, target: map.get(e.target)!, data, selected: false };
        })
        .filter((e) => !e.data.targetEdge || [...edgeMap.values()].includes(e.data.targetEdge));
      set({
        nodes: [...get().nodes.map((n) => ({ ...n, selected: false })), ...newNodes],
        edges: [...get().edges.map((e) => ({ ...e, selected: false })), ...newEdges],
      });
      edited();
    },
    selectEdge(id) {
      set({
        nodes: get().nodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
        edges: get().edges.map((e) => ({ ...e, selected: e.id === id })),
      });
    },
    deleteSelection() {
      const s = get();
      const nodeIds = new Set(s.nodes.filter((n) => n.selected).map((n) => n.id));
      const hasEdges = s.edges.some((e) => e.selected);
      if (!nodeIds.size && !hasEdges) return;
      s.commit();
      const nodes = s.nodes.filter((n) => !nodeIds.has(n.id));
      let edges = s.edges.filter((e) => !e.selected && !nodeIds.has(e.source) && !nodeIds.has(e.target));
      const ids = new Set(edges.map((e) => e.id));
      edges = edges.filter((e) => !e.data?.targetEdge || ids.has(e.data.targetEdge));
      set({ nodes, edges });
      edited();
    },

    alignSelection(mode) {
      const sel = get().nodes.filter((n) => n.selected);
      if (sel.length < 2) return;
      const box = (n: FNode) => {
        const w = n.measured?.width ?? 56;
        const h = n.measured?.height ?? 56;
        return { id: n.id, x: n.position.x, y: n.position.y, w, h, cx: n.position.x + w / 2, cy: n.position.y + h / 2 };
      };
      const boxes = sel.map(box);
      const pos = new Map<string, XYPosition>();
      const minX = Math.min(...boxes.map((b) => b.x));
      const maxX = Math.max(...boxes.map((b) => b.x + b.w));
      const minY = Math.min(...boxes.map((b) => b.y));
      const maxY = Math.max(...boxes.map((b) => b.y + b.h));
      for (const b of boxes) {
        if (mode === 'left') pos.set(b.id, { x: minX, y: b.y });
        else if (mode === 'right') pos.set(b.id, { x: maxX - b.w, y: b.y });
        else if (mode === 'center') pos.set(b.id, { x: (minX + maxX) / 2 - b.w / 2, y: b.y });
        else if (mode === 'top') pos.set(b.id, { x: b.x, y: minY });
        else if (mode === 'bottom') pos.set(b.id, { x: b.x, y: maxY - b.h });
        else if (mode === 'middle') pos.set(b.id, { x: b.x, y: (minY + maxY) / 2 - b.h / 2 });
      }
      if (mode === 'spread-h' || mode === 'spread-v') {
        if (boxes.length < 3) return;
        // equal distance between centres, keeping the two outermost nodes where they are
        const horizontal = mode === 'spread-h';
        const sorted = [...boxes].sort((a, b) => (horizontal ? a.cx - b.cx : a.cy - b.cy));
        const first = horizontal ? sorted[0].cx : sorted[0].cy;
        const last = horizontal ? sorted[sorted.length - 1].cx : sorted[sorted.length - 1].cy;
        sorted.forEach((b, i) => {
          const c = first + ((last - first) * i) / (sorted.length - 1);
          pos.set(b.id, horizontal ? { x: c - b.w / 2, y: b.y } : { x: b.x, y: c - b.h / 2 });
        });
      }
      get().commit();
      set({
        nodes: get().nodes.map((n) => {
          const p = pos.get(n.id);
          return p ? { ...n, position: { x: Math.round(p.x), y: Math.round(p.y) } } : n;
        }),
        dirty: true,
      });
    },

    newDoc() {
      get().setPlaying(false);
      set({ ...emptyState(), filePath: null, dirty: false, past: [], future: [], sim: null, view: null, batchResult: null, snapshots: [] });
      edited();
      set({ dirty: false });
    },
    loadDoc(doc, path = null) {
      get().setPlaying(false);
      set({
        nodes: doc.nodes.map((n) => ({ ...n, selected: false })),
        edges: doc.edges.map((e) => ({ ...e, selected: false })),
        globals: doc.globals ?? [],
        colors: doc.colors?.length ? doc.colors : clone(DEFAULT_COLORS),
        settings: { ...defaultSettings(), ...doc.settings },
        filePath: path,
        past: [],
        future: [],
        sim: null,
        view: null,
        batchResult: null,
        snapshots: [],
      });
      edited();
      set({ dirty: false });
    },
    toDoc() {
      const s = snapshot(get());
      return { format: 'flowcraft', version: 1, ...s };
    },
    toModel() {
      return docToModel(get());
    },
    setFilePath(filePath) {
      set({ filePath });
    },
    markSaved() {
      set({ dirty: false });
    },

    ensureSim() {
      let sim = get().sim;
      if (!sim) {
        sim = new Simulator(clone(get().toModel()));
        set({ sim, view: computeView(sim), queued: [], actionsUsed: 0 });
      }
      return sim;
    },
    stepSim() {
      const sim = get().ensureSim();
      if (sim.ended) {
        set({ playing: false });
        return;
      }
      const clicks = [...get().queued];
      if (get().autoPlay) for (const id of sim.autoClicks()) if (!clicks.includes(id)) clicks.push(id);
      sim.advance(clicks);
      set({ view: computeView(sim), queued: [], actionsUsed: 0 });
      if (sim.ended) set({ playing: false });
    },
    resetSim() {
      set({ sim: null, view: null, playing: false, queued: [], actionsUsed: 0 });
    },
    setPlaying(playing) {
      if (playing) {
        const sim = get().ensureSim();
        if (sim.ended) return;
      }
      set({ playing });
    },
    setAutoPlay(autoPlay) {
      set({ autoPlay });
    },
    clickNode(id) {
      const s = get();
      const n = s.nodes.find((x) => x.id === id);
      if (!n || n.data.activation !== 'interactive' || n.data.kind === 'register') return;
      s.ensureSim();
      if (get().sim?.ended) return;
      const { timeMode, actionsPerTurn } = s.settings;
      if (get().queued.includes(id)) {
        set({ queued: get().queued.filter((q) => q !== id), actionsUsed: Math.max(0, get().actionsUsed - 1) });
        return;
      }
      if (timeMode === 'turn' && actionsPerTurn > 0 && get().actionsUsed >= actionsPerTurn) return;
      set({ queued: [...get().queued, id], actionsUsed: get().actionsUsed + 1 });
      // in synchronous mode while paused, a click advances one step right away
      if (timeMode === 'sync' && !get().playing) get().stepSim();
    },
    setPlayerValue(id, v) {
      const sim = get().ensureSim();
      sim.setPlayerValue(id, v);
      set({ view: computeView(sim) });
    },

    setBatchRuns(batchRuns) {
      set({ batchRuns: Math.max(1, Math.min(100000, Math.round(batchRuns))) });
    },
    startBatch() {
      if (get().batchRunning) {
        worker?.terminate();
        worker = null;
        set({ batchRunning: false });
        return;
      }
      const model = clone(get().toModel());
      const key = modelKey(model);
      const labels: Record<string, string> = {};
      model.nodes.forEach((n) => (labels[n.id] = n.data.label));
      worker?.terminate();
      worker = new Worker(new URL('./engine/batch.worker.ts', import.meta.url), { type: 'module' });
      set({ batchRunning: true, batchProgress: 0, bottomTab: 'batch', bottomOpen: true });
      worker.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === 'progress') set({ batchProgress: m.done });
        else if (m.type === 'done') {
          set({ batchRunning: false, batchResult: m.result, batchLabels: labels, batchStale: false, batchKey: key });
          worker?.terminate();
          worker = null;
        } else if (m.type === 'error') {
          set({ batchRunning: false });
          toast('Batch run failed: ' + m.message, 'error');
        }
      };
      worker.postMessage({ model, runs: get().batchRuns });
    },
    saveSnapshot(name) {
      const r = get().batchResult;
      if (!r) return;
      set({ snapshots: [...get().snapshots, { id: newId('b'), name, result: r, labels: get().batchLabels }] });
    },
    removeSnapshot(id) {
      set({ snapshots: get().snapshots.filter((s) => s.id !== id) });
    },
    applyAgentDoc(doc) {
      get().commit();
      const selected = new Set(get().nodes.filter((n) => n.selected).map((n) => n.id));
      set({
        nodes: doc.nodes.map((n) => ({ ...n, selected: selected.has(n.id) })),
        edges: doc.edges.map((e) => ({ ...e, selected: false })),
        globals: doc.globals,
        colors: doc.colors,
        settings: doc.settings,
      });
      edited();
    },
    setAgentActivity(method, error) {
      set({ agentActivity: { method, at: Date.now(), error } });
    },
    setBottom(tab) {
      if (tab === null) set({ bottomOpen: !get().bottomOpen });
      else set({ bottomTab: tab, bottomOpen: true });
    },
  };
});

export function colorHex(colors: ResourceColor[], name: string): string {
  const c = colors.find((x) => x.name === name);
  return c?.hex || 'var(--fg)';
}
