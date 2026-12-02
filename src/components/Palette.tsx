import { useReactFlow } from '@xyflow/react';
import { useState } from 'react';
import type { NodeKind } from '../engine/types';
import { SIZES } from '../nodes/Nodes';
import { useApp } from '../store';
import { BUILTIN_TEMPLATES, loadUserTemplates, saveUserTemplates, type Template } from '../templates';

const ITEMS: { kind: NodeKind; label: string; icon: string }[] = [
  { kind: 'pool', label: 'Pool', icon: '○' },
  { kind: 'source', label: 'Source', icon: '△' },
  { kind: 'drain', label: 'Drain', icon: '▽' },
  { kind: 'converter', label: 'Converter', icon: '▷' },
  { kind: 'trader', label: 'Trader', icon: '⋈' },
  { kind: 'gate', label: 'Gate', icon: '◇' },
  { kind: 'register', label: 'Register', icon: '▭' },
  { kind: 'delay', label: 'Delay', icon: '◔' },
  { kind: 'queue', label: 'Queue', icon: '≡' },
  { kind: 'end', label: 'End', icon: '■' },
  { kind: 'note', label: 'Note', icon: '✎' },
  { kind: 'group', label: 'Group', icon: '⬚' },
];

export function Palette() {
  const rf = useReactFlow();
  const addNode = useApp((s) => s.addNode);
  const insertFragment = useApp((s) => s.insertFragment);
  const [user, setUser] = useState<Template[]>(loadUserTemplates);
  const hasSelection = useApp((s) => s.nodes.some((n) => n.selected));

  const center = () => {
    const el = document.querySelector('.canvas')!.getBoundingClientRect();
    return rf.screenToFlowPosition({ x: el.left + el.width / 2, y: el.top + el.height / 2 });
  };

  const add = (kind: NodeKind) => {
    const c = center();
    const [w, h] = SIZES[kind] ?? (kind === 'group' ? [320, 220] : [160, 60]);
    const base = { x: Math.round((c.x - w / 2) / 10) * 10, y: Math.round((c.y - h / 2) / 10) * 10 };
    const others = useApp.getState().nodes.filter((n) => n.type !== 'frame');
    // room for the node plus its label and a connection
    const free = (x: number, y: number) =>
      !others.some((n) => {
        const nw = n.measured?.width ?? 60;
        const nh = n.measured?.height ?? 60;
        return x < n.position.x + nw + 30 && x + w + 30 > n.position.x && y < n.position.y + nh + 40 && y + h + 40 > n.position.y;
      });
    // nearest free spot around the centre of the view
    let pos = base;
    search: for (let ring = 0; ring < 12; ring++)
      for (let dy = -ring; dy <= ring; dy++)
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const x = base.x + dx * 90;
          const y = base.y + dy * 90;
          if (kind === 'group' || free(x, y)) {
            pos = { x, y };
            break search;
          }
        }
    addNode(kind, pos);
  };

  const saveTemplate = () => {
    const s = useApp.getState();
    const nodes = s.nodes.filter((n) => n.selected);
    if (!nodes.length) return;
    const name = prompt('Template name?', 'My template');
    if (!name) return;
    const ids = new Set(nodes.map((n) => n.id));
    const edges = s.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
    const list = [...user.filter((t) => t.name !== name), { name, description: `${nodes.length} nodes`, nodes: structuredClone(nodes), edges: structuredClone(edges) }];
    setUser(list);
    saveUserTemplates(list);
  };

  const removeTemplate = (name: string) => {
    const list = user.filter((t) => t.name !== name);
    setUser(list);
    saveUserTemplates(list);
  };

  return (
    <aside className="palette">
      <div className="section-title">Nodes</div>
      <div className="palette-grid">
        {ITEMS.map((it) => (
          <button
            key={it.kind}
            className="palette-item"
            draggable
            onDragStart={(e) => e.dataTransfer.setData('application/flowcraft-node', it.kind)}
            onClick={() => add(it.kind)}
            title={`Add ${it.label} (click or drag)`}
          >
            <span className="pi-icon">{it.icon}</span>
            <span>{it.label}</span>
          </button>
        ))}
      </div>
      <div className="section-title">Templates</div>
      <div className="templates">
        {[...BUILTIN_TEMPLATES, ...user].map((t) => (
          <div
            key={t.name}
            className="template"
            draggable
            onDragStart={(e) => e.dataTransfer.setData('application/flowcraft-template', t.name)}
            onClick={() => insertFragment(t.nodes, t.edges, center())}
            title={t.description}
          >
            <span>{t.name}</span>
            {!t.builtin && (
              <button
                className="icon"
                title="Delete template"
                onClick={(e) => {
                  e.stopPropagation();
                  removeTemplate(t.name);
                }}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      <button className="save-tpl" disabled={!hasSelection} onClick={saveTemplate}>
        Save selection as template
      </button>
    </aside>
  );
}
