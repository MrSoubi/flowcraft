import { describe, expect, it } from 'vitest';
import { compile, parseCondition } from './expr';
import { Rng } from './rng';
import { Simulator } from './sim';
import { runBatch } from './batch';
import {
  defaultEdgeData,
  defaultNodeData,
  defaultSettings,
  type EdgeData,
  type Model,
  type NodeData,
  type NodeKind,
} from './types';

// ---- tiny builder ----
function build() {
  const m: Model = { nodes: [], edges: [], globals: [], colors: [], settings: defaultSettings() };
  let eid = 0;
  const api = {
    m,
    node(id: string, kind: NodeKind, d: Partial<NodeData> = {}) {
      m.nodes.push({ id, data: { ...defaultNodeData(kind), label: id, ...d } });
      return api;
    },
    res(source: string, target: string, label = '1', d: Partial<EdgeData> = {}) {
      m.edges.push({ id: `e${eid++}`, source, target, data: { ...defaultEdgeData('resource'), label, ...d } });
      return api;
    },
    state(source: string, target: string, role: EdgeData['role'], label: string, d: Partial<EdgeData> = {}) {
      const id = `s${eid++}`;
      m.edges.push({ id, source, target, data: { ...defaultEdgeData('state'), role, label, ...d } });
      return api;
    },
    lastEdge() {
      return m.edges[m.edges.length - 1].id;
    },
  };
  return api;
}

const run = (sim: Simulator, n: number, clicks: string[] = []) => {
  for (let i = 0; i < n; i++) sim.advance(clicks);
};

describe('expressions', () => {
  const rng = new Rng(42);
  const env = (n: string) => ({ gold: 10, lvl: 3 } as Record<string, number>)[n];
  it('arithmetic and precedence', () => {
    expect(compile('1 + 2 * 3').eval(env, rng)).toBe(7);
    expect(compile('(1 + 2) * 3').eval(env, rng)).toBe(9);
    expect(compile('2 ^ 3 ^ 2').eval(env, rng)).toBe(512);
    expect(compile('-gold + lvl*2').eval(env, rng)).toBe(-4);
    expect(compile('max(1, gold, 4)').eval(env, rng)).toBe(10);
  });
  it('dice and ranges stay in bounds', () => {
    for (let i = 0; i < 200; i++) {
      const d = compile('2D6').eval(env, rng);
      expect(d).toBeGreaterThanOrEqual(2);
      expect(d).toBeLessThanOrEqual(12);
      const r = compile('3..5').eval(env, rng);
      expect([3, 4, 5]).toContain(r);
    }
  });
  it('syntax errors throw', () => {
    expect(() => compile('1 +')).toThrow();
    expect(() => compile('2 $ 3')).toThrow();
  });
  it('conditions', () => {
    const e = () => undefined;
    expect(parseCondition('>=5')(5, e, rng)).toBe(true);
    expect(parseCondition('<3')(3, e, rng)).toBe(false);
    expect(parseCondition('3..7')(7, e, rng)).toBe(true);
    expect(parseCondition('!=0')(0, e, rng)).toBe(false);
    expect(parseCondition('4')(4, e, rng)).toBe(true);
  });
});

