import { compile, parseCondition, parseRate, type Compiled, type Condition, type Env, type RateLabel } from './expr';
import { Rng } from './rng';
import { DEFAULT_COLOR, identOf, type Model, type ModelEdge, type ModelNode } from './types';

/** color -> count */
export type Bag = Record<string, number>;

interface DelayItem {
  color: string;
  amount: number;
  remaining: number;
}

export interface EndInfo {
  nodeId: string | null;
  label: string;
  step: number;
}

export interface StepResult {
  flows: Record<string, number>;
  fired: string[];
  ended: EndInfo | null;
}

const MAX_WAVES = 32;
const MAX_GATE_DEPTH = 16;

const bagTotal = (b: Bag) => Object.values(b).reduce((s, v) => s + v, 0);

function addBag(into: Bag, b: Bag) {
  for (const [c, n] of Object.entries(b)) if (n > 0) into[c] = (into[c] ?? 0) + n;
}

export class Simulator {
  readonly model: Model;
  readonly rng: Rng;
  step = 0;
  ended: EndInfo | null = null;

  pools: Record<string, Bag> = {};
  registers: Record<string, number> = {};
  playerValues: Record<string, number> = {};
  delays: Record<string, DelayItem[]> = {};
  queueTimers: Record<string, number> = {};
  converterNeed: Record<string, Record<string, number>> = {};
  converterBuf: Record<string, Record<string, number>> = {};
  accum: Record<string, number> = {};
  gateRR: Record<string, Record<string, number>> = {};
  rr: Record<string, number> = {};

  /** series key -> value per step (index 0 = initial state) */
  history: Record<string, number[]> = {};
  flows: Record<string, number> = {};
  fired: string[] = [];
  errors: Record<string, string> = {};

  private nodes = new Map<string, ModelNode>();
  private resIn = new Map<string, ModelEdge[]>();
  private resOut = new Map<string, ModelEdge[]>();
  private triggersFrom = new Map<string, ModelEdge[]>();
  private activatorsTo = new Map<string, ModelEdge[]>();
  private modsToEdge = new Map<string, ModelEdge[]>();
  private modsToNode = new Map<string, ModelEdge[]>();
  private idents = new Map<string, string>();
  /** Identifiers shared by several nodes (ambiguous in formulas). */
  private dupIdents = new Set<string>();
  private globals = new Map<string, number>();
  private rates = new Map<string, RateLabel | null>();
  private conds = new Map<string, Condition | null>();
  private modFactors = new Map<string, Compiled | null>();
  private formulas = new Map<string, Compiled | null>();
  private delayExprs = new Map<string, Compiled | null>();
  private pendingIn: Record<string, number> = {};
  private arrivals: { id: string; bag: Bag }[] = [];

  readonly env: Env = (name) => {
    if (name === 't' || name === 'step') return this.step;
    const g = this.globals.get(name);
    if (g !== undefined) return g;
    const id = this.idents.get(name);
    if (id !== undefined) return this.value(id);
    return undefined;
  };

