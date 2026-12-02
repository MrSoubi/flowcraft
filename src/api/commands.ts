/**
 * Agent command layer: pure operations on a Doc, shared by the live app bridge and the headless MCP server.
 * Nodes are referenced by id or label; connections by id, "From -> To" (resource) or "From ~> To" (state).
 */
import { docToModel, edgeFromData, makeNode, type Doc, type FEdge, type FNode } from '../doc';
import type { BatchResult } from '../engine/batch';
import { Simulator } from '../engine/sim';
import {
  defaultEdgeData,
  identOf,
  type Activation,
  type EdgeData,
  type NodeData,
  type NodeKind,
  type StateRole,
} from '../engine/types';
import { BUILTIN_TEMPLATES } from '../templates';

export class ApiError extends Error {}

export const NODE_KINDS: NodeKind[] = ['pool', 'source', 'drain', 'converter', 'trader', 'gate', 'register', 'delay', 'queue', 'end', 'note', 'group'];
const ACTIVATIONS: Activation[] = ['passive', 'automatic', 'interactive', 'onstart'];
const ROLES: StateRole[] = ['modifier', 'trigger', 'activator'];
const SIZE: Record<string, [number, number]> = {
  pool: [56, 56], source: [56, 50], drain: [56, 50], converter: [58, 50], trader: [62, 50], gate: [48, 48],
  register: [60, 40], delay: [52, 52], queue: [52, 52], end: [46, 46], note: [160, 60], group: [320, 220],
};

// ---------------- references ----------------

const isMach = (n: FNode) => n.type === 'mach';

export function findNode(doc: Doc, ref: string): FNode {
  if (typeof ref !== 'string' || !ref.trim()) throw new ApiError('Missing node reference');
  const r = ref.trim();
  const byId = doc.nodes.find((n) => n.id === r);
  if (byId) return byId;
  const exact = doc.nodes.filter((n) => n.data.label === r);
  if (exact.length === 1) return exact[0];
  const ci = doc.nodes.filter((n) => n.data.label.toLowerCase() === r.toLowerCase() || identOf(n.data.label) === r);
  if (ci.length === 1) return ci[0];
  const many = exact.length > 1 ? exact : ci;
  if (many.length > 1) throw new ApiError(`"${ref}" is ambiguous: ${many.map((n) => `${n.id} (${n.data.kind})`).join(', ')}. Use the id.`);
  const labels = doc.nodes.filter(isMach).map((n) => n.data.label);
  throw new ApiError(`No node "${ref}". Nodes: ${labels.join(', ') || '(none)'}`);
}

const label = (doc: Doc, id: string) => doc.nodes.find((n) => n.id === id)?.data.label ?? id;

export function edgeRef(doc: Doc, e: FEdge): string {
  return `${label(doc, e.source)} ${e.data?.kind === 'state' ? '~>' : '->'} ${label(doc, e.target)}`;
}

export function findEdge(doc: Doc, ref: string): FEdge {
  if (typeof ref !== 'string' || !ref.trim()) throw new ApiError('Missing connection reference');
  const r = ref.trim();
  const byId = doc.edges.find((e) => e.id === r);
  if (byId) return byId;
  const m = /^(.+?)\s*(->|~>)\s*(.+)$/.exec(r);
  if (!m) throw new ApiError(`No connection "${ref}". Use its id, "From -> To" (resource) or "From ~> To" (state).`);
  const a = findNode(doc, m[1]);
  const b = findNode(doc, m[3]);
  const kind = m[2] === '~>' ? 'state' : 'resource';
  const hits = doc.edges.filter((e) => e.source === a.id && e.target === b.id && e.data?.kind === kind && !e.data?.targetEdge);
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw new ApiError(`"${ref}" is ambiguous: ids ${hits.map((e) => e.id).join(', ')}`);
  throw new ApiError(`No ${kind} connection ${a.data.label} ${m[2]} ${b.data.label}`);
}

// ---------------- describe ----------------

const round = (v: number) => Math.round(v * 100) / 100;