describe('basic flow', () => {
  it('source fills a pool every step', () => {
    const b = build().node('src', 'source').node('gold', 'pool').res('src', 'gold', '2');
    const sim = new Simulator(b.m);
    run(sim, 5);
    expect(sim.value('gold')).toBe(10);
    expect(sim.history.gold).toEqual([0, 2, 4, 6, 8, 10]);
  });

  it('fractional rates accumulate', () => {
    const b = build().node('src', 'source').node('p', 'pool').res('src', 'p', '0.5');
    const sim = new Simulator(b.m);
    run(sim, 4);
    expect(sim.value('p')).toBe(2);
  });

  it('interval connections flow every N steps', () => {
    const b = build().node('src', 'source').node('p', 'pool').res('src', 'p', '1', { interval: 3 });
    const sim = new Simulator(b.m);
    run(sim, 7);
    expect(sim.value('p')).toBe(3); // steps 1, 4, 7
  });

  it('capacity limits a pool', () => {
    const b = build().node('src', 'source').node('p', 'pool', { capacity: 5 }).res('src', 'p', '3');
    const sim = new Simulator(b.m);
    run(sim, 4);
    expect(sim.value('p')).toBe(5);
  });

  it('drain pulls from a pool, never below zero', () => {
    const b = build().node('p', 'pool', { initial: 5 }).node('d', 'drain').res('p', 'd', '2');
    const sim = new Simulator(b.m);
    run(sim, 4);
    expect(sim.value('p')).toBe(0);
  });

  it('push pool sends its own contents', () => {
    const b = build()
      .node('a', 'pool', { initial: 3, activation: 'automatic', mode: 'push' })
      .node('b', 'pool')
      .res('a', 'b', '2');
    const sim = new Simulator(b.m);
    run(sim, 1);
    expect([sim.value('a'), sim.value('b')]).toEqual([1, 2]);
    run(sim, 1);
    expect([sim.value('a'), sim.value('b')]).toEqual([0, 3]);
  });

  it('pull "all" moves nothing unless every input is satisfied', () => {
    const b = build()
      .node('a', 'pool', { initial: 5 })
      .node('b', 'pool', { initial: 1 })
      .node('c', 'pool', { activation: 'automatic', distribution: 'all' })
      .res('a', 'c', '2')
      .res('b', 'c', '2');
    const sim = new Simulator(b.m);
    run(sim, 1);
    expect([sim.value('a'), sim.value('b'), sim.value('c')]).toEqual([5, 1, 0]);
  });

  it('"all" label takes the whole pool', () => {
    const b = build().node('a', 'pool', { initial: 7 }).node('d', 'drain').res('a', 'd', 'all');
    const sim = new Simulator(b.m);
    run(sim, 1);
    expect(sim.value('a')).toBe(0);
  });

  it('interactive nodes only fire when clicked', () => {
    const b = build().node('src', 'source', { activation: 'interactive' }).node('p', 'pool').res('src', 'p', '1');
    const sim = new Simulator(b.m);
    run(sim, 3);
    expect(sim.value('p')).toBe(0);
    sim.advance(['src']);
    expect(sim.value('p')).toBe(1);
  });

  it('on-start nodes fire only on step 1', () => {
    const b = build().node('src', 'source', { activation: 'onstart' }).node('p', 'pool').res('src', 'p', '4');
    const sim = new Simulator(b.m);
    run(sim, 3);
    expect(sim.value('p')).toBe(4);
  });
});

describe('converter, trader, gates', () => {
  it('converter consumes inputs and produces outputs', () => {
    const b = build()
      .node('wood', 'pool', { initial: 7 })
      .node('conv', 'converter', { distribution: 'all' })
      .node('planks', 'pool')
      .res('wood', 'conv', '3')
      .res('conv', 'planks', '1');
    const sim = new Simulator(b.m);
    run(sim, 3);
    expect(sim.value('wood')).toBe(1);
    expect(sim.value('planks')).toBe(2);
  });

  it('converter with "any" collects over several steps', () => {
    const b = build()
      .node('src', 'source')
      .node('buf', 'pool')
      .node('conv', 'converter', { distribution: 'any' })
      .node('out', 'pool')
      .res('src', 'buf', '1')
      .res('buf', 'conv', '3')
      .res('conv', 'out', '1');
    const sim = new Simulator(b.m);
    run(sim, 4);
    expect(sim.value('out')).toBe(1);
  });

  it('trader swaps colors between two pools', () => {
    const b = build()
      .node('a', 'pool', { initial: 5, color: 'red' })
      .node('b', 'pool', { initial: 5, color: 'blue' })
      .node('t', 'trader', { activation: 'automatic' })
      .res('a', 't', '1', { color: 'red' })
      .res('b', 't', '1', { color: 'blue' })
      .res('t', 'b', '1', { color: 'red' })
      .res('t', 'a', '1', { color: 'blue' });
    const sim = new Simulator(b.m);
    run(sim, 2);
    expect(sim.pools.a).toEqual({ red: 3, blue: 2 });
    expect(sim.pools.b).toEqual({ red: 2, blue: 3 });
  });

  it('deterministic gate splits by weight', () => {
    const b = build()
      .node('src', 'source')
      .node('g', 'gate')
      .node('x', 'pool')
      .node('y', 'pool')
      .res('src', 'g', '4')
      .res('g', 'x', '3')
      .res('g', 'y', '1');
    const sim = new Simulator(b.m);
    run(sim, 5);
    expect([sim.value('x'), sim.value('y')]).toEqual([15, 5]);
  });

  it('random gate with percentages loses the remainder', () => {
    const b = build()
      .node('src', 'source')
      .node('g', 'gate', { gateType: 'random' })
      .node('x', 'pool')
      .res('src', 'g', '1000')
      .res('g', 'x', '30%');
    const sim = new Simulator(b.m);
    run(sim, 1);
    expect(sim.value('x')).toBeGreaterThan(240);
    expect(sim.value('x')).toBeLessThan(360);
  });
});

