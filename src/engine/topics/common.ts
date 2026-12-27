/** Fast numeric functions compiled from worksheet text, and argument readers shared by the numerical topics. */
import { parse, derivative, type MathNode } from 'mathjs';
import type { Args } from './args';
import { listItems, unquote } from './args';
import type { TopicContext } from './report';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Fn = (v: number[]) => number;

const UNARY: Record<string, (x: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  exp: Math.exp, ln: Math.log, log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, sign: Math.sign, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  u: (x) => (x >= 0 ? 1 : 0), heaviside: (x) => (x >= 0 ? 1 : 0),
};
const BINARY: Record<string, (a: number, b: number) => number> = {
  add: (a, b) => a + b, subtract: (a, b) => a - b, multiply: (a, b) => a * b, divide: (a, b) => a / b, pow: Math.pow, mod: (a, b) => ((a % b) + b) % b,
  atan2: Math.atan2, min: Math.min, max: Math.max, hypot: Math.hypot,
  smaller: (a, b) => +(a < b), larger: (a, b) => +(a > b), smallerEq: (a, b) => +(a <= b), largerEq: (a, b) => +(a >= b), equal: (a, b) => +(a === b), unequal: (a, b) => +(a !== b),
  and: (a, b) => +Boolean(a && b), or: (a, b) => +Boolean(a || b),
};

export function parseText(source: string, what: string): MathNode {
  try { return parse(source); } catch (e) { throw new Error(`Cannot read ${what} = ${source}: ${(e as Error).message}`); }
}

/** Compile to closures. `names` are the variables; other symbols must be numbers in the worksheet. */
export function compileNode(node: MathNode, names: string[], scope: Record<string, unknown>): Fn {
  const x = node as Any;
  const go = (n: MathNode) => compileNode(n, names, scope);
  if (x.isParenthesisNode) return go(x.content);
  if (x.isConstantNode) { const v = Number(x.value); return () => v; }
  if (x.isSymbolNode) {
    const i = names.indexOf(x.name);
    if (i >= 0) return (v) => v[i];
    const known = x.name === 'pi' ? Math.PI : x.name === 'e' ? Math.E : typeof scope[x.name] === 'number' ? (scope[x.name] as number) : null;
    if (known === null) throw new Error(`Unknown symbol "${x.name}". Variables here: ${names.join(', ')}; other names must be numbers defined above.`);
    return () => known;
  }
  if (x.isOperatorNode) {
    const args = (x.args as MathNode[]).map(go);
    if (x.fn === 'unaryMinus') return (v) => -args[0](v);
    if (x.fn === 'unaryPlus') return args[0];
    if (x.fn === 'not') return (v) => +!args[0](v);
    const op = BINARY[x.fn];
    if (op && args.length === 2) return (v) => op(args[0](v), args[1](v));
    throw new Error(`Operator ${x.op} is not supported here.`);
  }
  if (x.isFunctionNode) {
    const name = String(x.fn.name), args = (x.args as MathNode[]).map(go);
    if (name === 'log') return args.length === 2 ? (v) => Math.log(args[0](v)) / Math.log(args[1](v)) : (v) => Math.log(args[0](v));
    if (UNARY[name] && args.length === 1) { const f = UNARY[name]; return (v) => f(args[0](v)); }
    if ((name === 'min' || name === 'max') && args.length > 2) return (v) => Math[name](...args.map((a) => a(v)));
    if (BINARY[name] && args.length === 2) { const f = BINARY[name]; return (v) => f(args[0](v), args[1](v)); }
    throw new Error(`Function ${name}() is not supported here.`);
  }
  if (x.isConditionalNode) { const c = go(x.condition), a = go(x.trueExpr), b = go(x.falseExpr); return (v) => (c(v) ? a(v) : b(v)); }
  throw new Error('Unsupported expression.');
}
export const compileText = (source: string, names: string[], scope: Record<string, unknown>, what = 'expression') => compileNode(parseText(source, what), names, scope);

/** Symbolic partial derivative where mathjs can, central differences otherwise. */
export function partial(source: string, names: string[], k: number, scope: Record<string, unknown>): { f: Fn; text: string } {
  try {
    const d = derivative(source.replace(/\bln\s*\(/g, 'log('), names[k]);
    return { f: compileNode(d, names, scope), text: d.toString().replace(/\blog\(/g, 'ln(') };
  } catch {
    const g = compileText(source, names, scope);
    return { f: (v) => { const h = 1e-6 * Math.max(1, Math.abs(v[k])); const p = v.slice(), m = v.slice(); p[k] += h; m[k] -= h; return (g(p) - g(m)) / (2 * h); }, text: `d/d${names[k]} (numerical)` };
  }
}

/** The text of an argument: "…", a text variable, or a remembered formula. */
export const textOf = (raw: string, ctx: TopicContext): string => unquote(ctx.sources.get(raw) ?? (typeof ctx.scope[raw] === 'string' ? String(ctx.scope[raw]) : raw));
export function texts(raw: string, ctx: TopicContext): string[] {
  if (raw.startsWith('[')) return listItems(raw).map((t) => textOf(t, ctx));
  const value = ctx.scope[raw];
  if (Array.isArray(value)) return value.map(String);
  return [textOf(raw, ctx)];
}
export const plainValue = (v: unknown): unknown => (v && typeof (v as { toArray?: unknown }).toArray === 'function' ? (v as { toArray: () => unknown }).toArray() : v);
export function numberArg(args: Args, ctx: TopicContext, name: string, fallback: number, min = -Infinity, max = Infinity): number {
  const raw = args.get(name);
  if (raw === undefined) return fallback;
  const v = Number(ctx.evaluate(raw));
  if (!Number.isFinite(v) || v < min || v > max) throw new Error(`${name} must be a number${Number.isFinite(min) ? ` from ${min}` : ''}${Number.isFinite(max) ? ` to ${max}` : ''}.`);
  return v;
}
export function numberList(raw: string, ctx: TopicContext, name: string): number[] {
  const v = plainValue(ctx.evaluate(raw));
  const list = Array.isArray(v) ? v.map((x) => Number(plainValue(x))) : [Number(v)];
  if (!list.length || list.some((x) => !Number.isFinite(x))) throw new Error(`${name} must be a list of numbers.`);
  return list;
}
export const round = (v: number, digits = 10) => (Math.abs(v) < 1e-13 ? 0 : Number(v.toPrecision(digits)));
export const short = (v: number) => (!Number.isFinite(v) ? '\\infty' : Math.abs(v) < 1e-12 ? '0' : String(Number(v.toPrecision(6))).replace(/e\+?(-?\d+)$/, '\\times 10^{$1}'));

/** Seeded generator (mulberry32). */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Solve A x = b by Gaussian elimination with partial pivoting; null if singular. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
    if (!(Math.abs(M[p][k]) > 1e-300)) return null;
    [M[k], M[p]] = [M[p], M[k]];
    for (let i = k + 1; i < n; i++) { const f = M[i][k] / M[k][k]; for (let j = k; j <= n; j++) M[i][j] -= f * M[k][j]; }
  }
  const x = Array.from({ length: n }, () => 0);
  for (let i = n - 1; i >= 0; i--) x[i] = (M[i][n] - M[i].slice(i + 1, n).reduce((s, v, j) => s + v * x[i + 1 + j], 0)) / M[i][i];
  return x;
}
export function inverse(A: number[][]): number[][] | null {
  const columns = A.map((_, j) => solve(A, A.map((__, i) => +(i === j))));
  return columns.some((c) => !c) ? null : A.map((_, i) => A.map((__, j) => columns[j]![i]));
}
