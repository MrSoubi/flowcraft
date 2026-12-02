import { defaultEdgeData, type EdgeData, type NodeData, type NodeKind } from './engine/types';
import { edgeFromData, makeNode, type FEdge, type FNode } from './doc';

export interface Template {
  name: string;
  description: string;
  nodes: FNode[];
  edges: FEdge[];
  builtin?: boolean;
}

function T(name: string, description: string, fn: (b: ReturnType<typeof builder>) => void): Template {
  const b = builder();
  fn(b);
  return { name, description, nodes: b.nodes, edges: b.edges, builtin: true };
}

function builder() {
  const nodes: FNode[] = [];
  const edges: FEdge[] = [];
  const keys = new Map<string, string>();
  const ekeys = new Map<string, string>();
  return {
    nodes,
    edges,
    n(key: string, kind: NodeKind, x: number, y: number, d: Partial<NodeData> = {}) {
      const node = makeNode(kind, { x, y }, { label: key, ...d });
      keys.set(key, node.id);
      nodes.push(node);
    },
    r(a: string, b: string, label = '1', d: Partial<EdgeData> = {}, key?: string) {
      const e = edgeFromData(keys.get(a)!, keys.get(b)!, { ...defaultEdgeData('resource'), label, ...d });
      if (key) ekeys.set(key, e.id);
      edges.push(e);
    },
    s(a: string, b: string, role: EdgeData['role'], label: string, d: Partial<EdgeData> = {}) {
      const target = d.targetEdge ? ekeys.get(d.targetEdge) : undefined;
      const tgtNode = target ? edges.find((e) => e.id === target)!.source : keys.get(b)!;
      edges.push(edgeFromData(keys.get(a)!, tgtNode, { ...defaultEdgeData('state'), role, label, ...d, targetEdge: target }));
    },
  };
}

export const BUILTIN_TEMPLATES: Template[] = [
  T('Basic economy', 'Income, spending and a win condition', (b) => {
    b.n('Income', 'source', 0, 40);
    b.n('Gold', 'pool', 140, 40);
    b.n('Spend', 'drain', 280, 40, { activation: 'interactive', autoChance: 30 });
    b.n('Rich', 'end', 140, 170);
    b.r('Income', 'Gold', '2');
    b.r('Gold', 'Spend', '5');
    b.s('Gold', 'Rich', 'activator', '>=50');
  }),
  T('Engine building', 'Buying farms increases income (positive feedback)', (b) => {
    b.n('Income', 'source', 0, 40);
    b.n('Gold', 'pool', 150, 40, { initial: 5 });
    b.n('Buy farm', 'converter', 300, 40, { activation: 'interactive', distribution: 'all', autoChance: 60 });
    b.n('Farms', 'pool', 300, 190);
    b.r('Income', 'Gold', '1', {}, 'income');
    b.r('Gold', 'Buy farm', '5');
    b.r('Buy farm', 'Farms', '1');
    b.s('Farms', 'Income', 'modifier', '+1', { targetEdge: 'income' });
  }),
  T('Production chain', 'Wood → planks → houses', (b) => {
    b.n('Forest', 'source', 0, 40);
    b.n('Wood', 'pool', 130, 40);
    b.n('Saw', 'converter', 260, 40, { distribution: 'all' });
    b.n('Planks', 'pool', 390, 40);
    b.n('Build', 'converter', 520, 40, { distribution: 'all' });
    b.n('Houses', 'pool', 650, 40);
    b.n('Town', 'end', 650, 170);
    b.r('Forest', 'Wood', '2');
    b.r('Wood', 'Saw', '3');
    b.r('Saw', 'Planks', '1');
    b.r('Planks', 'Build', '4');
    b.r('Build', 'Houses', '1');
    b.s('Houses', 'Town', 'activator', '>=5');
  }),
  T('Loot table', 'Random gate with drop rates', (b) => {
    b.n('Open chest', 'source', 0, 100, { activation: 'interactive', autoChance: 100 });
    b.n('Roll', 'gate', 140, 104, { gateType: 'random' });
    b.n('Common', 'pool', 290, 0, { color: 'default' });
    b.n('Rare', 'pool', 290, 100, { color: 'blue' });
    b.n('Epic', 'pool', 290, 200, { color: 'purple' });
    b.r('Open chest', 'Roll', '1');
    b.r('Roll', 'Common', '70%');
    b.r('Roll', 'Rare', '25%');
    b.r('Roll', 'Epic', '5%');
  }),
  T('Build queue', 'Units take 3 steps each to train', (b) => {
    b.n('Gold mine', 'source', 0, 40);
    b.n('Gold', 'pool', 130, 40);
    b.n('Train', 'converter', 260, 40, { activation: 'interactive', distribution: 'all', autoChance: 50 });
    b.n('Barracks', 'queue', 390, 42, { delay: '3' });
    b.n('Army', 'pool', 520, 40);
    b.r('Gold mine', 'Gold', '1');
    b.r('Gold', 'Train', '3');
    b.r('Train', 'Barracks', '1');
    b.r('Barracks', 'Army', '1');
  }),
  T('Trade', 'Two players swap colored resources', (b) => {
    b.n('Alice', 'pool', 0, 40, { initial: 10, color: 'red' });
    b.n('Market', 'trader', 150, 43, { activation: 'interactive', autoChance: 50 });
    b.n('Bob', 'pool', 300, 40, { initial: 10, color: 'blue' });
    b.r('Alice', 'Market', '2', { color: 'red' });
    b.r('Bob', 'Market', '1', { color: 'blue' });
    b.r('Market', 'Bob', '1', { color: 'red' });
    b.r('Market', 'Alice', '1', { color: 'blue' });
  }),
  T('Player knob', 'Interactive register controls a tax rate', (b) => {
    b.n('Tax', 'register', 0, 0, { activation: 'interactive', initial: 2, min: 0, max: 5 });
    b.n('Citizens', 'source', 0, 120);
    b.n('Treasury', 'pool', 160, 120);
    b.n('Unrest', 'pool', 160, 0);
    b.n('Grumble', 'source', 300, 0);
    b.r('Citizens', 'Treasury', '0', {}, 'tax');
    b.r('Grumble', 'Unrest', '0', {}, 'unrest');
    b.s('Tax', 'Citizens', 'modifier', '+1', { targetEdge: 'tax' });
    b.s('Tax', 'Grumble', 'modifier', '+0.25', { targetEdge: 'unrest' });
  }),
];

const USER_KEY = 'flowcraft:templates';

export function loadUserTemplates(): Template[] {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function saveUserTemplates(list: Template[]) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}