  constructor(model: Model, seed = model.settings.seed) {
    this.model = model;
    this.rng = new Rng(seed);
    for (const g of model.globals) if (g.name) this.globals.set(identOf(g.name) || g.name, g.value);

    for (const n of model.nodes) {
      if (n.data.kind === 'note' || n.data.kind === 'group') continue;
      this.nodes.set(n.id, n);
      const ident = identOf(n.data.label);
      if (ident) {
        if (this.idents.has(ident)) this.dupIdents.add(ident);
        else this.idents.set(ident, n.id);
      }
      if (n.data.kind === 'pool') {
        this.pools[n.id] = {};
        const start = Math.floor(n.data.capacity >= 0 ? Math.min(n.data.initial, n.data.capacity) : n.data.initial);
        if (start > 0) this.pools[n.id][n.data.color || DEFAULT_COLOR] = start;
      }
      if (n.data.kind === 'register') {
        this.playerValues[n.id] = clamp(n.data.initial ?? 0, n.data.min, n.data.max);
        this.formulas.set(n.id, this.tryCompile(n.id, n.data.formula || '0'));
      }
      if (n.data.kind === 'delay' || n.data.kind === 'queue') {
        this.delays[n.id] = [];
        this.queueTimers[n.id] = 0;
        this.delayExprs.set(n.id, this.tryCompile(n.id, n.data.delay || '1'));
      }
      if (n.data.kind === 'converter') {
        this.converterBuf[n.id] = {};
        this.converterNeed[n.id] = {};
      }
    }

    const push = (m: Map<string, ModelEdge[]>, k: string, e: ModelEdge) => {
      const l = m.get(k);
      if (l) l.push(e);
      else m.set(k, [e]);
    };
    const edgeIds = new Set(model.edges.map((e) => e.id));
    for (const e of model.edges) {
      if (!this.nodes.has(e.source)) continue;
      if (e.data.kind === 'resource') {
        if (!this.nodes.has(e.target)) continue;
        push(this.resOut, e.source, e);
        push(this.resIn, e.target, e);
        try {
          this.rates.set(e.id, parseRate(e.data.label));
        } catch (err) {
          this.errors[e.id] = (err as Error).message;
          this.rates.set(e.id, null);
        }
        continue;
      }
      // state connections
      const role = e.data.role;
      if (role === 'modifier') {
        this.modFactors.set(e.id, this.tryCompile(e.id, e.data.label || '1'));
        if (e.data.targetEdge) {
          if (edgeIds.has(e.data.targetEdge)) push(this.modsToEdge, e.data.targetEdge, e);
        } else if (this.nodes.has(e.target)) push(this.modsToNode, e.target, e);
      } else if (role === 'trigger') {
        if (this.nodes.has(e.target)) push(this.triggersFrom, e.source, e);
      } else if (role === 'activator') {
        if (!this.nodes.has(e.target)) continue;
        push(this.activatorsTo, e.target, e);
        try {
          this.conds.set(e.id, parseCondition(e.data.label));
        } catch (err) {
          this.errors[e.id] = (err as Error).message;
          this.conds.set(e.id, null);
        }
      }
    }

    // validate identifiers in expressions
    const known = (name: string) =>
      name === 't' || name === 'step' || this.globals.has(name) || this.idents.has(name);
    const checkNames = (id: string, c: { names?: string[] } | null | undefined) => {
      if (!c?.names || this.errors[id]) return;
      const bad = c.names.find((x) => !known(x));
      if (bad) {
        this.errors[id] = `Unknown name '${bad}'`;
        return;
      }
      const dup = c.names.find((x) => this.dupIdents.has(x) && !this.globals.has(x));
      if (dup) this.errors[id] = `Several nodes are named '${dup}': this uses the first one`;
    };
    for (const [id, r] of this.rates) if (r?.kind === 'expr') checkNames(id, r.c);
    for (const [id, c] of this.formulas) checkNames(id, c);
    for (const [id, c] of this.modFactors) checkNames(id, c);
    for (const [id, c] of this.delayExprs) checkNames(id, c);
    for (const [id, c] of this.conds) checkNames(id, c);

    this.updateRegisters();
    this.record();
  }

  private tryCompile(id: string, src: string): Compiled | null {
    try {
      return compile(src);
    } catch (e) {
      this.errors[id] = (e as Error).message;
      return null;
    }
  }

  private safeEval(id: string, c: Compiled | null | undefined, fallback = 0): number {
    if (!c) return fallback;
    try {
      const v = c.eval(this.env, this.rng);
      return Number.isFinite(v) ? v : fallback;
    } catch (e) {
      this.errors[id] = (e as Error).message;
      return fallback;
    }
  }

  // ---------- values ----------

  value(id: string, color = ''): number {
    const n = this.nodes.get(id);
    if (!n) return 0;
    switch (n.data.kind) {
      case 'pool': {
        const b = this.pools[id];
        return color ? (b[color] ?? 0) : bagTotal(b);
      }
      case 'register':
        return this.registers[id] ?? 0;
      case 'delay':
      case 'queue':
        return this.delays[id].reduce((s, it) => s + (!color || it.color === color ? it.amount : 0), 0);
      default:
        return 0;
    }
  }

  nodeData(id: string) {
    return this.nodes.get(id)?.data;
  }

