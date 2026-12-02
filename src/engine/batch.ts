import { Simulator } from './sim';
import type { Model } from './types';

export interface SeriesStats {
  mean: number[];
  min: number[];
  max: number[];
  p10: number[];
  p90: number[];
}

export interface BatchResult {
  runs: number;
  steps: number;
  series: Record<string, SeriesStats>;
  /** end label -> count */
  ends: Record<string, number>;
  /** end step per run */
  endSteps: number[];
  /** final value per run, per series */
  finals: Record<string, number[]>;
  ms: number;
}

export function runBatch(
  model: Model,
  runs: number,
  onProgress?: (done: number) => void,
): BatchResult {
  const t0 = performance.now();
  const chartIds = new Set(model.nodes.filter((n) => n.data.chart).map((n) => n.id));
  const histories: Record<string, number[]>[] = [];
  const ends: Record<string, number> = {};
  const endSteps: number[] = [];
  let steps = 0;

  for (let i = 0; i < runs; i++) {
    const sim = new Simulator(model, model.settings.seed + i * 7919);
    while (!sim.ended) sim.advance(sim.autoClicks());
    const end = sim.ended!;
    ends[end.label] = (ends[end.label] ?? 0) + 1;
    endSteps.push(end.step);
    steps = Math.max(steps, sim.step);
    const h: Record<string, number[]> = {};
    for (const [k, v] of Object.entries(sim.history)) if (chartIds.has(k.split(':')[0])) h[k] = v;
    histories.push(h);
    if (onProgress && (i % 20 === 19 || i === runs - 1)) onProgress(i + 1);
  }

  const keys = new Set<string>();
  histories.forEach((h) => Object.keys(h).forEach((k) => keys.add(k)));
  const series: Record<string, SeriesStats> = {};
  const finals: Record<string, number[]> = {};
  const col = new Float64Array(runs);
  for (const k of keys) {
    const s: SeriesStats = { mean: [], min: [], max: [], p10: [], p90: [] };
    for (let t = 0; t <= steps; t++) {
      for (let r = 0; r < runs; r++) {
        const arr = histories[r][k];
        // runs that ended early hold their last value
        col[r] = arr ? (arr[Math.min(t, arr.length - 1)] ?? 0) : 0;
      }
      const sorted = Array.from(col).sort((a, b) => a - b);
      let sum = 0;
      for (const v of sorted) sum += v;
      s.mean.push(sum / runs);
      s.min.push(sorted[0]);
      s.max.push(sorted[runs - 1]);
      s.p10.push(quantile(sorted, 0.1));
      s.p90.push(quantile(sorted, 0.9));
    }
    series[k] = s;
    finals[k] = histories.map((h) => {
      const a = h[k];
      return a ? (a[a.length - 1] ?? 0) : 0;
    });
  }
  return { runs, steps, series, ends, endSteps, finals, ms: performance.now() - t0 };
}

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
