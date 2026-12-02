import { useReactFlow } from '@xyflow/react';
import { useState } from 'react';
import { defaultNodeData, type NodeKind } from '../engine/types';
import { Shape, SIZES } from '../nodes/Nodes';
import { useApp } from '../store';
import { askText } from '../ui';
import { BUILTIN_TEMPLATES, loadUserTemplates, saveUserTemplates, type Template } from '../templates';

const ITEMS: { kind: NodeKind; label: string }[] = [
  { kind: 'pool', label: 'Pool' },
  { kind: 'source', label: 'Source' },
  { kind: 'drain', label: 'Drain' },
  { kind: 'converter', label: 'Converter' },
  { kind: 'trader', label: 'Trader' },
  { kind: 'gate', label: 'Gate' },
  { kind: 'register', label: 'Register' },
  { kind: 'delay', label: 'Delay' },
  { kind: 'queue', label: 'Queue' },
  { kind: 'end', label: 'End' },
  { kind: 'note', label: 'Note' },
  { kind: 'group', label: 'Group' },
];

/** The node's real canvas shape, scaled down, so the palette reads like the diagram. */
function KindIcon({ kind }: { kind: NodeKind }) {
  if (kind === 'note')
    return (
      <svg className="pi-icon" viewBox="0 0 56 56" aria-hidden="true">
        <path d="M10,12 h36 v22 l-10,10 h-26 z" fill="var(--node-bg)" stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" />
        <path d="M46,34 h-10 v10 M17,21 h22 M17,29 h14" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (kind === 'group')
    return (
      <svg className="pi-icon" viewBox="0 0 56 56" aria-hidden="true">
        <rect x={7} y={12} width={42} height={32} rx={5} fill="none" stroke="currentColor" strokeWidth={2.5} strokeDasharray="6 5" />
      </svg>
    );
  const [w, h] = SIZES[kind];
  return (
    <svg className="pi-icon" viewBox={`-2 -2 ${w + 4} ${h + 4}`} aria-hidden="true">
      <Shape kind={kind} w={w} h={h} stroke="currentColor" data={defaultNodeData(kind)} />
    </svg>
  );
}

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

  const saveTemplate = async () => {
    const s = useApp.getState();
    const nodes = s.nodes.filter((n) => n.selected);
    if (!nodes.length) return;
    const name = await askText('Save selection as template', { label: 'Template name', value: 'My template' });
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
            <KindIcon kind={it.kind} />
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
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                e.stopPropagation();
                insertFragment(t.nodes, t.edges, center());
              }
            }}
            draggable
            onDragStart={(e) => e.dataTransfer.setData('application/flowcraft-template', t.name)}
            onClick={() => insertFragment(t.nodes, t.edges, center())}
            title={t.description}
          >
            <span className="template-text">
              <span>{t.name}</span>
              <span className="template-desc">{t.description}</span>
            </span>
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
