import { useMemo, useRef, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BatchResult } from '../engine/batch';
import { exportCsv } from '../fileio';
import { useApp } from '../store';
import { askText, useUi } from '../ui';

/** Categorical slots (validated reference palette); defined as CSS vars --series-1..8 with light/dark steps. */
const SLOTS = 8;
const slot = (i: number) => `var(--series-${(i % SLOTS) + 1})`;

interface SeriesDef {
  key: string;
  label: string;
  /** stable slot index (follows the entity, not its rank) */
  slot: number;
}

/** All chartable series for the current diagram, with stable slots. */
function useSeriesDefs(keys: string[] | null): SeriesDef[] {
  const nodes = useApp((s) => s.nodes);
  return useMemo(() => {
    const chartable = nodes.filter((n) => ['pool', 'register', 'delay', 'queue'].includes(n.data.kind));
    const slotOf = new Map(chartable.map((n, i) => [n.id, i]));
    const defs: SeriesDef[] = [];
    for (const n of chartable) {
      if (!n.data.chart) continue;
      defs.push({ key: n.id, label: n.data.label, slot: slotOf.get(n.id)! });
      if (keys)
        for (const k of keys)
          if (k.startsWith(n.id + ':')) defs.push({ key: k, label: `${n.data.label} (${k.slice(n.id.length + 1)})`, slot: defs.length + chartable.length });
    }
    return defs;
  }, [nodes, keys]);
}

function SeriesPicker({ defs, hidden, setHidden }: { defs: SeriesDef[]; hidden: Set<string>; setHidden: (h: Set<string>) => void }) {
  const visible = defs.filter((d) => !hidden.has(d.key)).length;
  return (
    <div className="series-picker">
      {defs.map((d) => {
        const off = hidden.has(d.key);
        return (
          <button
            key={d.key}
            className={`chip ${off ? 'off' : ''}`}
            disabled={off && visible >= SLOTS}
            title={off && visible >= SLOTS ? `At most ${SLOTS} series at once` : undefined}
            onClick={() => {
              const h = new Set(hidden);
              if (off) h.delete(d.key);
              else h.add(d.key);
              setHidden(h);
            }}
          >
            <span className="swatch" style={{ background: slot(d.slot) }} />
            {d.label}
          </button>
        );
      })}
    </div>
  );
}

const axisProps = {
  stroke: 'var(--axis)',
  tick: { fill: 'var(--muted)', fontSize: 11 },
  tickLine: false,
};

const tooltipProps = {
  contentStyle: { background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12, color: 'var(--fg)' },
  labelStyle: { color: 'var(--muted)' },
  itemStyle: { color: 'var(--fg)', padding: 0 },
  cursor: { stroke: 'var(--axis)', strokeWidth: 1 },
};

function fmt(v: number) {
  return Math.abs(v) >= 1000 ? v.toFixed(0) : Number.isInteger(v) ? String(v) : v.toFixed(2);
}

/** Default visible: first 8 */
function useHidden(defs: SeriesDef[]) {
  const [hidden, setHidden] = useState<Set<string> | null>(null);
  const effective = useMemo(() => hidden ?? new Set(defs.slice(SLOTS).map((d) => d.key)), [hidden, defs]);
  return [effective, setHidden] as const;
}