function nodeProps(n: FNode): Record<string, unknown> {
  const d = n.data;
  const o: Record<string, unknown> = { id: n.id, kind: d.kind, label: d.label };
  const flowing = !['note', 'group', 'register', 'end'].includes(d.kind);
  if (flowing || d.kind === 'end') o.activation = d.activation;
  if (d.kind === 'register') o.activation = d.activation === 'interactive' ? 'interactive' : 'computed';
  if (d.kind === 'pool') {
    o.mode = d.mode;
    o.start = d.initial;
    if (d.capacity >= 0) o.capacity = d.capacity;
  }
  if (['pool', 'drain', 'converter', 'gate', 'source', 'delay', 'queue'].includes(d.kind) && d.distribution === 'all') o.distribution = 'all';
  if (['pool', 'source', 'converter', 'group'].includes(d.kind) && d.color !== 'default') o.color = d.color;
  if (d.kind === 'gate') o.gateType = d.gateType;
  if (d.kind === 'register') {
    if (d.activation === 'interactive') Object.assign(o, { start: d.initial, min: d.min, max: d.max });
    else o.formula = d.formula;
  }
  if (d.kind === 'delay' || d.kind === 'queue') o.delay = d.delay;
  if (d.activation === 'interactive' && d.kind !== 'register') o.autoChance = d.autoChance;
  if (['pool', 'register', 'delay', 'queue'].includes(d.kind) && !d.chart) o.chart = false;
  if (d.kind === 'note') o.text = d.text;
  o.x = Math.round(n.position.x);
  o.y = Math.round(n.position.y);
  if (d.kind === 'group') {
    o.width = Math.round((n.measured?.width ?? (n.style?.width as number)) || 320);
    o.height = Math.round((n.measured?.height ?? (n.style?.height as number)) || 220);
  }
  return o;
}

function edgeProps(doc: Doc, e: FEdge): Record<string, unknown> {
  const d = e.data as EdgeData;
  const o: Record<string, unknown> = { id: e.id, ref: edgeRef(doc, e), type: d.kind };
  if (d.kind === 'resource') {
    o.label = d.label || '1';
    if (d.interval > 1) o.interval = d.interval;
  } else {
    o.role = d.role;
    if (d.role !== 'trigger') o.label = d.label;
    if (d.targetEdge) {
      const t = doc.edges.find((x) => x.id === d.targetEdge);
      o.modifies = t ? edgeRef(doc, t) : d.targetEdge;
      o.ref = `${label(doc, e.source)} ~> [${o.modifies}]`;
    }
  }
  if (d.color) o.color = d.color;
  return o;
}

export function validate(doc: Doc): Record<string, string> {
  const errs = new Simulator(docToModel(doc)).errors;
  const out: Record<string, string> = {};
  for (const [id, msg] of Object.entries(errs)) {
    const n = doc.nodes.find((x) => x.id === id);
    const e = doc.edges.find((x) => x.id === id);
    out[n ? n.data.label : e ? (edgeProps(doc, e).ref as string) : id] = msg;
  }
  return out;
}

export function describe(doc: Doc) {
  return {
    settings: doc.settings,
    variables: Object.fromEntries(doc.globals.map((g) => [g.name, g.value])),
    colors: Object.fromEntries(doc.colors.filter((c) => c.name !== 'default').map((c) => [c.name, c.hex])),
    nodes: doc.nodes.map(nodeProps),
    connections: doc.edges.map((e) => edgeProps(doc, e)),
    errors: validate(doc),
  };
}

// ---------------- node props ----------------

export interface NodeInput {
  label?: string;
  activation?: string;
  mode?: string;
  distribution?: string;
  color?: string;
  start?: number;
  initial?: number;
  capacity?: number;
  gateType?: string;
  formula?: string;
  min?: number;
  max?: number;
  delay?: string | number;
  chart?: boolean;
  autoChance?: number;
  text?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], what: string): T {
  if (!allowed.includes(v as T)) throw new ApiError(`Invalid ${what} "${v}". Use one of: ${allowed.join(', ')}`);
  return v as T;
}

