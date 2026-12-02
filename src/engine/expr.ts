import type { Rng } from './rng';

/**
 * Tiny expression language for labels and formulas.
 *   numbers, identifiers, + - * / % ^, parentheses, dice (D6, 2d6), ranges (1..4),
 *   functions: min max floor ceil round abs sqrt pow rand(a,b) random()
 */

type Ast =
  | { t: 'num'; v: number }
  | { t: 'id'; name: string }
  | { t: 'dice'; n: number; sides: number; name?: string }
  | { t: 'un'; op: '-' | '+'; a: Ast }
  | { t: 'bin'; op: string; a: Ast; b: Ast }
  | { t: 'call'; fn: string; args: Ast[] };

interface Tok {
  k: 'num' | 'id' | 'dice' | 'op' | 'end';
  v: string;
  n?: number;
  sides?: number;
}

export class ExprError extends Error {}

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const rest = src.slice(i);
    let m = /^(\d*)[dD](\d+)(?![A-Za-z0-9_])/.exec(rest);
    if (m) {
      toks.push({ k: 'dice', v: m[0], n: m[1] ? +m[1] : 1, sides: +m[2] });
      i += m[0].length;
      continue;
    }
    m = /^(\d+(\.\d+)?|\.\d+)/.exec(rest);
    if (m) {
      toks.push({ k: 'num', v: m[0] });
      i += m[0].length;
      continue;
    }
    m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
    if (m) {
      toks.push({ k: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    if (rest.startsWith('..')) {
      toks.push({ k: 'op', v: '..' });
      i += 2;
      continue;
    }
    if ('+-*/%^(),'.includes(c)) {
      toks.push({ k: 'op', v: c });
      i++;
      continue;
    }
    throw new ExprError(`Unexpected '${c}'`);
  }
  toks.push({ k: 'end', v: '' });
  return toks;
}

function parse(src: string): Ast {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => toks[p].k === 'op' && toks[p].v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new ExprError(`Expected '${v}'`);
    p++;
  };

  const primary = (): Ast => {
    const t = peek();
    if (t.k === 'num') {
      p++;
      return { t: 'num', v: parseFloat(t.v) };
    }
    if (t.k === 'dice') {
      p++;
      // a bare `D6` may also be the name of a node or variable; that wins at evaluation time
      return { t: 'dice', n: t.n!, sides: t.sides!, name: /^\d/.test(t.v) ? undefined : t.v };
    }
    if (t.k === 'id') {
      p++;
      if (isOp('(')) {
        p++;
        const args: Ast[] = [];
        if (!isOp(')')) {
          args.push(expr());
          while (isOp(',')) {
            p++;
            args.push(expr());
          }
        }
        expect(')');
        const arity = ARITY[t.v];
        if (!arity) throw new ExprError(`Unknown function '${t.v}'`);
        if (args.length < arity[0] || args.length > arity[1])
          throw new ExprError(`${t.v}() takes ${arity[0] === arity[1] ? arity[0] : `at least ${arity[0]}`} argument${arity[0] === 1 && arity[1] === 1 ? '' : 's'}`);
        return { t: 'call', fn: t.v, args };
      }
      return { t: 'id', name: t.v };
    }
    if (isOp('(')) {
      p++;
      const e = expr();
      expect(')');
      return e;
    }
    throw new ExprError(t.k === 'end' ? 'Unexpected end' : `Unexpected '${t.v}'`);
  };
  const unary = (): Ast => {
    if (isOp('-') || isOp('+')) {
      const op = peek().v as '-' | '+';
      p++;
      return { t: 'un', op, a: unary() };
    }
    return power();
  };
  const power = (): Ast => {
    const a = primary();
    if (isOp('^')) {
      p++;
      return { t: 'bin', op: '^', a, b: unary() };
    }
    return a;
  };
  const mul = (): Ast => {
    let a = unary();
    while (isOp('*') || isOp('/') || isOp('%')) {
      const op = peek().v;
      p++;
      a = { t: 'bin', op, a, b: unary() };
    }
    return a;
  };
  const add = (): Ast => {
    let a = mul();
    while (isOp('+') || isOp('-')) {
      const op = peek().v;
      p++;
      a = { t: 'bin', op, a, b: mul() };
    }
    return a;
  };
  const expr = (): Ast => {
    const a = add();
    if (isOp('..')) {
      p++;
      return { t: 'bin', op: '..', a, b: add() };
    }
    return a;
  };

  const e = expr();
  if (peek().k !== 'end') throw new ExprError(`Unexpected '${peek().v}'`);
  return e;
}

export type Env = (name: string) => number | undefined;

const FNS: Record<string, (rng: Rng, ...a: number[]) => number> = {
  min: (_r, ...a) => Math.min(...a),
  max: (_r, ...a) => Math.max(...a),
  floor: (_r, a) => Math.floor(a),
  ceil: (_r, a) => Math.ceil(a),
  round: (_r, a) => Math.round(a),
  abs: (_r, a) => Math.abs(a),
  sqrt: (_r, a) => Math.sqrt(a),
  pow: (_r, a, b) => Math.pow(a, b),
  rand: (r, a, b) => r.int(a, b),
  random: (r) => r.next(),
};