describe('state connections', () => {
  it('modifier on a connection scales its rate', () => {
    const b = build()
      .node('farms', 'pool', { initial: 3 })
      .node('src', 'source')
      .node('food', 'pool')
      .res('src', 'food', '1');
    const target = b.lastEdge();
    b.state('farms', 'src', 'modifier', '+2', { targetEdge: target });
    const sim = new Simulator(b.m);
    run(sim, 2);
    expect(sim.value('food')).toBe(14); // (1 + 2*3) * 2
  });

  it('modifier on a register and formulas referencing pools', () => {
    const b = build()
      .node('gold', 'pool', { initial: 4 })
      .node('bonus', 'register', { formula: 'gold * 2' })
      .node('lvl', 'pool', { initial: 1 })
      .state('lvl', 'bonus', 'modifier', '+10');
    const sim = new Simulator(b.m);
    expect(sim.value('bonus')).toBe(18);
  });

  it('activator gates a node', () => {
    const b = build()
      .node('src', 'source')
      .node('gold', 'pool')
      .node('d', 'drain')
      .res('src', 'gold', '1')
      .res('gold', 'd', '5')
      .state('gold', 'd', 'activator', '>=5');
    const sim = new Simulator(b.m);
    run(sim, 4);
    expect(sim.value('gold')).toBe(4);
    run(sim, 1); // drain sees 4 at start of step 5 -> waits; gold becomes 5
    run(sim, 1); // drain fires: 5 - 5, +1
    expect(sim.value('gold')).toBe(1);
  });

  it('trigger fires the target in the same step', () => {
    const b = build()
      .node('btn', 'source', { activation: 'interactive' })
      .node('clicks', 'pool')
      .node('rewardSrc', 'source', { activation: 'passive' })
      .node('reward', 'pool')
      .res('btn', 'clicks', '1')
      .res('rewardSrc', 'reward', '10')
      .state('btn', 'rewardSrc', 'trigger', '');
    const sim = new Simulator(b.m);
    sim.advance(['btn']);
    expect([sim.value('clicks'), sim.value('reward')]).toEqual([1, 10]);
    sim.advance();
    expect(sim.value('reward')).toBe(10);
  });

  it('end condition stops the run', () => {
    const b = build()
      .node('src', 'source')
      .node('gold', 'pool')
      .node('win', 'end', { label: 'Win' })
      .res('src', 'gold', '1')
      .state('gold', 'win', 'activator', '>=3');
    const sim = new Simulator(b.m);
    run(sim, 10);
    expect(sim.ended).toEqual({ nodeId: 'win', label: 'Win', step: 3 });
    expect(sim.step).toBe(3);
  });

  it('max steps ends the run', () => {
    const b = build().node('src', 'source').node('p', 'pool').res('src', 'p');
    b.m.settings.maxSteps = 5;
    const sim = new Simulator(b.m);
    run(sim, 20);
    expect(sim.ended?.label).toBe('Max steps');
    expect(sim.value('p')).toBe(5);
  });
});

describe('delays and queues', () => {
  it('delay holds resources N steps', () => {
    const b = build()
      .node('src', 'source', { activation: 'onstart' })
      .node('d', 'delay', { delay: '2' })
      .node('p', 'pool')
      .res('src', 'd', '3')
      .res('d', 'p', '1');
    const sim = new Simulator(b.m);
    run(sim, 2);
    expect(sim.value('p')).toBe(0);
    run(sim, 1);
    expect(sim.value('p')).toBe(3);
  });

  it('queue releases one unit at a time', () => {
    const b = build()
      .node('src', 'source', { activation: 'onstart' })
      .node('q', 'queue', { delay: '1' })
      .node('p', 'pool')
      .res('src', 'q', '3')
      .res('q', 'p', '1');
    const sim = new Simulator(b.m);
    run(sim, 2);
    expect(sim.value('p')).toBe(1);
    run(sim, 2);
    expect(sim.value('p')).toBe(3);
  });
});