function applyNodeInput(doc: Doc, n: FNode, p: NodeInput) {
  const d: Partial<NodeData> = {};
  if (p.label !== undefined) {
    const l = String(p.label).trim();
    if (!l) throw new ApiError('Label cannot be empty');
    const clash = doc.nodes.find((x) => x.id !== n.id && x.data.label === l && isMach(x));
    if (clash && isMach(n)) throw new ApiError(`Label "${l}" is already used by ${clash.id}`);
    d.label = l;
  }
  if (p.activation !== undefined) {
    const a = p.activation === 'computed' ? 'passive' : p.activation;
    d.activation = oneOf(a, ACTIVATIONS, 'activation');
  }
  if (p.mode !== undefined) d.mode = oneOf(p.mode, ['pull', 'push'] as const, 'mode');
  if (p.distribution !== undefined) d.distribution = oneOf(p.distribution, ['any', 'all'] as const, 'distribution');
  if (p.color !== undefined) {
    if (!doc.colors.some((c) => c.name === p.color)) throw new ApiError(`Unknown color "${p.color}". Colors: ${doc.colors.map((c) => c.name).join(', ')} (add more with configure_diagram)`);
    d.color = p.color;
  }
  const start = p.start ?? p.initial;
  if (start !== undefined) d.initial = n.data.kind === 'pool' ? Math.max(0, Math.floor(Number(start))) : Number(start);
  if (p.capacity !== undefined) d.capacity = Math.floor(Number(p.capacity));
  if (p.gateType !== undefined) d.gateType = oneOf(p.gateType, ['deterministic', 'random'] as const, 'gateType');
  if (p.formula !== undefined) d.formula = String(p.formula);
  if (p.min !== undefined) d.min = Number(p.min);
  if (p.max !== undefined) d.max = Number(p.max);
  if (p.delay !== undefined) d.delay = String(p.delay);
  if (p.chart !== undefined) d.chart = !!p.chart;
  if (p.autoChance !== undefined) d.autoChance = Math.max(0, Math.min(100, Number(p.autoChance)));
  if (p.text !== undefined) d.text = String(p.text);
  n.data = { ...n.data, ...d };
  if (p.x !== undefined || p.y !== undefined) n.position = { x: p.x ?? n.position.x, y: p.y ?? n.position.y };
  if (n.data.kind === 'group' && (p.width !== undefined || p.height !== undefined)) {
    n.style = { ...n.style, width: p.width ?? n.style?.width, height: p.height ?? n.style?.height };
    n.width = undefined;
    n.height = undefined;
  }
}

// ---------------- placement & layout ----------------

function bounds(n: FNode) {
  const [w, h] = SIZE[n.data.kind] ?? [56, 56];
  return { x: n.position.x, y: n.position.y, w: (n.measured?.width ?? w) + 40, h: (n.measured?.height ?? h) + 40 };
}

function overlaps(doc: Doc, x: number, y: number, w: number, h: number, skip?: string) {
  return doc.nodes.some((n) => {
    if (n.id === skip || n.type === 'frame') return false;
    const b = bounds(n);
    return x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y;
  });
}

function freeSpot(doc: Doc, kind: NodeKind, near?: FNode) {
  const [w, h] = SIZE[kind] ?? [56, 56];
  let x: number;
  let y: number;
  if (near) {
    x = near.position.x + 160;
    y = near.position.y;
  } else {
    const mach = doc.nodes.filter((n) => n.type !== 'frame');
    if (!mach.length) return { x: 0, y: 0 };
    x = Math.max(...mach.map((n) => n.position.x)) + 160;
    y = Math.min(...mach.map((n) => n.position.y));
  }
  for (let i = 0; i < 50 && overlaps(doc, x, y, w + 20, h + 20); i++) y += 100;
  return { x: Math.round(x / 10) * 10, y: Math.round(y / 10) * 10 };
}