  setPlayerValue(id: string, v: number) {
    const n = this.nodes.get(id);
    if (!n || n.data.kind !== 'register') return;
    this.playerValues[id] = clamp(v, n.data.min, n.data.max);
    this.updateRegisters();
  }

  private modifierSum(list: ModelEdge[] | undefined): number {
    if (!list) return 0;
    let s = 0;
    for (const m of list) s += this.safeEval(m.id, this.modFactors.get(m.id), 0) * this.value(m.source, m.data.color);
    return s;
  }

  private updateRegisters() {
    for (const n of this.nodes.values()) {
      if (n.data.kind !== 'register') continue;
      const base =
        n.data.activation === 'interactive'
          ? this.playerValues[n.id]
          : this.safeEval(n.id, this.formulas.get(n.id), 0);
      this.registers[n.id] = base + this.modifierSum(this.modsToNode.get(n.id));
    }
  }

  private activatorsOk(id: string): boolean {
    const list = this.activatorsTo.get(id);
    if (!list) return true;
    for (const a of list) {
      const c = this.conds.get(a.id);
      if (!c) return false;
      let ok = false;
      try {
        ok = c(this.value(a.source, a.data.color), this.env, this.rng);
      } catch (e) {
        this.errors[a.id] = (e as Error).message;
      }
      if (!ok) return false;
    }
    return true;
  }

  /** Amount (integer, or Infinity for `all`) an edge carries this activation. */
  private rate(e: ModelEdge): number {
    if (e.data.interval > 1 && (this.step - 1) % e.data.interval !== 0) return 0;
    const r = this.rates.get(e.id);
    if (!r) return 0;
    const mods = this.modifierSum(this.modsToEdge.get(e.id));
    if (r.kind === 'all') return Infinity;
    let v: number;
    if (r.kind === 'chance') v = (this.rng.next() < r.p ? 1 : 0) + mods;
    else v = this.safeEval(e.id, r.c, 0) + mods;
    if (v <= 0) {
      this.accum[e.id] = 0;
      return 0;
    }
    const acc = (this.accum[e.id] ?? 0) + v;
    const whole = Math.floor(acc + 1e-9);
    this.accum[e.id] = Math.max(0, acc - whole);
    return whole;
  }

  /** Routing weight of a gate output. */
  private weight(e: ModelEdge): { w: number; pct: boolean } {
    const r = this.rates.get(e.id);
    if (!r) return { w: 0, pct: false };
    if (r.kind === 'chance') return { w: r.p * 100, pct: true };
    if (r.kind === 'all') return { w: 1, pct: false };
    return { w: Math.max(0, this.safeEval(e.id, r.c, 0) + this.modifierSum(this.modsToEdge.get(e.id))), pct: false };
  }

  // ---------- pools ----------

  private kind(id: string) {
    return this.nodes.get(id)?.data.kind;
  }

  private available(id: string, color: string): number {
    const k = this.kind(id);
    if (k === 'source') return Infinity;
    if (k === 'pool') return this.value(id, color);
    return 0;
  }

  private capacityLeft(id: string): number {
    const n = this.nodes.get(id)!;
    if (n.data.capacity < 0) return Infinity;
    return Math.max(0, n.data.capacity - bagTotal(this.pools[id]) - (this.pendingIn[id] ?? 0));
  }

  private take(id: string, color: string, amount: number): Bag {
    const b = this.pools[id];
    const out: Bag = {};
    if (amount <= 0) return out;
    if (color) {
      const n = Math.min(b[color] ?? 0, amount);
      if (n > 0) {
        b[color] -= n;
        out[color] = n;
      }
      return out;
    }
    let left = amount;
    const colors = Object.keys(b).sort((x, y) => b[y] - b[x]);
    for (const c of colors) {
      if (left <= 0) break;
      const n = Math.min(b[c], left);
      if (n > 0) {
        b[c] -= n;
        out[c] = n;
        left -= n;
      }
    }
    return out;
  }

  private put(id: string, bag: Bag) {
    if (this.kind(id) === 'pool') addBag(this.pools[id], bag);
  }

  // ---------- delivery ----------