describe('determinism and errors', () => {
  it('same seed gives the same run', () => {
    const mk = () => build().node('src', 'source').node('p', 'pool').res('src', 'p', 'D6');
    const a = new Simulator(mk().m, 9);
    const b = new Simulator(mk().m, 9);
    run(a, 50);
    run(b, 50);
    expect(a.history.p).toEqual(b.history.p);
  });

  it('reports bad labels instead of crashing', () => {
    const b = build().node('src', 'source').node('p', 'pool').res('src', 'p', '2 +').res('src', 'p', 'nope * 2');
    const sim = new Simulator(b.m);
    run(sim, 2);
    expect(Object.keys(sim.errors)).toHaveLength(2);
    expect(sim.value('p')).toBe(0);
  });
});

describe('batch', () => {
  it('aggregates runs', () => {
    const b = build()
      .node('src', 'source')
      .node('gold', 'pool')
      .node('win', 'end', { label: 'Win' })
      .res('src', 'gold', 'D6')
      .state('gold', 'win', 'activator', '>=20');
    const r = runBatch(b.m, 200);
    expect(r.ends.Win).toBe(200);
    expect(r.series.gold.mean[1]).toBeGreaterThan(2.5);
    expect(r.series.gold.mean[1]).toBeLessThan(4.5);
    expect(Math.min(...r.endSteps)).toBeGreaterThanOrEqual(4);
  });
});

describe('regressions', () => {
  it('converter does not convert for free when an input asks for nothing', () => {
    const interval = build()
      .node('p', 'pool', { initial: 100 })
      .node('conv', 'converter')
      .node('out', 'pool')
      .res('p', 'conv', '5', { interval: 4 })
      .res('conv', 'out', '1');
    const a = new Simulator(interval.m);
    run(a, 8);
    expect(a.value('out')).toBe(2);
    expect(a.value('p')).toBe(90);

    const chance = build()
      .node('p', 'pool', { initial: 100 })
      .node('conv', 'converter')
      .node('out', 'pool')
      .res('p', 'conv', '10%')
      .res('conv', 'out', '1');
    const c = new Simulator(chance.m);
    run(c, 50);
    expect(c.value('out')).toBe(100 - c.value('p'));
  });

  it('"all" counts colour-filtered and any-colour amounts against the same pool', () => {
    const b = build()
      .node('p', 'pool', { initial: 5, color: 'red' })
      .node('d', 'drain', { distribution: 'all' })
      .res('p', 'd', '4', { color: 'red' })
      .res('p', 'd', '4');
    const sim = new Simulator(b.m);
    run(sim, 1);
    expect(sim.value('p')).toBe(5);
  });

  it('a firing that moves nothing does not fire triggers', () => {
    const b = build()
      .node('src', 'source')
      .node('p', 'pool')
      .node('bonus', 'source', { activation: 'passive' })
      .node('q', 'pool')
      .res('src', 'p', '10%')
      .res('bonus', 'q', '1')
      .state('src', 'bonus', 'trigger', '');
    const sim = new Simulator(b.m);
    run(sim, 50);
    expect(sim.value('q')).toBe(sim.value('p'));
  });

  it('flags unknown functions, bad arity and unknown names in conditions before running', () => {
    const b = build()
      .node('src', 'source')
      .node('p', 'pool')
      .node('win', 'end')
      .res('src', 'p', 'foo(2)')
      .res('src', 'p', 'pow(2)')
      .state('p', 'win', 'activator', '>= nope');
    expect(Object.keys(new Simulator(b.m).errors)).toHaveLength(3);
  });

  it('a node named like a dice roll wins over the dice', () => {
    const b = build().node('D6', 'pool', { initial: 3 }).node('r', 'register', { formula: 'D6 * 2' });
    expect(new Simulator(b.m).value('r')).toBe(6);
  });

  it('flags formulas that reference a label shared by several nodes', () => {
    const b = build()
      .node('a', 'pool', { label: 'Gold', initial: 1 })
      .node('b', 'pool', { label: 'Gold', initial: 7 })
      .node('r', 'register', { formula: 'Gold' });
    expect(new Simulator(b.m).errors.r).toMatch(/Several nodes/);
  });

  it('starting amount is limited by capacity', () => {
    const b = build().node('p', 'pool', { initial: 50, capacity: 10 });
    expect(new Simulator(b.m).value('p')).toBe(10);
  });
});
