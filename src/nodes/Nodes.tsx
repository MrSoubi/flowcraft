import { Handle, NodeResizer, Position, useConnection, type NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { InlineEdit } from '../components/InlineEdit';
import { DEFAULT_COLOR, type NodeData, type NodeKind } from '../engine/types';
import { colorHex, useApp, type FNode } from '../store';
import { useUi } from '../ui';

export const SIZES: Record<string, [number, number]> = {
  pool: [56, 56],
  source: [56, 50],
  drain: [56, 50],
  converter: [58, 50],
  trader: [62, 50],
  gate: [48, 48],
  register: [60, 40],
  delay: [52, 52],
  queue: [52, 52],
  end: [46, 46],
};

function fmt(v: number) {
  if (!Number.isFinite(v)) return '∞';
  if (Math.abs(v) >= 10000) return (v / 1000).toFixed(v >= 100000 ? 0 : 1) + 'k';
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, '');
}

export function Shape({ kind, w, h, stroke, data }: { kind: NodeKind; w: number; h: number; stroke: string; data: NodeData }) {
  const sw = 2;
  const interactive = data.activation === 'interactive';
  const p = 3;
  const common = { fill: 'var(--node-bg)', stroke, strokeWidth: sw };
  const outer = interactive ? { fill: 'none', stroke, strokeWidth: 1.2 } : null;
  switch (kind) {
    case 'pool':
    case 'delay':
    case 'queue': {
      const r = Math.min(w, h) / 2 - p - (interactive ? 3 : 0);
      return (
        <>
          {outer && <circle cx={w / 2} cy={h / 2} r={r + 3.5} {...outer} />}
          <circle cx={w / 2} cy={h / 2} r={r} {...common} />
          {kind === 'delay' && (
            <path d={`M${w / 2},${h / 2 - r + 6} V${h / 2} L${w / 2 + 6},${h / 2 + 4}`} stroke={stroke} fill="none" strokeWidth={1.6} opacity={0.5} />
          )}
          {kind === 'queue' && (
            <path d={`M${w / 2 - 9},${h / 2 + r - 9} h18 M${w / 2 - 9},${h / 2 + r - 13} h18`} stroke={stroke} strokeWidth={1.4} opacity={0.6} />
          )}
        </>
      );
    }
    case 'source':
    case 'drain': {
      const up = kind === 'source';
      const pts = up ? `${w / 2},${p} ${w - p},${h - p} ${p},${h - p}` : `${p},${p} ${w - p},${p} ${w / 2},${h - p}`;
      const ipts = up
        ? `${w / 2},${p + 7} ${w - p - 6},${h - p - 3} ${p + 6},${h - p - 3}`
        : `${p + 6},${p + 3} ${w - p - 6},${p + 3} ${w / 2},${h - p - 7}`;
      return (
        <>
          <polygon points={pts} {...common} />
          {outer && <polygon points={ipts} {...outer} />}
        </>
      );
    }
    case 'converter':
      return (
        <>
          <polygon points={`${p + 8},${p} ${w - p},${h / 2} ${p + 8},${h - p}`} {...common} />
          <line x1={p + 2} y1={p} x2={p + 2} y2={h - p} stroke={stroke} strokeWidth={sw + 1} />
          {outer && <polygon points={`${p + 13},${p + 9} ${w - p - 10},${h / 2} ${p + 13},${h - p - 9}`} {...outer} />}
        </>
      );
    case 'trader':
      return (
        <>
          <polygon points={`${p},${p} ${w / 2 - 1},${h / 2} ${p},${h - p}`} {...common} />
          <polygon points={`${w - p},${p} ${w / 2 + 1},${h / 2} ${w - p},${h - p}`} {...common} />
          {outer && <rect x={1} y={1} width={w - 2} height={h - 2} rx={4} {...outer} />}
        </>
      );
    case 'gate':
      return (
        <>
          <polygon points={`${w / 2},${p} ${w - p},${h / 2} ${w / 2},${h - p} ${p},${h / 2}`} {...common} />
          {outer && <polygon points={`${w / 2},${p + 6} ${w - p - 6},${h / 2} ${w / 2},${h - p - 6} ${p + 6},${h / 2}`} {...outer} />}
          {data.gateType === 'random' && (
            <text x={w / 2} y={h / 2 + 4} textAnchor="middle" className="shape-text small" fill={stroke}>
              %
            </text>
          )}
        </>
      );
    case 'register':
      return (
        <>
          <rect x={p} y={p} width={w - 2 * p} height={h - 2 * p} rx={4} {...common} />
          {outer && <rect x={p + 3} y={p + 3} width={w - 2 * p - 6} height={h - 2 * p - 6} rx={3} {...outer} />}
        </>
      );
    case 'end':
      return (
        <>
          <rect x={p} y={p} width={w - 2 * p} height={h - 2 * p} rx={2} {...common} />
          <rect x={w / 2 - 8} y={h / 2 - 8} width={16} height={16} fill={stroke} />
        </>
      );
    default:
      return null;
  }
}

function Badges({ data }: { data: NodeData }) {
  const b: [string, string][] = [];
  if (data.activation === 'automatic') b.push(['*', 'Automatic: fires every step']);
  if (data.activation === 'onstart') b.push(['s', 'On start: fires once, on the first step']);
  if (data.mode === 'push' && data.kind === 'pool') b.push(['p', 'Push: sends resources along its outputs']);
  if (data.distribution === 'all' && ['pool', 'drain', 'converter', 'gate', 'source'].includes(data.kind))
    b.push(['&', 'All or nothing: moves nothing unless every amount fits']);
  if (!b.length) return null;
  return (
    <div className="badges">
      {b.map(([mark, meaning]) => (
        <span key={mark} title={meaning}>
          {mark}
        </span>
      ))}
    </div>
  );
}

