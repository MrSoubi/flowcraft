/**
 * Plain document model shared by the app, the agent command layer and the headless MCP server.
 * No React / React Flow runtime imports here (types only).
 */
import type { Edge, Node, XYPosition } from '@xyflow/react';
import {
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

export type FNode = Node<NodeData>;
export type FEdge = Edge<EdgeData>;

export interface Doc {
  format: 'flowcraft';
  version: 1;
  nodes: FNode[];
  edges: FEdge[];
  globals: GlobalVar[];
  colors: ResourceColor[];
  settings: Settings;
}

export const DEFAULT_COLORS: ResourceColor[] = [
  { name: 'default', hex: '' },
  { name: 'gold', hex: '#d4a017' },
  { name: 'red', hex: '#d64545' },
  { name: 'blue', hex: '#3b7dd8' },
  { name: 'green', hex: '#3fa34d' },
  { name: 'purple', hex: '#8e5bd0' },
];

let idCounter = Date.now() % 100000;
export const newId = (p: string) => `${p}${(idCounter++).toString(36)}`;

export const nodeType = (kind: NodeKind) => (kind === 'note' ? 'note' : kind === 'group' ? 'frame' : 'mach');

export function makeNode(kind: NodeKind, pos: XYPosition, data?: Partial<NodeData>): FNode {
  const n: FNode = {
    id: newId('n'),
    type: nodeType(kind),
    position: pos,
    data: { ...defaultNodeData(kind), ...data },
  };
  if (kind === 'group') {
    n.style = { width: 320, height: 220 };
    n.zIndex = -1;
  }
  return n;
}

export function edgeFromData(source: string, target: string, data: EdgeData): FEdge {
  return { id: newId('e'), source, target, type: data.kind, data };
}

export function emptyDoc(): Doc {
  return {
    format: 'flowcraft',
    version: 1,
    nodes: [],
    edges: [],
    globals: [],
    colors: structuredClone(DEFAULT_COLORS),
    settings: defaultSettings(),
  };
}

export function parseDoc(text: string): Doc {
  const doc = JSON.parse(text);
  if (doc?.format !== 'flowcraft' || !Array.isArray(doc.nodes)) throw new Error('Not a Flowcraft diagram');
  return {
    ...emptyDoc(),
    ...doc,
    settings: { ...defaultSettings(), ...doc.settings },
    colors: doc.colors?.length ? doc.colors : structuredClone(DEFAULT_COLORS),
  };
}

export function docToModel(d: Pick<Doc, 'nodes' | 'edges' | 'globals' | 'colors' | 'settings'>): Model {
  return {
    nodes: d.nodes.map((n) => ({ id: n.id, data: n.data })),
    edges: d.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, data: e.data as EdgeData })),
    globals: d.globals,
    colors: d.colors,
    settings: d.settings,
  };
}