/** Layered left-to-right layout along resource flow. Notes and groups are left in place. */
export function autoLayout(doc: Doc) {
  const nodes = doc.nodes.filter(isMach);
  if (!nodes.length) return { moved: 0 };
  const ids = new Set(nodes.map((n) => n.id));
  const res = doc.edges.filter((e) => e.data?.kind === 'resource' && ids.has(e.source) && ids.has(e.target));
  const layer = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  // longest-path layering, bounded to tolerate cycles
  for (let iter = 0; iter < nodes.length; iter++) {
    let changed = false;
    for (const e of res) {
      const want = layer.get(e.source)! + 1;
      if (want > layer.get(e.target)! && want < nodes.length) {
        layer.set(e.target, want);
        changed = true;
      }
    }
    if (!changed) break;
  }
  // nodes with no resource connections follow their state neighbours
  const connected = new Set(res.flatMap((e) => [e.source, e.target]));
  for (const n of nodes) {
    if (connected.has(n.id)) continue;
    const nb = doc.edges.filter((e) => e.data?.kind === 'state' && (e.source === n.id || e.target === n.id));
    const other = nb.map((e) => (e.source === n.id ? e.target : e.source)).find((id) => connected.has(id));
    if (other) layer.set(n.id, layer.get(other)!);
  }
  const layers: string[][] = [];
  for (const n of nodes) (layers[layer.get(n.id)!] ??= []).push(n.id);
  const row = new Map<string, number>();
  layers.forEach((ids, li) => {
    if (!ids) return;
    const bary = (id: string) => {
      const preds = res.filter((e) => e.target === id && row.has(e.source)).map((e) => row.get(e.source)!);
      return preds.length ? preds.reduce((a, b) => a + b, 0) / preds.length : li === 0 ? 0 : 1e6;
    };
    // stateless nodes (registers, ends) go below flowing ones
    const sorted = [...ids].sort((a, b) => Number(!connected.has(a)) - Number(!connected.has(b)) || bary(a) - bary(b));
    sorted.forEach((id, i) => row.set(id, i));
  });
  const ox = Math.min(...nodes.map((n) => n.position.x));
  const oy = Math.min(...nodes.map((n) => n.position.y));
  for (const n of nodes) n.position = { x: ox + layer.get(n.id)! * 170, y: oy + row.get(n.id)! * 130 };
  return { moved: nodes.length };
}

// ---------------- edit operations ----------------

export interface ConnectInput {
  from: string;
  to?: string;
  type?: 'resource' | 'state';
  label?: string;
  color?: string;
  interval?: number;
  role?: string;
  /** State modifier on a resource connection (its id or "A -> B"). */
  modifies?: string;
}

function connect(doc: Doc, p: ConnectInput) {
  const from = findNode(doc, p.from);
  if (!isMach(from)) throw new ApiError('Connections must start at a diagram node (not a note or group)');
  if (p.modifies) {
    const t = findEdge(doc, p.modifies);
    if (t.data?.kind !== 'resource') throw new ApiError('modifies must reference a resource connection');
    const data: EdgeData = { ...defaultEdgeData('state'), role: 'modifier', label: p.label ?? '+1', targetEdge: t.id, color: p.color ?? '' };
    const e = edgeFromData(from.id, t.source, data);
    doc.edges.push(e);
    return { id: e.id, ref: edgeProps(doc, e).ref };
  }
  if (!p.to) throw new ApiError('connect needs "to" (or "modifies" for a rate modifier)');
  const to = findNode(doc, p.to);
  if (!isMach(to)) throw new ApiError('Connections must end at a diagram node (not a note or group)');
  if (from.id === to.id) throw new ApiError('A node cannot connect to itself');
  const type = p.type ?? 'resource';
  if (type !== 'resource' && type !== 'state') throw new ApiError('type must be "resource" or "state"');
  const data = defaultEdgeData(type);
  if (type === 'state') {
    const role = p.role ? oneOf(p.role, ROLES, 'role') : to.data.kind === 'register' ? 'modifier' : to.data.kind === 'end' ? 'activator' : 'trigger';
    data.role = role;
    data.label = p.label ?? (role === 'activator' ? '>=1' : role === 'modifier' ? '+1' : '');
  } else if (p.label !== undefined) data.label = String(p.label);
  if (p.color !== undefined) {
    if (p.color && !doc.colors.some((c) => c.name === p.color)) throw new ApiError(`Unknown color "${p.color}"`);
    data.color = p.color;
  }
  if (p.interval !== undefined) data.interval = Math.max(1, Math.floor(p.interval));
  const e = edgeFromData(from.id, to.id, data);
  doc.edges.push(e);
  return { id: e.id, ref: edgeRef(doc, e) };
}