function Handles() {
  const connecting = useConnection((c) => c.inProgress);
  return (
    <>
      <Handle type="source" position={Position.Right} id="s" className="conn-dot" />
      <Handle type="source" position={Position.Top} id="st" className="conn-dot" />
      <Handle type="source" position={Position.Bottom} id="sb" className="conn-dot below" />
      <Handle type="source" position={Position.Left} id="sl" className="conn-dot" />
      <Handle
        type="target"
        position={Position.Left}
        id="t"
        className="target-overlay"
        style={{ pointerEvents: connecting ? 'all' : 'none' }}
      />
    </>
  );
}

function Value({ id, data }: { id: string; data: NodeData }) {
  const v = useApp((s) => s.view?.values[id]);
  const bag = useApp((s) => s.view?.bags[id]);
  const colors = useApp((s) => s.colors);
  const setPlayerValue = useApp((s) => s.setPlayerValue);
  const regValue = useApp((s) => (s.view ? s.view.values[id] : undefined));
  const k = data.kind;
  if (k === 'pool') {
    const value = v ?? data.initial;
    const entries = bag ? Object.entries(bag).filter(([, n]) => n > 0) : [];
    const multi = entries.length > 1 || (entries.length === 1 && entries[0][0] !== (data.color || DEFAULT_COLOR));
    return (
      <div className="node-value">
        <span>{fmt(value)}</span>
        {data.capacity >= 0 && <span className="cap">/{data.capacity}</span>}
        {multi && (
          <div className="bag">
            {entries.map(([c, n]) => (
              <span key={c} style={{ color: colorHex(colors, c) }}>
                ●{fmt(n)}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (k === 'register') {
    const val = regValue ?? (data.activation === 'interactive' ? data.initial : undefined);
    return (
      <div className="node-value reg">
        <span>{val === undefined ? (data.formula.length > 7 ? 'ƒ' : data.formula) : fmt(val)}</span>
        {data.activation === 'interactive' && (
          <div className="reg-buttons nodrag">
            <button onClick={(e) => (e.stopPropagation(), setPlayerValue(id, (useApp.getState().sim?.playerValues[id] ?? data.initial) - 1))}>−</button>
            <button onClick={(e) => (e.stopPropagation(), setPlayerValue(id, (useApp.getState().sim?.playerValues[id] ?? data.initial) + 1))}>+</button>
          </div>
        )}
      </div>
    );
  }
  if ((k === 'delay' || k === 'queue') && v) return <div className="node-value small">{fmt(v)}</div>;
  return null;
}

export const MachNode = memo(function MachNode({ id, data, selected }: NodeProps<FNode>) {
  const colors = useApp((s) => s.colors);
  const fired = useApp((s) => s.view?.fired.includes(id) ?? false);
  const step = useApp((s) => s.view?.step ?? 0);
  const queued = useApp((s) => s.queued.includes(id));
  const err = useApp((s) => s.errors[id]);
  const ended = useApp((s) => s.view?.ended?.nodeId === id);
  const editing = useUi((s) => s.editing === id);
  const updateNode = useApp((s) => s.updateNode);
  const [w, h] = SIZES[data.kind] ?? [50, 50];
  const stroke = err ? 'var(--danger)' : data.color && data.color !== DEFAULT_COLOR ? colorHex(colors, data.color) : 'var(--fg)';
  const cls = [
    'mach-node',
    data.kind,
    selected && 'selected',
    data.activation === 'interactive' && 'interactive',
    queued && 'queued',
    ended && 'ended',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls} style={{ width: w, height: h }} title={err}>
      {fired && <div key={step} className="fire-ring" />}
      <svg width={w} height={h} className="shape">
        <Shape kind={data.kind} w={w} h={h} stroke={stroke} data={data} />
      </svg>
      <Value id={id} data={data} />
      <Badges data={data} />
      {editing ? (
        <InlineEdit className="node-label editing" value={data.label} onCommit={(label) => updateNode(id, { label })} />
      ) : (
        <div className="node-label">{data.label}</div>
      )}
      <Handles />
    </div>
  );
});

export const NoteNode = memo(function NoteNode({ id, data, selected }: NodeProps<FNode>) {
  const updateNode = useApp((s) => s.updateNode);
  return (
    <div className={`note-node ${selected ? 'selected' : ''}`}>
      <NodeResizer isVisible={selected} minWidth={80} minHeight={30} lineClassName="resize-line" handleClassName="resize-handle" />
      <textarea
        className={selected ? 'nodrag' : ''}
        value={data.text ?? ''}
        readOnly={!selected}
        onChange={(e) => updateNode(id, { text: e.target.value })}
      />
    </div>
  );
});

export const FrameNode = memo(function FrameNode({ id, data, selected }: NodeProps<FNode>) {
  const colors = useApp((s) => s.colors);
  const editing = useUi((s) => s.editing === id);
  const updateNode = useApp((s) => s.updateNode);
  const c = data.color && data.color !== DEFAULT_COLOR ? colorHex(colors, data.color) : 'var(--muted)';
  return (
    <div className={`frame-node ${selected ? 'selected' : ''}`} style={{ borderColor: c }}>
      <NodeResizer isVisible={selected} minWidth={120} minHeight={80} lineClassName="resize-line" handleClassName="resize-handle" />
      {editing ? (
        <InlineEdit className="frame-title editing" value={data.label} onCommit={(label) => updateNode(id, { label })} />
      ) : (
        <div className="frame-title" style={{ color: c }}>
          {data.label}
        </div>
      )}
    </div>
  );
});

export const nodeTypes = { mach: MachNode, note: NoteNode, frame: FrameNode };
