/** A7 symbolic regression (bounded exhaustive search) and A9 complex analysis. */
import { parse, complex, derivative, rationalize, type Complex } from 'mathjs';
import { solve } from './mathLab';

const UNARY: Record<string, (v: number) => number> = { x: (v) => v, 'x^2': (v) => v * v, 'x^3': (v) => v ** 3, '1/x': (v) => 1 / v, 'sqrt(x)': Math.sqrt, 'log(x)': Math.log, 'exp(x)': Math.exp, 'sin(x)': Math.sin, 'cos(x)': Math.cos };
export const PENALTY = 0.005;

const OPS: [(u: string) => string, (v: number) => number][] = [
  [(u) => `(${u})^2`, (v) => v * v], [(u) => `sqrt(${u})`, Math.sqrt], [(u) => `log(${u})`, Math.log], [(u) => `1/(${u})`, (v) => 1 / v],
  [(u) => `exp(${u})`, Math.exp], [(u) => `exp(-(${u}))`, (v) => Math.exp(-v)], [(u) => `sin(${u})`, Math.sin], [(u) => `cos(${u})`, Math.cos],
];
const JOIN: [string, (a: number, b: number) => number][] = [['+', (a, b) => a + b], ['-', (a, b) => a - b], ['*', (a, b) => a * b], ['/', (a, b) => a / b]];

/** All expression trees up to two operator levels; size = number of nodes. */
export function expressionTrees(inputs: number[][]): Term[] {
  const seen = new Set<string>(), all: Term[] = [];
  const add = (into: Term[], name: string, v: number[], size: number) => {
    if (!v.every((q) => Number.isFinite(q) && Math.abs(q) < 1e12) || v.every((q) => q === v[0])) return;
    const key = v.map((q) => q.toPrecision(8)).join();
    if (seen.has(key)) return;
    seen.add(key); const t = { name, v, size }; into.push(t); all.push(t);
  };
  const leaves: Term[] = [], first: Term[] = [], second: Term[] = [];
  inputs.forEach((v, i) => add(leaves, `x${i + 1}`, v, 1));
  const grow = (from: Term[], into: Term[]) => {
    for (const t of from) {
      for (const [name, g] of OPS) add(into, name(t.name), t.v.map(g), t.size + 1);
      for (const l of leaves) for (const [op, g] of JOIN) {
        add(into, `(${t.name}${op}${l.name})`, t.v.map((q, i) => g(q, l.v[i])), t.size + 2);
        if (op === '-' || op === '/') add(into, `(${l.name}${op}${t.name})`, t.v.map((q, i) => g(l.v[i], q)), t.size + 2);
      }
    }
  };
  grow(leaves, first);
  grow(first, second);
  return all;
}