function updateConnection(doc: Doc, p: { connection: string; label?: string; color?: string; interval?: number; role?: string }) {
  const e = findEdge(doc, p.connection);
  const d = { ...(e.data as EdgeData) };
  if (p.label !== undefined) d.label = String(p.label);
  if (p.color !== undefined) {
    if (p.color && !doc.colors.some((c) => c.name === p.color)) throw new ApiError(`Unknown color "${p.color}"`);
    d.color = p.color;
  }
  if (p.interval !== undefined) d.interval = Math.max(1, Math.floor(p.interval));
  if (p.role !== undefined) {
    if (d.kind !== 'state') throw new ApiError('Only state connections have a role');
    if (d.targetEdge && p.role !== 'modifier') throw new ApiError('A connection-targeting state connection can only be a modifier');
    d.role = oneOf(p.role, ROLES, 'role');
  }
  e.data = d;
  return { id: e.id, ref: edgeProps(doc, e).ref };
}

function removeItems(doc: Doc, p: { items: string[] }) {
  if (!Array.isArray(p.items) || !p.items.length) throw new ApiError('items must list node or connection references');
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  for (const ref of p.items) {
    const e = doc.edges.find((x) => x.id === ref) ?? (/(->|~>)/.test(ref) ? findEdge(doc, ref) : undefined);
    if (e) edgeIds.add(e.id);
    else nodeIds.add(findNode(doc, ref).id);
  }
  const before = { n: doc.nodes.length, e: doc.edges.length };
  doc.nodes = doc.nodes.filter((n) => !nodeIds.has(n.id));
  doc.edges = doc.edges.filter((e) => !edgeIds.has(e.id) && !nodeIds.has(e.source) && !nodeIds.has(e.target));
  // modifiers whose target connection disappeared
  for (let changed = true; changed; ) {
    const ids = new Set(doc.edges.map((e) => e.id));
    const next = doc.edges.filter((e) => !e.data?.targetEdge || ids.has(e.data.targetEdge));
    changed = next.length !== doc.edges.length;
    doc.edges = next;
  }
  return { removedNodes: before.n - doc.nodes.length, removedConnections: before.e - doc.edges.length };
}

export interface ConfigureInput {
  maxSteps?: number;
  seed?: number;
  timeMode?: string;
  actionsPerTurn?: number;
  stepsPerSecond?: number;
  /** name -> value; null removes */
  variables?: Record<string, number | null>;
  /** name -> hex; null removes */
  colors?: Record<string, string | null>;
}