  /** Deliver resources into a node. Returns what was refused. */
  private deliver(targetId: string, bag: Bag, viaEdge: string | null, depth = 0): Bag {
    const n = this.nodes.get(targetId);
    const refused: Bag = {};
    if (!n || bagTotal(bag) === 0) return { ...bag };
    switch (n.data.kind) {
      case 'pool': {
        let left = this.capacityLeft(targetId);
        const accepted: Bag = {};
        for (const [c, amt] of Object.entries(bag)) {
          const a = Math.min(amt, left);
          if (a > 0) accepted[c] = a;
          if (amt - a > 0) refused[c] = amt - a;
          left -= a;
        }
        const tot = bagTotal(accepted);
        if (tot > 0) {
          this.arrivals.push({ id: targetId, bag: accepted });
          this.pendingIn[targetId] = (this.pendingIn[targetId] ?? 0) + tot;
        }
        return refused;
      }
      case 'drain':
        return refused;
      case 'end':
        return refused;
      case 'gate': {
        const outs = (this.resOut.get(targetId) ?? []).filter((e) => !e.data.color || bag[e.data.color]);
        if (!outs.length || depth > MAX_GATE_DEPTH) return { ...bag };
        for (const [c, amt] of Object.entries(bag)) {
          const eligible = outs.filter((e) => !e.data.color || e.data.color === c);
          for (let i = 0; i < amt; i++) {
            const e = this.pickGateOutput(n, eligible);
            if (e === 'lost') continue;
            if (!e) {
              refused[c] = (refused[c] ?? 0) + 1;
              continue;
            }
            const r = this.deliver(e.target, { [c]: 1 }, e.id, depth + 1);
            if (bagTotal(r) > 0) refused[c] = (refused[c] ?? 0) + 1;
            else this.flows[e.id] = (this.flows[e.id] ?? 0) + 1;
          }
        }
        return refused;
      }
      case 'converter': {
        if (!viaEdge) return { ...bag };
        const buf = this.converterBuf[targetId];
        buf[viaEdge] = (buf[viaEdge] ?? 0) + bagTotal(bag);
        if (n.data.activation === 'passive' && depth <= MAX_GATE_DEPTH) this.tryConvert(n, depth + 1);
        return refused;
      }
      case 'delay':
      case 'queue': {
        const d = Math.max(0, Math.round(this.safeEval(targetId, this.delayExprs.get(targetId), 1)));
        const list = this.delays[targetId];
        for (const [c, amt] of Object.entries(bag)) {
          if (n.data.kind === 'queue') {
            for (let i = 0; i < amt; i++) {
              if (list.length === 0) this.queueTimers[targetId] = d;
              list.push({ color: c, amount: 1, remaining: d });
            }
          } else list.push({ color: c, amount: amt, remaining: d });
        }
        return refused;
      }
      default:
        return { ...bag };
    }
  }

  private pickGateOutput(n: ModelNode, outs: ModelEdge[]): ModelEdge | null | 'lost' {
    if (!outs.length) return null;
    const ws = outs.map((e) => this.weight(e));
    if (n.data.gateType === 'random') {
      const allPct = ws.every((w) => w.pct);
      const total = allPct ? 100 : ws.reduce((s, w) => s + w.w, 0);
      if (total <= 0) return null;
      let r = this.rng.next() * total;
      for (let i = 0; i < outs.length; i++) {
        r -= ws[i].w;
        if (r < 0) return outs[i];
      }
      return allPct ? 'lost' : outs[outs.length - 1];
    }
    // deterministic: smooth weighted round-robin
    const cur = (this.gateRR[n.id] ??= {});
    let total = 0;
    let best: ModelEdge | null = null;
    for (let i = 0; i < outs.length; i++) {
      const w = ws[i].w;
      if (w <= 0) continue;
      total += w;
      cur[outs[i].id] = (cur[outs[i].id] ?? 0) + w;
      if (!best || cur[outs[i].id] > cur[best.id]) best = outs[i];
    }
    if (!best) return null;
    cur[best.id] -= total;
    return best;
  }