/** [min, max] argument counts */
const ARITY: Record<string, [number, number]> = {
  min: [1, Infinity],
  max: [1, Infinity],
  floor: [1, 1],
  ceil: [1, 1],
  round: [1, 1],
  abs: [1, 1],
  sqrt: [1, 1],
  pow: [2, 2],
  rand: [2, 2],
  random: [0, 0],
};

function evalAst(a: Ast, env: Env, rng: Rng): number {
  switch (a.t) {
    case 'num':
      return a.v;
    case 'id': {
      const v = env(a.name);
      if (v === undefined) throw new ExprError(`Unknown name '${a.name}'`);
      return v;
    }
    case 'dice': {
      const named = a.name ? env(a.name) : undefined;
      if (named !== undefined) return named;
      let s = 0;
      for (let i = 0; i < a.n; i++) s += rng.int(1, a.sides);
      return s;
    }
    case 'un':
      return a.op === '-' ? -evalAst(a.a, env, rng) : evalAst(a.a, env, rng);
    case 'bin': {
      const x = evalAst(a.a, env, rng);
      const y = evalAst(a.b, env, rng);
      switch (a.op) {
        case '+':
          return x + y;
        case '-':
          return x - y;
        case '*':
          return x * y;
        case '/':
          return y === 0 ? 0 : x / y;
        case '%':
          return y === 0 ? 0 : x % y;
        case '^':
          return Math.pow(x, y);
        case '..':
          return rng.int(x, y);
      }
      throw new ExprError(`Bad operator ${a.op}`);
    }
    case 'call': {
      const f = FNS[a.fn];
      if (!f) throw new ExprError(`Unknown function '${a.fn}'`);
      return f(rng, ...a.args.map((x) => evalAst(x, env, rng)));
    }
  }
}

export interface Compiled {
  eval(env: Env, rng: Rng): number;
  /** Identifiers referenced (for validation). */
  names: string[];
  /** True if it contains no randomness and no identifiers. */
  constant: boolean;
}

const cache = new Map<string, Compiled | ExprError>();

function collect(a: Ast, names: Set<string>, flags: { random: boolean }) {
  switch (a.t) {
    case 'id':
      names.add(a.name);
      break;
    case 'dice':
      flags.random = true;
      break;
    case 'un':
      collect(a.a, names, flags);
      break;
    case 'bin':
      if (a.op === '..') flags.random = true;
      collect(a.a, names, flags);
      collect(a.b, names, flags);
      break;
    case 'call':
      if (a.fn === 'rand' || a.fn === 'random') flags.random = true;
      a.args.forEach((x) => collect(x, names, flags));
      break;
  }
}

/** Compile an expression; throws ExprError on syntax errors. */
export function compile(src: string): Compiled {
  const key = src.trim();
  const hit = cache.get(key);
  if (hit instanceof ExprError) throw hit;
  if (hit) return hit;
  try {
    const ast = parse(key);
    const names = new Set<string>();
    const flags = { random: false };
    collect(ast, names, flags);
    const c: Compiled = {
      eval: (env, rng) => evalAst(ast, env, rng),
      names: [...names],
      constant: !flags.random && names.size === 0,
    };
    cache.set(key, c);
    return c;
  } catch (e) {
    const err = e instanceof ExprError ? e : new ExprError(String(e));
    cache.set(key, err);
    throw err;
  }
}

/** Returns an error message or null. */
export function checkExpr(src: string): string | null {
  try {
    compile(src);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

// ---------- label forms ----------

export type RateLabel =
  | { kind: 'all' }
  | { kind: 'chance'; p: number }
  | { kind: 'expr'; c: Compiled };

export function parseRate(label: string): RateLabel {
  const s = label.trim();
  if (s === '') return { kind: 'expr', c: compile('1') };
  if (s.toLowerCase() === 'all') return { kind: 'all' };
  const m = /^(\d+(\.\d+)?)\s*%$/.exec(s);
  if (m) return { kind: 'chance', p: parseFloat(m[1]) / 100 };
  return { kind: 'expr', c: compile(s) };
}

export type Condition = ((v: number, env: Env, rng: Rng) => boolean) & {
  /** Identifiers referenced by the right-hand side (for validation). */
  names?: string[];
};

/** Activator condition: `>=5`, `<3`, `==0`, `!=2`, `=4`, `3..7`, or bare `5` (== 5). */
export function parseCondition(label: string): Condition {
  const s = label.trim();
  if (s === '') return (v) => v > 0;
  const range = /^(-?\d+(\.\d+)?)\s*\.\.\s*(-?\d+(\.\d+)?)$/.exec(s);
  if (range) {
    const a = parseFloat(range[1]);
    const b = parseFloat(range[3]);
    return (v) => v >= Math.min(a, b) && v <= Math.max(a, b);
  }
  const m = /^(>=|<=|==|!=|>|<|=)\s*(.+)$/.exec(s);
  const op = m ? m[1] : '==';
  const rhs = compile(m ? m[2] : s);
  const cond: Condition = (v, env, rng) => {
    const r = rhs.eval(env, rng);
    switch (op) {
      case '>=':
        return v >= r;
      case '<=':
        return v <= r;
      case '>':
        return v > r;
      case '<':
        return v < r;
      case '!=':
        return v !== r;
      default:
        return v === r;
    }
  };
  cond.names = rhs.names;
  return cond;
}

export function checkCondition(label: string): string | null {
  try {
    parseCondition(label);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export function checkRate(label: string): string | null {
  try {
    parseRate(label);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}
