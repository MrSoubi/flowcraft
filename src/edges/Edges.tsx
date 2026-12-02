import { BaseEdge, EdgeLabelRenderer, useInternalNode, type EdgeProps } from '@xyflow/react';
import { useEffect, useRef } from 'react';
import type { EdgeData } from '../engine/types';
import { InlineEdit } from '../components/InlineEdit';
import { colorHex, useApp, type FEdge } from '../store';
import { useUi } from '../ui';
import { boxOf, geom } from './geometry';

function FlowDot({ path, color, amount }: { path: string; color: string; amount: number }) {
  const ref = useRef<SVGAnimateMotionElement>(null);
  const sps = useApp((s) => s.settings.stepsPerSecond);
  useEffect(() => {
    try {
      ref.current?.beginElement();
    } catch {
      /* ignore */
    }
  }, []);
  const dur = Math.max(0.15, Math.min(0.8, 0.85 / sps));
  return (
    <g className="flow-dot" style={{ animationDuration: `${dur}s` }}>
      <circle r={amount > 1 ? 5 : 4} fill={color}>
        <animateMotion ref={ref} begin="indefinite" dur={`${dur}s`} path={path} fill="freeze" repeatCount="1" />
      </circle>
    </g>
  );
}

function Label({
  id,
  x,
  y,
  children,
  error,
  kind,
  editValue,
}: {
  id: string;
  x: number;
  y: number;
  children: React.ReactNode;
  error?: string;
  kind: string;
  /** The label's text when it can be edited in place (double-click). */
  editValue?: string;
}) {
  const selectEdge = useApp((s) => s.selectEdge);
  const updateEdge = useApp((s) => s.updateEdge);
  const running = useApp((s) => !!s.sim);
  const editing = useUi((s) => s.editing === id);
  const setEditing = useUi((s) => s.setEditing);
  const style = { transform: `translate(-50%,-50%) translate(${x}px,${y}px)` };
  if (editing && editValue !== undefined)
    return (
      <EdgeLabelRenderer>
        <InlineEdit className={`edge-label editing nodrag nopan ${kind}`} style={style} value={editValue} allowEmpty onCommit={(label) => updateEdge(id, { label })} />
      </EdgeLabelRenderer>
    );
  return (
    <EdgeLabelRenderer>
      <div
        className={`edge-label nodrag nopan ${kind} ${error ? 'error' : ''}`}
        data-edgeid={id}
        title={error ?? (editValue !== undefined && !running ? 'Double-click to edit' : undefined)}
        style={style}
        onClick={(e) => {
          e.stopPropagation();
          selectEdge(id);
          // selecting re-creates the label, so a native double-click never lands: count clicks instead
          if (e.detail === 2 && editValue !== undefined && !running) setEditing(id);
        }}
      >
        {children}
      </div>
    </EdgeLabelRenderer>
  );
}

const useReverse = (source: string, target: string, kind: string) =>
  useApp((s) => s.edges.some((e) => e.source === target && e.target === source && e.data?.kind === kind && !e.data?.targetEdge));

export function ResourceEdge({ id, source, target, data, selected }: EdgeProps<FEdge>) {
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  const reverse = useReverse(source, target, 'resource');
  const flow = useApp((st) => st.view?.flows[id] ?? 0);
  const step = useApp((st) => st.view?.step ?? 0);
  const err = useApp((st) => st.errors[id]);
  const colors = useApp((st) => st.colors);
  if (!s || !t || !data) return null;
  const g = geom(boxOf(s), boxOf(t), reverse ? 14 : 0);
  const stroke = data.color ? colorHex(colors, data.color) : 'var(--edge)';
  const marker = `url(#arr-${data.color || 'none'})`;
  return (
    <>
      <BaseEdge
        id={id}
        path={g.path}
        markerEnd={marker}
        interactionWidth={14}
        style={{ stroke, strokeWidth: selected ? 3 : 1.8 }}
      />
      {flow > 0 && <FlowDot key={step} path={g.path} color={stroke} amount={flow} />}
      <Label id={id} x={g.mx} y={g.my} error={err} kind={`res ${selected ? 'selected' : ''}`} editValue={data.label}>
        {data.label || '1'}
        {data.interval > 1 && <span className="interval">/{data.interval}</span>}
        {flow > 0 && <span className="flow-badge">{flow}</span>}
      </Label>
    </>
  );
}

export function StateEdge({ id, source, target, data, selected }: EdgeProps<FEdge>) {
  const d = data as EdgeData | undefined;
  const te = useApp((st) => (d?.targetEdge ? st.edges.find((e) => e.id === d.targetEdge) : undefined));
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  const ts = useInternalNode(te?.source ?? source);
  const tt = useInternalNode(te?.target ?? target);
  const teReverse = useReverse(te?.source ?? '', te?.target ?? '', 'resource');
  const reverse = useReverse(source, target, 'state');
  const err = useApp((st) => st.errors[id]);
  if (!s || !t || !d) return null;
  let g;
  if (te && ts && tt) {
    const tg = geom(boxOf(ts), boxOf(tt), teReverse ? 14 : 0);
    g = geom(boxOf(s), { x: tg.mx, y: tg.my }, 0);
  } else g = geom(boxOf(s), boxOf(t), reverse ? 14 : 0);
  const text = d.role === 'trigger' ? '*' : d.label || (d.role === 'activator' ? '>0' : '+1');
  return (
    <>
      <BaseEdge
        id={id}
        path={g.path}
        markerEnd={d.role === 'activator' ? 'url(#arr-activator)' : 'url(#arr-state)'}
        interactionWidth={14}
        style={{ stroke: 'var(--state)', strokeWidth: selected ? 2.6 : 1.5, strokeDasharray: '5 4' }}
      />
      <Label
        id={id}
        x={te ? (g.sx + g.tx) / 2 : g.mx}
        y={te ? (g.sy + g.ty) / 2 : g.my}
        error={err}
        kind={`state ${d.role} ${selected ? 'selected' : ''}`}
        editValue={d.role === 'trigger' ? undefined : d.label}
      >
        {text}
      </Label>
    </>
  );
}

export const edgeTypes = { resource: ResourceEdge, state: StateEdge };