function configure(doc: Doc, p: ConfigureInput) {
  const s = { ...doc.settings };
  if (p.maxSteps !== undefined) s.maxSteps = Math.max(1, Math.floor(p.maxSteps));
  if (p.seed !== undefined) s.seed = Math.floor(p.seed);
  if (p.timeMode !== undefined) s.timeMode = oneOf(p.timeMode, ['sync', 'turn'] as const, 'timeMode');
  if (p.actionsPerTurn !== undefined) s.actionsPerTurn = Math.max(0, Math.floor(p.actionsPerTurn));
  if (p.stepsPerSecond !== undefined) s.stepsPerSecond = Math.max(1, Math.min(20, Math.round(p.stepsPerSecond)));
  doc.settings = s;
  if (p.variables) {
    let g = [...doc.globals];
    for (const [name, value] of Object.entries(p.variables)) {
      if (!identOf(name) || identOf(name) !== name) throw new ApiError(`Variable name "${name}" must be an identifier (letters, digits, _)`);
      g = g.filter((x) => x.name !== name);
      if (value !== null) g.push({ name, value: Number(value) });
    }
    doc.globals = g;
  }
  if (p.colors) {
    let c = [...doc.colors];
    for (const [name, hex] of Object.entries(p.colors)) {
      if (name === 'default') throw new ApiError('The default color cannot be changed');
      if (hex !== null && !/^#[0-9a-fA-F]{6}$/.test(hex)) throw new ApiError(`Color "${name}" must be a #rrggbb hex`);
      const i = c.findIndex((x) => x.name === name);
      if (hex === null) c = c.filter((x) => x.name !== name);
      else if (i >= 0) c[i] = { name, hex };
      else c.push({ name, hex });
    }
    doc.colors = c;
  }
  return { settings: doc.settings, variables: Object.fromEntries(doc.globals.map((g) => [g.name, g.value])), colors: doc.colors.map((c) => c.name) };
}

function uniqueLabel(doc: Doc, base: string) {
  const used = new Set(doc.nodes.filter(isMach).map((n) => n.data.label));
  let l = base;
  for (let i = 2; used.has(l); i++) l = `${base} ${i}`;
  return l;
}

function addNode(doc: Doc, p: NodeInput & { kind: string; near?: string }) {
  const kind = oneOf(p.kind, NODE_KINDS, 'kind');
  const near = p.near ? findNode(doc, p.near) : undefined;
  const pos = p.x !== undefined && p.y !== undefined ? { x: p.x, y: p.y } : freeSpot(doc, kind, near);
  const n = makeNode(kind, pos);
  const wanted = p.label ?? n.data.label;
  n.data.label = kind === 'note' || kind === 'group' ? wanted : uniqueLabel(doc, wanted);
  doc.nodes.push(n);
  try {
    applyNodeInput(doc, n, { ...p, label: undefined, x: undefined, y: undefined });
  } catch (e) {
    doc.nodes.pop();
    throw e;
  }
  return { id: n.id, label: n.data.label, x: n.position.x, y: n.position.y };
}

function insertTemplate(doc: Doc, p: { name: string; x?: number; y?: number }, extra: { nodes: FNode[]; edges: FEdge[]; name: string }[] = []) {
  const all = [...BUILTIN_TEMPLATES, ...extra];
  const t = all.find((x) => x.name.toLowerCase() === String(p.name).toLowerCase());
  if (!t) throw new ApiError(`No template "${p.name}". Templates: ${all.map((x) => x.name).join(', ')}`);
  const at = p.x !== undefined && p.y !== undefined ? { x: p.x, y: p.y } : (() => {
    const mach = doc.nodes.filter((n) => n.type !== 'frame');
    return mach.length ? { x: Math.min(...mach.map((n) => n.position.x)), y: Math.max(...mach.map((n) => n.position.y)) + 180 } : { x: 0, y: 0 };
  })();
  const minX = Math.min(...t.nodes.map((n) => n.position.x));
  const minY = Math.min(...t.nodes.map((n) => n.position.y));
  const idMap = new Map<string, string>();
  const created: string[] = [];
  for (const src of t.nodes) {
    const n = makeNode(src.data.kind, { x: src.position.x - minX + at.x, y: src.position.y - minY + at.y }, structuredClone(src.data));
    if (src.style) n.style = { ...src.style };
    if (isMach(n)) n.data.label = uniqueLabel(doc, n.data.label);
    idMap.set(src.id, n.id);
    doc.nodes.push(n);
    created.push(n.data.label);
  }
  const edgeMap = new Map<string, string>();
  const pending: FEdge[] = [];
  for (const src of t.edges) {
    const data = structuredClone(src.data!) as EdgeData;
    const e = edgeFromData(idMap.get(src.source)!, idMap.get(src.target)!, data);
    edgeMap.set(src.id, e.id);
    pending.push(e);
  }
  for (const e of pending) if (e.data!.targetEdge) e.data!.targetEdge = edgeMap.get(e.data!.targetEdge);
  doc.edges.push(...pending);
  return { template: t.name, nodes: created };
}

export const EDIT_OPS = {
  add_node: addNode,
  update_node: (doc: Doc, p: NodeInput & { node: string }) => {
    const n = findNode(doc, p.node);
    applyNodeInput(doc, n, p);
    return nodeProps(n);
  },
  connect,
  update_connection: updateConnection,
  delete: removeItems,
  configure_diagram: configure,
  auto_layout: (doc: Doc) => autoLayout(doc),
  insert_template: insertTemplate,
} satisfies Record<string, (doc: Doc, p: never) => unknown>;

export type EditOp = keyof typeof EDIT_OPS;
export const isEditOp = (m: string): m is EditOp => m in EDIT_OPS || m === 'edit';

/** Run one edit op, or `edit` (a list of ops applied atomically). Mutates doc only on success. */
export function applyEdit(doc: Doc, method: string, params: Record<string, unknown>): { doc: Doc; result: unknown } {
  const work = structuredClone(doc);
  if (method === 'edit') {
    const ops = params.operations;
    if (!Array.isArray(ops) || !ops.length) throw new ApiError('operations must be a non-empty list of {op, ...params}');
    const results: unknown[] = [];
    ops.forEach((o: Record<string, unknown>, i) => {
      const { op, ...rest } = o ?? {};
      if (typeof op !== 'string' || !(op in EDIT_OPS)) throw new ApiError(`operations[${i}]: unknown op "${op}". Ops: ${Object.keys(EDIT_OPS).join(', ')}`);
      try {
        results.push((EDIT_OPS[op as EditOp] as (d: Doc, p: unknown) => unknown)(work, rest));
      } catch (e) {
        throw new ApiError(`operations[${i}] (${op}): ${(e as Error).message} — nothing was applied`);
      }
    });
    return { doc: work, result: { results, errors: validate(work) } };
  }
  const fn = EDIT_OPS[method as EditOp] as (d: Doc, p: unknown) => unknown;
  const result = fn(work, params);
  const errors = validate(work);
  return { doc: work, result: Object.keys(errors).length ? { result, labelErrors: errors } : result };
}

// ---------------- simulation summaries ----------------

export interface ClickSpec {
  /** Interactive nodes to click on every step. */
  everyStep?: string[];
  /** step number -> nodes to click on that step */
  atStep?: Record<string, string[]>;
  /** Let the simulated player click interactive nodes using their autoChance. */
  autoPlay?: boolean;
  /** Interactive register -> value, set before running. */
  playerValues?: Record<string, number>;
}

function resolveClicks(doc: Doc, refs: string[] | undefined): string[] {
  return (refs ?? []).map((r) => {
    const n = findNode(doc, r);
    if (n.data.activation !== 'interactive') throw new ApiError(`"${n.data.label}" is not interactive (activation: ${n.data.activation})`);
    return n.id;
  });
}

export function applyPlayerValues(doc: Doc, sim: Simulator, pv: Record<string, number> | undefined) {
  for (const [ref, v] of Object.entries(pv ?? {})) {
    const n = findNode(doc, ref);
    if (n.data.kind !== 'register' || n.data.activation !== 'interactive') throw new ApiError(`"${n.data.label}" is not an interactive register`);
    sim.setPlayerValue(n.id, Number(v));
  }
}

/** Step a simulator according to a click spec. Returns the steps advanced. */
export function advanceSim(doc: Doc, sim: Simulator, steps: number, spec: ClickSpec) {
  const every = resolveClicks(doc, spec.everyStep);
  const at = new Map<number, string[]>();
  for (const [k, refs] of Object.entries(spec.atStep ?? {})) at.set(Number(k), resolveClicks(doc, refs));
  applyPlayerValues(doc, sim, spec.playerValues);
  let n = 0;
  while (n < steps && !sim.ended) {
    const next = sim.step + 1;
    const clicks = new Set([...every, ...(at.get(next) ?? [])]);
    if (spec.autoPlay) for (const id of sim.autoClicks()) clicks.add(id);
    sim.advance([...clicks]);
    n++;
  }
  return n;
}

export function snapshotValues(doc: Doc, sim: Simulator) {
  const values: Record<string, number | Record<string, number>> = {};
  for (const n of doc.nodes) {
    const k = n.data.kind;
    if (k === 'pool') {
      const bag = Object.fromEntries(Object.entries(sim.pools[n.id] ?? {}).filter(([, v]) => v > 0));
      const colors = Object.keys(bag);
      values[n.data.label] = colors.length > 1 ? { total: sim.value(n.id), ...bag } : sim.value(n.id);
    } else if (k === 'register' || k === 'delay' || k === 'queue') values[n.data.label] = round(sim.value(n.id));
  }
  return values;
}

function sample(arr: number[], maxPoints: number): [number, number][] {
  if (!arr.length) return [];
  const last = arr.length - 1;
  if (arr.length <= maxPoints) return arr.map((v, i) => [i, round(v)]);
  const out: [number, number][] = [];
  for (let k = 0; k < maxPoints; k++) {
    const i = Math.round((k * last) / (maxPoints - 1));
    out.push([i, round(arr[i])]);
  }
  return out;
}

export function runSummary(doc: Doc, sim: Simulator, points = 21) {
  const series: Record<string, [number, number][]> = {};
  for (const n of doc.nodes) {
    if (!n.data.chart || !sim.history[n.id]) continue;
    series[n.data.label] = sample(sim.history[n.id], points);
  }
  const fired = sim.fired.map((id) => label(doc, id));
  return {
    step: sim.step,
    ended: sim.ended ? { by: sim.ended.label, atStep: sim.ended.step } : null,
    values: snapshotValues(doc, sim),
    lastStepFired: fired,
    series: Object.keys(series).length ? { format: '[step, value] pairs, sampled', ...series } : undefined,
    errors: Object.keys(sim.errors).length ? validate(doc) : undefined,
  };
}

export function stepSummary(doc: Doc, sim: Simulator, before: Record<string, unknown>) {
  const values = snapshotValues(doc, sim);
  const changed: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, v] of Object.entries(values)) if (JSON.stringify(before[k]) !== JSON.stringify(v)) changed[k] = { from: before[k], to: v };
  const flows: Record<string, number> = {};
  for (const [id, amt] of Object.entries(sim.flows)) {
    const e = doc.edges.find((x) => x.id === id);
    if (e && amt) flows[edgeRef(doc, e)] = amt;
  }
  return {
    step: sim.step,
    ended: sim.ended ? { by: sim.ended.label, atStep: sim.ended.step } : null,
    fired: sim.fired.map((id) => label(doc, id)),
    flows,
    changed,
    values,
  };
}