  /** Move `amount` along a resource edge from its source. Returns amount moved. */
  private moveAlong(e: ModelEdge, amount: number): number {
    const src = this.nodes.get(e.source)!;
    const color = e.data.color;
    const avail = this.available(e.source, color);
    let n = Math.min(amount, avail);
    if (!Number.isFinite(n)) n = 0; // `all` from a source
    if (n <= 0) return 0;
    const bag: Bag =
      src.data.kind === 'source' ? { [color || src.data.color || DEFAULT_COLOR]: n } : this.take(e.source, color, n);
    const refused = this.deliver(e.target, bag, e.id);
    if (src.data.kind === 'pool') this.put(e.source, refused);
    const moved = bagTotal(bag) - bagTotal(refused);
    if (moved > 0) this.flows[e.id] = (this.flows[e.id] ?? 0) + moved;
    return moved;
  }

  /** Can every (edge, amount) be fully satisfied? (`all` distribution check) */
  private canSatisfy(pairs: { e: ModelEdge; amt: number }[]): boolean {
    const need = new Map<string, { total: number; byColor: Record<string, number> }>();
    const into = new Map<string, number>();
    for (const { e, amt } of pairs) {
      if (amt <= 0) continue;
      if (!Number.isFinite(amt)) continue;
      let n = need.get(e.source);
      if (!n) need.set(e.source, (n = { total: 0, byColor: {} }));
      n.total += amt;
      if (e.data.color) n.byColor[e.data.color] = (n.byColor[e.data.color] ?? 0) + amt;
      if (this.kind(e.target) === 'pool') into.set(e.target, (into.get(e.target) ?? 0) + amt);
    }
    // colour-filtered and any-colour amounts draw on the same contents
    for (const [id, n] of need) {
      if (this.available(id, '') < n.total) return false;
      for (const [color, amt] of Object.entries(n.byColor)) if (this.available(id, color) < amt) return false;
    }
    for (const [id, amt] of into) if (this.capacityLeft(id) < amt) return false;
    return true;
  }

  private transferSet(edges: ModelEdge[], all: boolean): boolean {
    if (!edges.length) return true;
    const pairs = edges.map((e) => ({ e, amt: this.rate(e) }));
    if (all && !this.canSatisfy(pairs)) return false;
    let ok = true;
    let total = 0;
    for (const { e, amt } of pairs) {
      if (amt === 0) continue;
      const moved = this.moveAlong(e, amt);
      total += moved;
      if (Number.isFinite(amt) ? moved < amt : false) ok = false;
    }
    // nothing moved (failed chance roll, off-interval step, empty source): not a success
    return ok && total > 0;
  }

  private tryConvert(n: ModelNode, depth = 0): boolean {
    const ins = this.resIn.get(n.id) ?? [];
    const need = this.converterNeed[n.id];
    const buf = this.converterBuf[n.id];
    let ready = true;
    for (const e of ins) {
      if (need[e.id] === undefined) need[e.id] = this.rate(e);
      const nd = need[e.id];
      if (nd <= 0) {
        // nothing asked this step (failed chance roll, off-interval step): no free conversion; roll again next time
        delete need[e.id];
        ready = false;
      } else if (!Number.isFinite(nd) || (buf[e.id] ?? 0) < nd) ready = false;
    }
    if (!ready) return false;
    for (const e of ins) {
      buf[e.id] = (buf[e.id] ?? 0) - need[e.id];
      delete need[e.id];
    }
    for (const e of this.resOut.get(n.id) ?? []) {
      const amt = this.rate(e);
      if (!amt || !Number.isFinite(amt)) continue;
      const refused = this.deliver(e.target, { [e.data.color || n.data.color || DEFAULT_COLOR]: amt }, e.id, depth);
      const moved = amt - bagTotal(refused);
      if (moved > 0) this.flows[e.id] = (this.flows[e.id] ?? 0) + moved;
    }
    return true;
  }

  // ---------- firing ----------