type Term = { name: string; v: number[]; size: number };
/** Test rows (20%) are held back until the five equations are chosen; ranking uses 5-fold cross-validation on the rest. */
export function regress(text: string, seed = 1, chronological = false) {
  const rows = text.trim().split(/\n+/).map((r) => r.trim().split(/[\s,;]+/).map(Number));
  const cols = rows[0].length - 1, n = rows.length;
  if (n < 10 || n > 2000 || cols < 1 || cols > 4 || rows.some((r) => r.length !== cols + 1 || r.some((v) => !Number.isFinite(v)))) throw new Error('Give 10–2000 rows: 1–4 input columns, then the target.');
  const y = rows.map((r) => r[cols]);
  const order = rows.map((_, i) => i);
  if (!chronological) {
    let a = seed >>> 0;
    for (let i = n - 1; i > 0; i--) { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; const j = Math.floor((a / 2 ** 32) * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  }
  const testSet = order.slice(n - Math.max(2, Math.round(n * 0.2))), dev = order.slice(0, n - testSet.length);
  const usable = expressionTrees(Array.from({ length: cols }, (_, c) => rows.map((r) => r[c])));
  // two-term sums are built from the small trees only, to keep the search bounded
  const small = usable.filter((t) => t.size <= (cols > 2 ? 2 : 3));
  const solveFor = (set: Term[], idx: number[]) => {
    const X = idx.map((i) => [1, ...set.map((t) => t.v[i])]);
    return solve(X[0].map((_, a) => X[0].map((__, b) => X.reduce((s, r) => s + r[a] * r[b], 0))), X[0].map((_, a) => X.reduce((s, r, k) => s + r[a] * y[idx[k]], 0)));
  };
  const predict = (set: Term[], c: number[], i: number) => set.reduce((s, t, j) => s + c[j + 1] * t.v[i], c[0]);
  // chronological data: each fold is validated on a model fitted only to earlier rows
  const size = Math.floor(dev.length / (chronological ? 6 : 5));
  const folds = Array.from({ length: 5 }, (_, f) => {
    const from = (chronological ? f + 1 : f) * size, to = f === 4 ? dev.length : from + size;
    return { valid: dev.slice(from, to), train: chronological ? dev.slice(0, from) : [...dev.slice(0, from), ...dev.slice(to)] };
  });
  const mean = dev.reduce((s, i) => s + y[i], 0) / dev.length;
  const variance = dev.reduce((s, i) => s + (y[i] - mean) ** 2, 0) / dev.length || 1;
  const found: { set: Term[]; cvMse: number; score: number }[] = [];
  const consider = (set: Term[]) => {
    let sum = 0, count = 0;
    for (const f of folds) {
      const c = solveFor(set, f.train);
      if (!c) return;
      for (const i of f.valid) { sum += (predict(set, c, i) - y[i]) ** 2; count++; }
    }
    if (Number.isFinite(sum)) found.push({ set, cvMse: sum / count, score: sum / count / variance + PENALTY * set.reduce((s, t) => s + t.size, 0) });
  };
  usable.forEach((t) => consider([t]));
  small.forEach((a, i) => small.slice(i + 1).forEach((b) => consider([a, b])));
  found.sort((a, b) => a.score - b.score);
  const seen = new Set<string>(), candidates = [];
  for (const { set, cvMse } of found) {
    const c = solveFor(set, dev);
    if (!c) continue;
    const predicted = rows.map((_, i) => predict(set, c, i));
    const key = predicted.map((v) => v.toPrecision(5)).join();
    if (seen.has(key)) continue; // numerically equivalent to a better-ranked formula
    seen.add(key);
    const err = testSet.map((i) => predicted[i] - y[i]);
    const testMean = testSet.reduce((s, i) => s + y[i], 0) / testSet.length;
    const total = testSet.reduce((s, i) => s + (y[i] - testMean) ** 2, 0);
    const sse = err.reduce((s, e) => s + e * e, 0);
    const num = (v: number) => Number(v.toPrecision(5));
    candidates.push({ formula: `y = ${num(c[0])}${set.map((t, j) => ` + (${num(c[j + 1])})*${t.name}`).join('')}`, complexity: set.reduce((s, t) => s + t.size, 0), cvRmse: Math.sqrt(cvMse), rmse: Math.sqrt(sse / err.length), mae: err.reduce((s, e) => s + Math.abs(e), 0) / err.length, r2: total ? 1 - sse / total : null, predicted });
    if (candidates.length === 5) break;
  }
  return { y, searched: found.length, devCount: dev.length, testRows: testSet, seed, chronological, candidates };
}

export function evalComplex(f: string) {
  const code = parse(f).compile();
  return (re: number, im: number): { re: number; im: number } => {
    const v = code.evaluate({ z: complex(re, im) }) as Complex | number;
    const out = typeof v === 'number' ? { re: v, im: 0 } : { re: v.re, im: v.im };
    if (!Number.isFinite(out.re) || !Number.isFinite(out.im)) throw new Error('f is not finite at a required point (a pole on the path?).');
    return out;
  };
}

type C = { re: number; im: number };
/** Trapezoid rule, counter-clockwise on |z − (a+bi)| = R. */
function circle(F: (re: number, im: number) => C, a: number, b: number, R: number, N = 2000): C {
  let re = 0, im = 0;
  for (let k = 0; k < N; k++) {
    const t = (2 * Math.PI * k) / N, v = F(a + R * Math.cos(t), b + R * Math.sin(t));
    const dr = -R * Math.sin(t), di = R * Math.cos(t);
    re += v.re * dr - v.im * di; im += v.re * di + v.im * dr;
  }
  return { re: (re * 2 * Math.PI) / N, im: (im * 2 * Math.PI) / N };
}

/** Poles of a rational function of z with real coefficients (Durand–Kerner); null when unsupported. */
type Cx = { re: number; im: number; add: (v: Cx | number) => Cx; sub: (v: Cx) => Cx; mul: (v: Cx) => Cx; div: (v: Cx) => Cx; pow: (k: number) => Cx };
const zc = (re: number, im: number) => complex(re, im) as unknown as Cx;

export function findPoles(f: string): C[] | null {
  let q: number[];
  try {
    const top = rationalize(f, {}, true) as unknown as { denominator: { toString(): string } | null; variables: string[] };
    if (top.variables.some((v) => v !== 'z')) return null;
    if (!top.denominator) return [];
    q = (rationalize(top.denominator.toString(), {}, true) as unknown as { coefficients: number[] }).coefficients.map(Number);
  } catch { return null; }
  while (q.length && q[q.length - 1] === 0) q.pop();
  const n = q.length - 1;
  if (n < 1) return [];
  if (n > 8) return null;
  const monic = q.map((c) => c / q[n]);
  const P = (z: Cx) => monic.reduceRight((acc, c) => acc.mul(z).add(c), zc(0, 0));
  let roots = Array.from({ length: n }, (_, k) => zc(0.4, 0.9).pow(k) as Cx);
  for (let it = 0; it < 500; it++) roots = roots.map((z, i) => z.sub(P(z).div(roots.reduce((d, w, j) => (i === j ? d : d.mul(z.sub(w))), zc(1, 0)))));
  // a repeated root shows up as a tight cluster: replace it by its centre
  const groups: Cx[][] = [];
  for (const z of roots) { const g = groups.find((h) => Math.hypot(h[0].re - z.re, h[0].im - z.im) < 1e-2); if (g) g.push(z); else groups.push([z]); }
  const tidy = (v: number) => (Math.abs(v - Math.round(v)) < 1e-6 ? Math.round(v) : v);
  return groups.map((g) => ({ re: tidy(g.reduce((s, z) => s + z.re, 0) / g.length), im: tidy(g.reduce((s, z) => s + z.im, 0) / g.length) }));
}

export function analyzeComplex(f: string, a: number, b: number, radius: number) {
  if (!(radius > 0) || ![a, b].every(Number.isFinite)) throw new Error('Give a finite point and a positive radius.');
  const F = evalComplex(f);
  let point = null;
  try {
    const h = 1e-5, w = F(a, b);
    const r = F(a + h, b), l = F(a - h, b), u = F(a, b + h), d = F(a, b - h);
    const ux = (r.re - l.re) / (2 * h), vx = (r.im - l.im) / (2 * h), uy = (u.re - d.re) / (2 * h), vy = (u.im - d.im) / (2 * h);
    const scale = Math.max(1, Math.hypot(ux, vx)), residual = Math.hypot(ux - vy, uy + vx);
    // central difference quotients along four directions must agree
    const quotients = [0, 1, 2, 3].map((k) => {
      const c = h * Math.cos((k * Math.PI) / 4), s = h * Math.sin((k * Math.PI) / 4), p = F(a + c, b + s), m = F(a - c, b - s);
      const x = p.re - m.re, y = p.im - m.im, den = 2 * h * h;
      return { re: (x * c + y * s) / den, im: (y * c - x * s) / den };
    });
    const spread = Math.max(...quotients.map((q) => Math.hypot(q.re - quotients[0].re, q.im - quotients[0].im)));
    let symbolic: string | null = null;
    try { symbolic = derivative(f, 'z').toString(); } catch { /* no symbolic rule, e.g. conj */ }
    point = { value: w, modulus: Math.hypot(w.re, w.im), argument: Math.atan2(w.im, w.re), conjugate: { re: w.re, im: -w.im }, cauchyRiemann: { residual, satisfied: residual < 1e-4 * scale }, directionSpread: spread, derivative: spread < 1e-4 * scale ? quotients[0] : null, symbolic };
  } catch { /* f is singular at z0 */ }
  const all = findPoles(f);
  const dist = (p: C) => Math.hypot(p.re - a, p.im - b);
  if (all?.some((p) => Math.abs(dist(p) - radius) < 1e-3 * radius)) throw new Error('A pole lies on or too near the contour; change the radius.');
  const integral = circle(F, a, b, radius);
  let theorem = null;
  if (all) {
    const inside = all.filter((p) => dist(p) < radius).map((p) => {
      const gap = Math.min(0.5, ...all.filter((o) => o !== p).map((o) => Math.hypot(o.re - p.re, o.im - p.im) / 2));
      const c = circle(F, p.re, p.im, gap);
      return { pole: p, residue: { re: c.im / (2 * Math.PI), im: -c.re / (2 * Math.PI) } };
    });
    const sum = inside.reduce((s, q) => ({ re: s.re + q.residue.re, im: s.im + q.residue.im }), { re: 0, im: 0 });
    const value = { re: -2 * Math.PI * sum.im, im: 2 * Math.PI * sum.re };
    theorem = { inside, value, difference: Math.hypot(value.re - integral.re, value.im - integral.im) };
  }
  return { point, integral, theorem, direction: 'counter-clockwise' };
}