export function LiveChart() {
  const view = useApp((s) => s.view);
  const sim = useApp((s) => s.sim);
  const keys = useMemo(() => (sim ? sim.seriesKeys() : null), [sim, view]);
  const defs = useSeriesDefs(keys);
  const [hidden, setHidden] = useHidden(defs);
  const shown = defs.filter((d) => !hidden.has(d.key));

  const data = useMemo(() => {
    if (!sim) return [];
    const rows: Record<string, number>[] = [];
    for (let t = 0; t <= sim.step; t++) {
      const r: Record<string, number> = { t };
      for (const d of defs) r[d.key] = sim.history[d.key]?.[t] ?? 0;
      rows.push(r);
    }
    return rows;
  }, [sim, view, defs]);

  if (!defs.length) return <div className="empty">Add a pool or register with “Show in charts” enabled.</div>;
  return (
    <div className="chart-wrap">
      <div className="chart-head">
        <SeriesPicker defs={defs} hidden={hidden} setHidden={setHidden} />
        <button
          disabled={!data.length}
          onClick={() => exportCsv('run.csv', ['step', ...defs.map((d) => d.label)], data.map((r) => [r.t, ...defs.map((d) => r[d.key])]))}
        >
          Export CSV
        </button>
      </div>
      {!sim ? (
        <div className="empty">Press Play or Step to start a run.</div>
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="t" {...axisProps} minTickGap={28} />
            <YAxis {...axisProps} width={44} tickFormatter={fmt} />
            <Tooltip {...tooltipProps} formatter={(v) => fmt(Number(v))} labelFormatter={(l) => `Step ${l}`} />
            {shown.map((d) => (
              <Line
                key={d.key}
                type="linear"
                dataKey={d.key}
                name={d.label}
                stroke={slot(d.slot)}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, stroke: 'var(--panel)', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

function bandData(r: BatchResult, keys: string[]) {
  const rows: Record<string, number | [number, number]>[] = [];
  for (let t = 0; t <= r.steps; t++) {
    const row: Record<string, number | [number, number]> = { t };
    for (const k of keys) {
      const s = r.series[k];
      if (!s) continue;
      row[`${k}_mean`] = s.mean[t];
      row[`${k}_band`] = [s.p10[t], s.p90[t]];
      row[`${k}_min`] = s.min[t];
      row[`${k}_max`] = s.max[t];
    }
    rows.push(row);
  }
  return rows;
}

export function BatchPanel() {
  const result = useApp((s) => s.batchResult);
  const running = useApp((s) => s.batchRunning);
  const progress = useApp((s) => s.batchProgress);
  const runs = useApp((s) => s.batchRuns);
  const snapshots = useApp((s) => s.snapshots);
  const saveSnapshot = useApp((s) => s.saveSnapshot);
  const removeSnapshot = useApp((s) => s.removeSnapshot);
  const labels = useApp((s) => s.batchLabels);
  const stale = useApp((s) => s.batchStale);
  const startBatch = useApp((s) => s.startBatch);
  const keys = useMemo(() => (result ? Object.keys(result.series) : null), [result]);
  const defs = useSeriesDefs(keys).filter((d) => !result || result.series[d.key]);
  const [hidden, setHidden] = useHidden(defs);
  const [view, setView] = useState<'curves' | 'compare'>('curves');
  const [compareKey, setCompareKey] = useState<string>('');
  const shown = defs.filter((d) => !hidden.has(d.key));

  if (running && !result)
    return (
      <div className="empty">
        Running… {progress}/{runs}
      </div>
    );
  if (!result) return <div className="empty">Batch run simulates the diagram many times, with a simulated player clicking interactive nodes using their auto-play chance.</div>;

  const data = bandData(result, shown.map((d) => d.key));
  const endEntries = Object.entries(result.ends).sort((a, b) => b[1] - a[1]);
  const hist = histogram(result.endSteps);
  const avgEnd = result.endSteps.reduce((s, v) => s + v, 0) / result.endSteps.length;
  const cKey = compareKey || defs[0]?.key || '';
  const compareSets = [{ id: 'current', name: 'Current', result, labels }, ...snapshots];

  return (
    <div className="batch-panel">
      <div className="batch-side">
        <div className="stat">
          <div className="stat-value">{result.runs}</div>
          <div className="stat-label">runs · {(result.ms / 1000).toFixed(2)}s</div>
        </div>
        <div className="stat">
          <div className="stat-value">{avgEnd.toFixed(1)}</div>
          <div className="stat-label">average steps per run</div>
        </div>
        <div className="section-title">How runs ended</div>
        <table className="ends">
          <tbody>
            {endEntries.map(([label, n]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="num">{((n / result.runs) * 100).toFixed(1)}%</td>
                <td className="bar-cell">
                  <div className="bar" style={{ width: `${(n / result.runs) * 100}%` }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="section-title">Run length</div>
        <div style={{ height: 90 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hist} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
              <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
              <YAxis hide />
              <Tooltip {...tooltipProps} cursor={{ fill: 'var(--hover)' }} formatter={(v) => [`${v} runs`, 'Runs']} labelFormatter={(l) => `Ended at step ${l}`} />
              <Bar dataKey="n" fill="var(--series-1)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="snapshot-box">
          <button
            onClick={async () => {
              const name = await askText('Save batch results as snapshot', { label: 'Snapshot name', value: `Run ${snapshots.length + 1}` });
              if (name) saveSnapshot(name);
            }}
          >
            Save as snapshot
          </button>
          {snapshots.map((s) => (
            <div key={s.id} className="snap">
              <span>{s.name}</span>
              <button className="icon" onClick={() => removeSnapshot(s.id)} title="Remove snapshot">
                ×
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="chart-wrap">
        {stale && (
          <div className="stale-note" role="status">
            <span>The diagram changed since this batch ran, so these results are out of date.</span>
            <button onClick={startBatch} disabled={running}>
              {running ? `Running… ${progress}/${runs}` : 'Run again'}
            </button>
          </div>
        )}
        <div className="chart-head">
          <div className="seg small">
            <button className={view === 'curves' ? 'on' : ''} onClick={() => setView('curves')}>
              Curves
            </button>
            <button className={view === 'compare' ? 'on' : ''} onClick={() => setView('compare')} title="Compare one series across saved snapshots">
              Compare snapshots
            </button>
          </div>
          {view === 'curves' ? (
            <SeriesPicker defs={defs} hidden={hidden} setHidden={setHidden} />
          ) : (
            <select value={cKey} onChange={(e) => setCompareKey(e.target.value)}>
              {defs.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
          )}
          <span className="muted small">Line = mean, band = 10th–90th percentile</span>
          <button
            onClick={() => {
              const header = ['step', ...defs.flatMap((d) => [`${d.label} mean`, `${d.label} p10`, `${d.label} p90`, `${d.label} min`, `${d.label} max`])];
              const rows: number[][] = [];
              for (let t = 0; t <= result.steps; t++)
                rows.push([t, ...defs.flatMap((d) => {
                  const s = result.series[d.key];
                  return [s.mean[t], s.p10[t], s.p90[t], s.min[t], s.max[t]];
                })]);
              exportCsv('batch.csv', header, rows);
            }}
          >
            Export CSV
          </button>
        </div>
        {view === 'curves' ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis dataKey="t" {...axisProps} minTickGap={28} />
              <YAxis {...axisProps} width={44} tickFormatter={fmt} />
              <Tooltip
                {...tooltipProps}
                labelFormatter={(l) => `Step ${l}`}
                formatter={(v, name) => [Array.isArray(v) ? `${fmt(v[0])} – ${fmt(v[1])}` : fmt(Number(v)), name]}
              />
              {shown.map((d) => (
                <Area
                  key={d.key + 'b'}
                  dataKey={`${d.key}_band`}
                  name={`${d.label} p10–p90`}
                  stroke="none"
                  fill={slot(d.slot)}
                  fillOpacity={0.16}
                  legendType="none"
                  isAnimationActive={false}
                  activeDot={false}
                />
              ))}
              {shown.map((d) => (
                <Line
                  key={d.key}
                  dataKey={`${d.key}_mean`}
                  name={d.label}
                  stroke={slot(d.slot)}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, stroke: 'var(--panel)', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <CompareChart sets={compareSets} seriesKey={cKey} label={defs.find((d) => d.key === cKey)?.label ?? ''} />
        )}
      </div>
    </div>
  );
}

function CompareChart({
  sets,
  seriesKey,
  label,
}: {
  sets: { id: string; name: string; result: BatchResult; labels: Record<string, string> }[];
  seriesKey: string;
  label: string;
}) {
  // Snapshots may come from an edited diagram: match the series by node id, then by label.
  const resolve = (s: (typeof sets)[number]) => {
    if (s.result.series[seriesKey]) return s.result.series[seriesKey];
    const id = Object.entries(s.labels).find(([, l]) => l === label)?.[0];
    return id ? s.result.series[id] : undefined;
  };
  const steps = Math.max(...sets.map((s) => s.result.steps));
  const rows: Record<string, number | [number, number]>[] = [];
  for (let t = 0; t <= steps; t++) {
    const r: Record<string, number | [number, number]> = { t };
    sets.forEach((s) => {
      const ser = resolve(s);
      if (!ser) return;
      const i = Math.min(t, ser.mean.length - 1);
      r[`${s.id}_mean`] = ser.mean[i];
      r[`${s.id}_band`] = [ser.p10[i], ser.p90[i]];
    });
    rows.push(r);
  }
  const visible = sets.slice(0, SLOTS);
  if (sets.length < 2) return <div className="empty">Save a snapshot, change the diagram, run a batch again, then compare here.</div>;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        <XAxis dataKey="t" {...axisProps} minTickGap={28} />
        <YAxis {...axisProps} width={44} tickFormatter={fmt} />
        <Tooltip
          {...tooltipProps}
          labelFormatter={(l) => `${label} · step ${l}`}
          formatter={(v, name) => [Array.isArray(v) ? `${fmt(v[0])} – ${fmt(v[1])}` : fmt(Number(v)), name]}
        />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
        {visible.map((s, i) => (
          <Area key={s.id + 'b'} dataKey={`${s.id}_band`} stroke="none" fill={slot(i)} fillOpacity={0.14} legendType="none" isAnimationActive={false} activeDot={false} />
        ))}
        {visible.map((s, i) => (
          <Line key={s.id} dataKey={`${s.id}_mean`} name={s.name} stroke={slot(i)} strokeWidth={2} strokeDasharray={i === 0 ? undefined : '6 3'} dot={false} isAnimationActive={false} />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function histogram(values: number[]) {
  if (!values.length) return [];
  // no spread: batches can have more values than a call can take arguments
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const bins = Math.min(30, hi - lo + 1);
  const size = Math.max(1, Math.ceil((hi - lo + 1) / bins));
  const out: { label: string; n: number }[] = [];
  for (let b = lo; b <= hi; b += size) out.push({ label: size === 1 ? String(b) : `${b}–${b + size - 1}`, n: 0 });
  for (const v of values) out[Math.floor((v - lo) / size)].n++;
  return out;
}

export function BottomPanel() {
  const tab = useApp((s) => s.bottomTab);
  const open = useApp((s) => s.bottomOpen);
  const setBottom = useApp((s) => s.setBottom);
  const height = useUi((s) => s.bottomHeight);
  const setHeight = useUi((s) => s.setBottomHeight);
  const panel = useRef<HTMLElement>(null);
  const clamp = (h: number) => Math.max(140, Math.min(window.innerHeight - 220, h));

  // drag the top edge to resize; the canvas always keeps some room
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panel.current) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = panel.current.getBoundingClientRect().height;
    const move = (ev: PointerEvent) => setHeight(clamp(startH + startY - ev.clientY));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing-rows');
    };
    document.body.classList.add('resizing-rows');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <section ref={panel} className={`bottom-panel ${open ? 'open' : 'closed'}`} style={open && height ? { height: clamp(height) } : undefined}>
      {open && (
        <div
          className="resize-grip"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize charts panel"
          tabIndex={0}
          title="Drag to resize"
          onPointerDown={startResize}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            const h = panel.current?.getBoundingClientRect().height ?? 240;
            setHeight(clamp(h + (e.key === 'ArrowUp' ? 20 : -20)));
          }}
        />
      )}
      <div className="tabs">
        <button className={tab === 'chart' && open ? 'on' : ''} onClick={() => setBottom('chart')}>
          Live chart
        </button>
        <button className={tab === 'batch' && open ? 'on' : ''} onClick={() => setBottom('batch')}>
          Batch results
        </button>
        <div className="spacer" />
        <button className="icon" onClick={() => setBottom(null)} title={open ? 'Collapse' : 'Expand'} aria-label={open ? 'Collapse charts panel' : 'Expand charts panel'}>
          {open ? '▾' : '▴'}
        </button>
      </div>
      {open && <div className="bottom-body">{tab === 'chart' ? <LiveChart /> : <BatchPanel />}</div>}
    </section>
  );
}