  private fire(n: ModelNode): boolean {
    const d = n.data;
    const all = d.distribution === 'all';
    switch (d.kind) {
      case 'source': {
        return this.transferSet(this.resOut.get(n.id) ?? [], all);
      }
      case 'drain':
      case 'gate':
      case 'delay':
      case 'queue':
        return this.transferSet(this.resIn.get(n.id) ?? [], all);
      case 'pool':
        return d.mode === 'push'
          ? this.transferSet(this.resOut.get(n.id) ?? [], all)
          : this.transferSet(this.resIn.get(n.id) ?? [], all);
      case 'converter': {
        const ins = this.resIn.get(n.id) ?? [];
        const need = this.converterNeed[n.id];
        const buf = this.converterBuf[n.id];
        const pairs = ins.map((e) => {
          if (need[e.id] === undefined) need[e.id] = this.rate(e);
          return { e, amt: Math.max(0, need[e.id] - (buf[e.id] ?? 0)) };
        });
        // "all": collect every input at once or nothing; "any": collect partially over several steps
        if (all && !this.canSatisfy(pairs)) return false;
        for (const { e, amt } of pairs) {
          if (amt <= 0 || !Number.isFinite(amt)) continue;
          const avail = this.available(e.source, e.data.color);
          const take = Math.min(amt, avail);
          if (take <= 0) continue;
          const src = this.nodes.get(e.source)!;
          if (src.data.kind === 'pool') this.take(e.source, e.data.color, take);
          buf[e.id] = (buf[e.id] ?? 0) + take;
          this.flows[e.id] = (this.flows[e.id] ?? 0) + take;
        }
        return this.tryConvert(n);
      }
      case 'trader': {
        const ins = this.resIn.get(n.id) ?? [];
        const pairs = ins.map((e) => ({ e, amt: this.rate(e) }));
        if (!this.canSatisfy(pairs)) return false;
        const outs = this.resOut.get(n.id) ?? [];
        for (const { e, amt } of pairs) {
          if (!amt || !Number.isFinite(amt)) continue;
          const src = this.nodes.get(e.source)!;
          const bag: Bag =
            src.data.kind === 'source'
              ? { [e.data.color || src.data.color || DEFAULT_COLOR]: amt }
              : this.take(e.source, e.data.color, amt);
          this.flows[e.id] = (this.flows[e.id] ?? 0) + bagTotal(bag);
          for (const [c, cnt] of Object.entries(bag)) {
            const out = outs.find((o) => o.data.color === c) ?? outs.find((o) => !o.data.color && o.target !== e.source);
            if (!out) {
              this.put(e.source, { [c]: cnt });
              continue;
            }
            const refused = this.deliver(out.target, { [c]: cnt }, out.id);
            this.put(e.source, refused);
            const moved = cnt - bagTotal(refused);
            if (moved > 0) this.flows[out.id] = (this.flows[out.id] ?? 0) + moved;
          }
        }
        return true;
      }
      case 'end':
        this.ended = { nodeId: n.id, label: d.label, step: this.step };
        return true;
      default:
        return false;
    }
  }

  private releaseDelays() {
    for (const [id, list] of Object.entries(this.delays)) {
      const n = this.nodes.get(id)!;
      const outs = this.resOut.get(id) ?? [];
      if (!outs.length || !list.length) continue;
      if (n.data.kind === 'queue') {
        if (this.queueTimers[id] > 0) continue;
        const head = list[0];
        const out = outs[(this.rr[id] = ((this.rr[id] ?? -1) + 1) % outs.length)];
        const refused = this.deliver(out.target, { [head.color]: 1 }, out.id);
        if (bagTotal(refused) === 0) {
          this.flows[out.id] = (this.flows[out.id] ?? 0) + 1;
          list.shift();
          if (list.length) this.queueTimers[id] = list[0].remaining;
        }
        continue;
      }
      for (const it of list) {
        if (it.remaining > 0) continue;
        const out = outs[(this.rr[id] = ((this.rr[id] ?? -1) + 1) % outs.length)];
        const refused = this.deliver(out.target, { [it.color]: it.amount }, out.id);
        const moved = it.amount - bagTotal(refused);
        if (moved > 0) this.flows[out.id] = (this.flows[out.id] ?? 0) + moved;
        it.amount -= moved;
      }
      this.delays[id] = list.filter((it) => it.amount > 0);
    }
    this.applyArrivals();
  }