export function batchSummary(doc: Doc, r: BatchResult, points = 11) {
  const series: Record<string, unknown> = {};
  for (const n of doc.nodes) {
    const s = r.series[n.id];
    if (!s) continue;
    const t = s.mean.length - 1;
    const finals = [...(r.finals[n.id] ?? [])].sort((a, b) => a - b);
    const q = (p: number) => (finals.length ? finals[Math.min(finals.length - 1, Math.floor(p * (finals.length - 1)))] : 0);
    series[n.data.label] = {
      final: { mean: round(finals.reduce((a, b) => a + b, 0) / (finals.length || 1)), p10: round(q(0.1)), median: round(q(0.5)), p90: round(q(0.9)), min: round(finals[0] ?? 0), max: round(finals[finals.length - 1] ?? 0) },
      meanCurve: sample(s.mean, points),
      p10Curve: sample(s.p10, points),
      p90Curve: sample(s.p90, points),
      atLastStep: { step: t, mean: round(s.mean[t]) },
    };
  }
  const avg = r.endSteps.reduce((a, b) => a + b, 0) / (r.endSteps.length || 1);
  const sorted = [...r.endSteps].sort((a, b) => a - b);
  return {
    runs: r.runs,
    seconds: round(r.ms / 1000),
    endedBy: Object.fromEntries(Object.entries(r.ends).map(([k, v]) => [k, `${round((v / r.runs) * 100)}%`])),
    runLength: { mean: round(avg), min: sorted[0], median: sorted[Math.floor(sorted.length / 2)], max: sorted[sorted.length - 1] },
    series,
    note: 'Curves are [step, value] pairs. Runs that end early hold their last value. Interactive nodes are clicked by a simulated player using their autoChance.',
  };
}

export function templateList(extra: { name: string; description: string }[] = []) {
  return [...BUILTIN_TEMPLATES, ...extra].map((t) => ({ name: t.name, description: t.description }));
}
