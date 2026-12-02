import { describe, expect, it } from 'vitest';
import { emptyDoc } from '../doc';
import { applyEdit, describe as describeDoc, findEdge } from './commands';
import { createHeadless } from './headless';

const build = () => {
  const { doc } = applyEdit(emptyDoc(), 'edit', {
    operations: [
      { op: 'add_node', kind: 'source', label: 'Mine' },
      { op: 'add_node', kind: 'pool', label: 'Gold' },
      { op: 'add_node', kind: 'converter', label: 'Buy pick', activation: 'interactive', distribution: 'all' },
      { op: 'add_node', kind: 'pool', label: 'Picks' },
      { op: 'connect', from: 'Mine', to: 'Gold' },
      { op: 'connect', from: 'Gold', to: 'Buy pick', label: '10' },
      { op: 'connect', from: 'Buy pick', to: 'Picks' },
      { op: 'connect', from: 'Picks', modifies: 'Mine -> Gold', label: '+1' },
    ],
  });
  return doc;
};

describe('agent commands', () => {
  it('builds a diagram from labels', () => {
    const d = describeDoc(build());
    expect(d.nodes.map((n) => n.label)).toEqual(['Mine', 'Gold', 'Buy pick', 'Picks']);
    expect(d.connections.map((c) => c.ref)).toEqual(['Mine -> Gold', 'Gold -> Buy pick', 'Buy pick -> Picks', 'Picks ~> [Mine -> Gold]']);
    expect(d.errors).toEqual({});
  });

  it('edit is atomic: a failing op applies nothing', () => {
    const doc = build();
    expect(() =>
      applyEdit(doc, 'edit', { operations: [{ op: 'add_node', kind: 'pool', label: 'X' }, { op: 'connect', from: 'X', to: 'Missing' }] }),
    ).toThrow(/operations\[1\].*No node "Missing"/);
    expect(doc.nodes).toHaveLength(4);
  });

  it('labels stay unique and references resolve case-insensitively', () => {
    const { doc, result } = applyEdit(build(), 'add_node', { kind: 'pool', label: 'Gold' });
    expect((result as { label: string }).label).toBe('Gold 2');
    expect(findEdge(doc, 'mine -> gold').data?.label).toBe('1');
  });

  it('rejects bad values with helpful messages', () => {
    expect(() => applyEdit(build(), 'update_node', { node: 'Gold', activation: 'sometimes' })).toThrow(/passive, automatic/);
    expect(() => applyEdit(build(), 'connect', { from: 'Gold', to: 'Gold' })).toThrow(/itself/);
  });

  it('deleting a node removes its connections and dangling modifiers', () => {
    const { doc, result } = applyEdit(build(), 'delete', { items: ['Gold'] });
    expect(result).toEqual({ removedNodes: 1, removedConnections: 3 });
    expect(doc.edges.map((e) => e.id)).toHaveLength(1);
  });

  it('headless backend simulates, steps and batches', async () => {
    const files = new Map<string, string>();
    const h = createHeadless({ read: async (p) => files.get(p)!, write: async (p, t) => void files.set(p, t) });
    await h.call('new_diagram', { path: '/t.json' });
    for (const op of [
      ['add_node', { kind: 'source', label: 'Mine' }],
      ['add_node', { kind: 'pool', label: 'Gold' }],
      ['add_node', { kind: 'end', label: 'Rich' }],
      ['connect', { from: 'Mine', to: 'Gold', label: '2' }],
      ['connect', { from: 'Gold', to: 'Rich', type: 'state', label: '>=10' }],
    ] as const)
      await h.call(op[0], op[1]);
    const run = (await h.call('run_simulation', {})) as { ended: { by: string; atStep: number } };
    expect(run.ended).toEqual({ by: 'Rich', atStep: 5 });
    await h.call('reset_simulation', {});
    const step = (await h.call('step_simulation', { steps: 2 })) as { step: number; values: Record<string, number> };
    expect(step.values.Gold).toBe(4);
    const batch = (await h.call('run_batch', { runs: 20 })) as { endedBy: Record<string, string> };
    expect(batch.endedBy.Rich).toBe('100%');
    await h.call('save_diagram', {});
    expect(JSON.parse(files.get('/t.json')!).nodes).toHaveLength(3);
  });
});
