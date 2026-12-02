export type NodeKind =
  | 'pool'
  | 'source'
  | 'drain'
  | 'converter'
  | 'trader'
  | 'gate'
  | 'register'
  | 'delay'
  | 'queue'
  | 'end'
  | 'note'
  | 'group';

export type Activation = 'passive' | 'automatic' | 'interactive' | 'onstart';
export type FlowMode = 'pull' | 'push';
export type Distribution = 'any' | 'all';
export type GateType = 'deterministic' | 'random';
export type StateRole = 'modifier' | 'trigger' | 'activator';

export interface NodeData {
  kind: NodeKind;
  /** Display label; also the identifier used in formulas (sanitized). */
  label: string;
  activation: Activation;
  mode: FlowMode;
  distribution: Distribution;
  /** Resource color name produced / stored by default. */
  color: string;
  /** Pool: starting amount (of `color`). */
  initial: number;
  /** Pool: capacity, -1 = unlimited. */
  capacity: number;
  gateType: GateType;
  /** Register formula. */
  formula: string;
  /** Register: interactive bounds. */
  min: number;
  max: number;
  /** Delay / queue: steps to hold (expression). */
  delay: string;
  /** Show in live chart and batch results. */
  chart: boolean;
  /** Auto-play / batch: % chance a simulated player clicks this interactive node each step. */
  autoChance: number;
  /** Note text. */
  text?: string;
  [key: string]: unknown;
}

export interface EdgeData {
  kind: 'resource' | 'state';
  label: string;
  /** Resource color filter ('' = any). For state edges: which color of a pool to read. */
  color: string;
  /** Resource edges: only flow every N steps (1 = every step). */
  interval: number;
  role: StateRole;
  /** State modifier targeting a resource connection (edge id). */
  targetEdge?: string;
  [key: string]: unknown;
}

export interface ModelNode {
  id: string;
  data: NodeData;
}

export interface ModelEdge {
  id: string;
  source: string;
  target: string;
  data: EdgeData;
}

export interface ResourceColor {
  name: string;
  hex: string;
}

export interface Settings {
  maxSteps: number;
  seed: number;
  timeMode: 'sync' | 'turn';
  actionsPerTurn: number; // 0 = unlimited
  stepsPerSecond: number;
}

export interface GlobalVar {
  name: string;
  value: number;
}

export interface Model {
  nodes: ModelNode[];
  edges: ModelEdge[];
  globals: GlobalVar[];
  colors: ResourceColor[];
  settings: Settings;
}

export const DEFAULT_COLOR = 'default';

export function defaultNodeData(kind: NodeKind): NodeData {
  const base: NodeData = {
    kind,
    label: kind === 'end' ? 'End' : kind[0].toUpperCase() + kind.slice(1),
    activation: 'passive',
    mode: 'pull',
    distribution: 'any',
    color: DEFAULT_COLOR,
    initial: 0,
    capacity: -1,
    gateType: 'deterministic',
    formula: '0',
    min: 0,
    max: 10,
    delay: '1',
    chart: kind === 'pool' || kind === 'register',
    autoChance: 50,
  };
  switch (kind) {
    case 'source':
    case 'drain':
    case 'converter':
      base.activation = 'automatic';
      break;
    case 'note':
      base.text = 'Note';
      base.label = 'Note';
      break;
    case 'group':
      base.label = 'Group';
      break;
  }
  return base;
}

export function defaultEdgeData(kind: 'resource' | 'state'): EdgeData {
  return {
    kind,
    label: kind === 'resource' ? '1' : '+1',
    color: '',
    interval: 1,
    role: 'modifier',
  };
}

export function defaultSettings(): Settings {
  return { maxSteps: 100, seed: 1, timeMode: 'sync', actionsPerTurn: 0, stepsPerSecond: 4 };
}

/** Identifier used to reference a node in formulas. */
export function identOf(label: string): string {
  const s = label.trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!s) return '';
  return /^[0-9]/.test(s) ? '_' + s : s;
}