  private tickDelays() {
    for (const [id, list] of Object.entries(this.delays)) {
      if (this.kind(id) === 'queue') {
        if (list.length && this.queueTimers[id] > 0) this.queueTimers[id]--;
      } else for (const it of list) if (it.remaining > 0) it.remaining--;
    }
  }

  private applyArrivals() {
    for (const a of this.arrivals) addBag(this.pools[a.id], a.bag);
    this.arrivals = [];
    this.pendingIn = {};
  }

  /** Interactive nodes a simulated player would click this step. */
  autoClicks(): string[] {
    const out: string[] = [];
    for (const n of this.nodes.values())
      if (n.data.activation === 'interactive' && n.data.kind !== 'register' && this.rng.next() * 100 < n.data.autoChance)
        out.push(n.id);
    return out;
  }

  interactiveIds(): string[] {
    return [...this.nodes.values()].filter((n) => n.data.activation === 'interactive').map((n) => n.id);
  }

  advance(clicked: string[] = []): StepResult {
    if (this.ended) return { flows: {}, fired: [], ended: this.ended };
    this.step++;
    this.flows = {};
    const fired = new Set<string>();
    const clickedSet = new Set(clicked);

    this.updateRegisters();
    this.releaseDelays();

    let wave: ModelNode[] = [];
    for (const n of this.nodes.values()) {
      const a = n.data.activation;
      if (n.data.kind === 'register') continue;
      const clickedNow = a === 'interactive' && clickedSet.has(n.id);
      // end nodes fire only when clicked or triggered; activator-only end nodes are checked after the waves
      if (n.data.kind === 'end' && !clickedNow) continue;
      const go = a === 'automatic' || (a === 'onstart' && this.step === 1) || clickedNow;
      if (go && this.activatorsOk(n.id)) wave.push(n);
    }

    for (let w = 0; w < MAX_WAVES && wave.length && !this.ended; w++) {
      this.rng.shuffle(wave);
      const next: ModelNode[] = [];
      for (const n of wave) {
        if (fired.has(n.id)) continue;
        fired.add(n.id);
        const ok = this.fire(n);
        if (this.ended) break;
        if (!ok) continue;
        for (const t of this.triggersFrom.get(n.id) ?? []) {
          const target = this.nodes.get(t.target);
          if (target && !fired.has(target.id) && this.activatorsOk(target.id)) next.push(target);
        }
      }
      this.applyArrivals();
      wave = next;
    }

    this.tickDelays();
    this.updateRegisters();

    if (!this.ended) {
      for (const n of this.nodes.values()) {
        if (n.data.kind !== 'end') continue;
        const acts = this.activatorsTo.get(n.id);
        if (acts?.length && this.activatorsOk(n.id)) {
          this.ended = { nodeId: n.id, label: n.data.label, step: this.step };
          break;
        }
      }
    }
    if (!this.ended && this.step >= this.model.settings.maxSteps)
      this.ended = { nodeId: null, label: 'Max steps', step: this.step };

    this.fired = [...fired];
    this.record();
    return { flows: this.flows, fired: this.fired, ended: this.ended };
  }

  // ---------- history ----------

  seriesKeys(): string[] {
    return Object.keys(this.history);
  }

  private record() {
    const idx = this.step;
    const set = (k: string, v: number) => {
      const arr = (this.history[k] ??= []);
      while (arr.length < idx) arr.push(0);
      arr[idx] = v;
    };
    for (const n of this.nodes.values()) {
      const k = n.data.kind;
      if (k === 'pool') {
        set(n.id, this.value(n.id));
        const colors = Object.keys(this.pools[n.id]);
        if (colors.length > 1 || (colors.length === 1 && colors[0] !== (n.data.color || DEFAULT_COLOR)))
          for (const c of colors) set(`${n.id}:${c}`, this.pools[n.id][c]);
      } else if (k === 'register' || k === 'delay' || k === 'queue') set(n.id, this.value(n.id));
    }
  }
}

function clamp(v: number, lo: number, hi: number) {
  if (Number.isFinite(lo) && v < lo) return lo;
  if (Number.isFinite(hi) && hi >= lo && v > hi) return hi;
  return v;
}
