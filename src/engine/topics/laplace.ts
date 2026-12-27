/**
 * Topic 7 — Laplace transforms, inverse transforms and linear ODEs.
 * Functions built from polynomials, exp, sin, cos, sinh, cosh, step u(t - c) and delta(t - c) are
 * transformed exactly; inverses use partial fractions; every result is checked numerically.
 */
import { parse, type MathNode } from 'mathjs';
import type { Args } from './args';
import { asBool, listItems, unquote } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { C, c, add, sub, mul, div, abs, conj, scale, cexp, cShow } from './cplx';
import { niceNumber, niceTex } from './nice';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ───────────── exponential polynomials: Σ c·t^n·e^{a t}·u(t − s)  and  c·δ(t − at) ───────────── */
/** `shift`: the term is written in (t − shift), as inverse transforms of delayed images are. */
export interface Term { c: C; n: number; a: C; s: number; delta: number | null; shift?: number }
const term = (cf: C, n = 0, a: C = c(0), s = 0, delta: number | null = null): Term => ({ c: cf, n, a, s, delta });
const isZero = (z: C) => abs(z) < 1e-13;

function compress(terms: Term[]): Term[] {
  const out: Term[] = [];
  for (const t of terms) {
    const same = out.find((q) => q.n === t.n && q.s === t.s && q.delta === t.delta && abs(sub(q.a, t.a)) < 1e-10);
    if (same) same.c = add(same.c, t.c); else out.push({ ...t });
  }
  return out.filter((t) => !isZero(t.c));
}
const evalSmooth = (t: Term, x: number) => { const y = x - (t.shift ?? 0); return scale(mul(t.c, cexp(scale(t.a, y))), y ** t.n); };
function product(p: Term[], q: Term[]): Term[] {
  const out: Term[] = [];
  for (const x of p) for (const y of q) {
    if (x.delta !== null && y.delta !== null) throw new Error('A product of two delta functions is not defined.');
    if (x.delta !== null || y.delta !== null) {
      const d = x.delta !== null ? x : y, f = x.delta !== null ? y : x;
      if (d.delta! >= f.s) out.push(term(mul(d.c, evalSmooth(f, d.delta!)), 0, c(0), 0, d.delta));
      continue;
    }
    out.push(term(mul(x.c, y.c), x.n + y.n, add(x.a, y.a), Math.max(x.s, y.s)));
  }
  if (out.length > 200) throw new Error('The expression expands into too many terms.');
  return compress(out);
}
const constantOf = (terms: Term[]): C | null => (terms.length === 0 ? c(0) : terms.length === 1 && terms[0].n === 0 && isZero(terms[0].a) && terms[0].s === 0 && terms[0].delta === null ? terms[0].c : null);
/** k·t + m, or null. */
function linearOf(terms: Term[]): { k: C; m: C } | null {
  let k = c(0), m = c(0);
  for (const t of terms) {
    if (!isZero(t.a) || t.s !== 0 || t.delta !== null || t.n > 1) return null;
    if (t.n === 1) k = t.c; else m = t.c;
  }
  return { k, m };
}
const exponential = (arg: { k: C; m: C }, factor = c(1)): Term[] => [term(mul(factor, cexp(arg.m)), 0, arg.k)];

export function expand(node: MathNode, variable: string): Term[] {
  const x = node as Any;
  const walk = (n: MathNode) => expand(n, variable);
  if (x.isParenthesisNode) return walk(x.content);
  if (x.isConstantNode) return compress([term(c(Number(x.value)))]);
  if (x.isSymbolNode) {
    if (x.name === variable) return [term(c(1), 1)];
    const known: Record<string, C> = { pi: c(Math.PI), e: c(Math.E), i: c(0, 1) };
    if (known[x.name]) return [term(known[x.name])];
    throw new Error(`Unknown symbol "${x.name}". Use ${variable}, pi, e and the functions exp, sin, cos, sinh, cosh, u, delta.`);
  }
  if (x.isOperatorNode) {
    const [p, q] = x.args as MathNode[];
    if (x.fn === 'unaryMinus') return walk(p).map((t) => ({ ...t, c: scale(t.c, -1) }));
    if (x.fn === 'unaryPlus') return walk(p);
    if (x.fn === 'add') return compress([...walk(p), ...walk(q)]);
    if (x.fn === 'subtract') return compress([...walk(p), ...walk(q).map((t) => ({ ...t, c: scale(t.c, -1) }))]);
    if (x.fn === 'multiply') return product(walk(p), walk(q));
    if (x.fn === 'divide') {
      const bottom = walk(q);
      if (bottom.length === 1 && bottom[0].n === 0 && bottom[0].s === 0 && bottom[0].delta === null) return product(walk(p), [term(div(c(1), bottom[0].c), 0, scale(bottom[0].a, -1))]);
      throw new Error('Division is only supported by a number or an exponential (no 1/t).');
    }
    if (x.fn === 'pow') {
      const base = walk(p), power = walk(q);
      const b = constantOf(base), e = constantOf(power);
      if (b && e) return [term(c(Math.pow(b.re, e.re)))];
      if (b) {
        const lin = linearOf(power);
        if (lin && b.re > 0 && b.im === 0) return exponential({ k: scale(lin.k, Math.log(b.re)), m: scale(lin.m, Math.log(b.re)) });
      }
      if (e && e.im === 0 && Number.isInteger(e.re) && e.re >= 0 && e.re <= 12) {
        let out: Term[] = [term(c(1))];
        for (let k = 0; k < e.re; k++) out = product(out, base);
        return out;
      }
      throw new Error('Only whole, non-negative powers are supported (no sqrt(t) or 1/t).');
    }
  }
  if (x.isFunctionNode) {
    const name = String(x.fn.name);
    const args = (x.args as MathNode[]).map(walk);
    if (name === 'sqrt' && constantOf(args[0])) return [term(c(Math.sqrt(constantOf(args[0])!.re)))];
    const lin = args.length === 1 ? linearOf(args[0]) : null;
    if (!lin) throw new Error(`${name}() needs a linear argument such as ${name}(2*${variable} + 1).`);
    const neg = { k: scale(lin.k, -1), m: scale(lin.m, -1) };
    const iarg = { k: mul(c(0, 1), lin.k), m: mul(c(0, 1), lin.m) };
    const miarg = { k: mul(c(0, -1), lin.k), m: mul(c(0, -1), lin.m) };
    if (name === 'exp') return exponential(lin);
    if (name === 'sin') return compress([...exponential(iarg, c(0, -0.5)), ...exponential(miarg, c(0, 0.5))]);
    if (name === 'cos') return compress([...exponential(iarg, c(0.5)), ...exponential(miarg, c(0.5))]);
    if (name === 'sinh') return compress([...exponential(lin, c(0.5)), ...exponential(neg, c(-0.5))]);
    if (name === 'cosh') return compress([...exponential(lin, c(0.5)), ...exponential(neg, c(0.5))]);
    if (['u', 'heaviside', 'step', 'delta', 'dirac'].includes(name)) {
      if (isZero(lin.k) || lin.k.im || lin.m.im) throw new Error(`${name}() needs an argument such as ${variable} - 2.`);
      const at = -lin.m.re / lin.k.re;
      if (name === 'delta' || name === 'dirac') return at >= 0 ? [term(c(1 / Math.abs(lin.k.re)), 0, c(0), 0, at)] : [];
      if (lin.k.re > 0) return [term(c(1), 0, c(0), Math.max(0, at))];
      return at <= 0 ? [] : [term(c(1)), term(c(-1), 0, c(0), at)];
    }
    throw new Error(`${name}() has no exact Laplace transform here. Supported: exp, sin, cos, sinh, cosh, u, delta and powers of ${variable}.`);
  }
  throw new Error('Unsupported expression.');
}

export const evaluateTerms = (terms: Term[], x: number) => terms.reduce((s, t) => (t.delta === null && x >= t.s ? s + evalSmooth(t, x).re : s), 0);

/* ───────────── rational functions kept in factored form ───────────── */
export type Poly = C[]; // ascending powers
export interface Root { r: C; m: number }
export interface Rational { num: Poly; den: Root[]; d: number } // num / Π(s − r)^m · e^{−d s}

const trim = (p: Poly): Poly => { const size = Math.max(1, ...p.map(abs)); const out = p.slice(); while (out.length > 1 && abs(out[out.length - 1]) < 1e-11 * size) out.pop(); return out; };
const padd = (p: Poly, q: Poly): Poly => Array.from({ length: Math.max(p.length, q.length) }, (_, i) => add(p[i] ?? c(0), q[i] ?? c(0)));
const pmul = (p: Poly, q: Poly): Poly => { const out = Array.from({ length: p.length + q.length - 1 }, () => c(0)); p.forEach((a, i) => q.forEach((b, j) => (out[i + j] = add(out[i + j], mul(a, b))))); return out; };
const peval = (p: Poly, z: C) => p.reduceRight((s, a) => add(mul(s, z), a), c(0));
const pderiv = (p: Poly): Poly => (p.length > 1 ? p.slice(1).map((a, i) => scale(a, i + 1)) : [c(0)]);
const fromRoots = (roots: Root[]): Poly => roots.reduce((p, { r, m }) => { let out = p; for (let i = 0; i < m; i++) out = pmul(out, [scale(r, -1), c(1)]); return out; }, [c(1)] as Poly);
const snapRoot = (z: C): C => { const s = (v: number) => (Math.abs(v - Math.round(v * 2) / 2) < 1e-7 ? Math.round(v * 2) / 2 : v); return c(s(z.re), s(z.im)); };

/** All roots with multiplicities (Durand-Kerner, then clusters refined by Newton on a derivative). */
export function polyRoots(input: Poly): Root[] {
  const p = trim(input);
  const degree = p.length - 1;
  if (degree < 1) return [];
  if (degree > 24) throw new Error('The polynomial degree is too large (24 at most).');
  const monic = p.map((a) => div(a, p[degree]));
  const bound = 1 + Math.max(...monic.slice(0, -1).map(abs));
  let z = Array.from({ length: degree }, (_, k) => c(bound * 0.6 * Math.cos((2 * Math.PI * k) / degree + 0.4), bound * 0.6 * Math.sin((2 * Math.PI * k) / degree + 0.4)));
  for (let it = 0; it < 800; it++) {
    let moved = 0;
    z = z.map((x, i) => {
      const bottom = z.reduce((s, y, j) => (i === j ? s : mul(s, sub(x, y))), c(1));
      if (abs(bottom) === 0) return add(x, c(1e-8, 1e-8));
      const step = div(peval(monic, x), bottom);
      moved = Math.max(moved, abs(step));
      return sub(x, step);
    });
    if (moved < 1e-15 * bound) break;
  }
  const out: Root[] = [];
  const left = z.slice();
  while (left.length) {
    const seed = left[0];
    for (const radius of [3e-2, 5e-3, 5e-4, 1e-5, 1e-8, Infinity]) {
      const rad = radius === Infinity ? 0 : radius * Math.max(1, abs(seed));
      const near = left.map((v, i) => ({ v, i })).filter(({ v, i }) => i === 0 || abs(sub(v, seed)) <= rad);
      const m = near.length;
      let r = scale(near.reduce((s, q) => add(s, q.v), c(0)), 1 / m);
      let g = monic;
      for (let k = 1; k < m; k++) g = pderiv(g);
      const dg = pderiv(g);
      for (let k = 0; k < 40; k++) { const slope = peval(dg, r); if (abs(slope) === 0) break; const step = div(peval(g, r), slope); r = sub(r, step); if (abs(step) < 1e-15) break; }
      r = snapRoot(r);
      // accept a multiple root only if all lower derivatives vanish there
      let h = monic, ok = true;
      for (let k = 0; k < m && m > 1; k++) {
        const size = h.reduce((s, a, i) => s + abs(a) * Math.max(1, abs(r)) ** i, 0);
        if (abs(peval(h, r)) > 1e-7 * size) { ok = false; break; }
        h = pderiv(h);
      }
      if (!ok) continue;
      out.push({ r, m });
      for (const q of near.sort((a, b) => b.i - a.i)) left.splice(q.i, 1);
      break;
    }
  }
  return out.sort((a, b) => a.r.re - b.r.re || a.r.im - b.r.im);
}

const sameRoot = (a: C, b: C) => abs(sub(a, b)) < 1e-6 * Math.max(1, abs(a));
function mergeRoots(a: Root[], b: Root[], how: (x: number, y: number) => number): Root[] {
  const out = a.map((q) => ({ ...q }));
  for (const q of b) { const same = out.find((p) => sameRoot(p.r, q.r)); if (same) same.m = how(same.m, q.m); else out.push({ ...q }); }
  return out;
}
/** Sum rational functions that share the same delay. */
export function combine(list: Rational[]): Rational[] {
  const groups: Rational[] = [];
  for (const delay of [...new Set(list.map((q) => Number(q.d.toFixed(10))))].sort((a, b) => a - b)) {
    const same = list.filter((q) => Number(q.d.toFixed(10)) === delay);
    const den = same.reduce((t, q) => mergeRoots(t, q.den, Math.max), [] as Root[]);
    let num: Poly = [c(0)];
    for (const q of same) {
      const missing = den.map((r) => ({ r: r.r, m: r.m - (q.den.find((p) => sameRoot(p.r, r.r))?.m ?? 0) })).filter((r) => r.m > 0);
      num = padd(num, pmul(q.num, fromRoots(missing)));
    }
    num = trim(num);
    if (num.length === 1 && abs(num[0]) < 1e-11) continue;
    groups.push({ num, den, d: delay });
  }
  return groups;
}

/** L{f}(s) as a list of rational functions with delays. */
export function transformTerms(terms: Term[]): Rational[] {
  const out: Rational[] = [];
  const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));
  for (const t of terms) {
    if (t.delta !== null) { out.push({ num: [t.c], den: [], d: t.delta }); continue; }
    // shift to τ = t − s:  (τ + s)^n e^{a(τ+s)}
    const front = mul(t.c, cexp(scale(t.a, t.s)));
    for (let k = 0; k <= t.n; k++) {
      const weight = (factorial(t.n) / (factorial(k) * factorial(t.n - k))) * t.s ** (t.n - k) * factorial(k);
      if (weight === 0) continue;
      out.push({ num: [scale(front, weight)], den: [{ r: t.a, m: k + 1 }], d: t.s });
    }
  }
  return out;
}

/** Partial fractions → inverse transform, as exponential-polynomial terms. */
export function inverseRational(groups: Rational[]) {
  const terms: Term[] = [];
  const fractions: Array<{ pole: C; power: number; value: C; d: number }> = [];
  const impulses: Array<{ order: number; value: C; d: number }> = [];
  for (const q of groups) {
    const bottom = fromRoots(q.den);
    let rest = q.num.slice();
    // polynomial part of an improper fraction
    while (rest.length >= bottom.length && rest.length) {
      const lead = div(rest[rest.length - 1], bottom[bottom.length - 1]);
      const shift = rest.length - bottom.length;
      if (abs(lead) > 1e-11) impulses.push({ order: shift, value: lead, d: q.d });
      bottom.forEach((b, i) => (rest[i + shift] = sub(rest[i + shift], mul(lead, b))));
      rest.pop();
    }
    if (!rest.length) rest = [c(0)];
    for (const { r, m } of q.den) {
      // Taylor series of numerator and of the other factors around the pole
      const numerator: C[] = [];
      let g = rest, f = 1;
      for (let k = 0; k < m; k++) { numerator.push(scale(peval(g, r), 1 / f)); g = pderiv(g); f *= k + 1; }
      let other: C[] = [c(1), ...Array.from({ length: m - 1 }, () => c(0))];
      for (const p of q.den) {
        if (sameRoot(p.r, r)) continue;
        for (let k = 0; k < p.m; k++) other = other.map((v, i) => add(mul(v, sub(r, p.r)), i ? other[i - 1] : c(0)));
      }
      const h: C[] = [];
      for (let k = 0; k < m; k++) {
        let v = numerator[k];
        for (let i = 1; i <= k; i++) v = sub(v, mul(other[i], h[k - i]));
        h.push(div(v, other[0]));
      }
      let fact = 1;
      for (let j = 1; j <= m; j++) {
        const value = h[m - j];
        if (j > 1) fact *= j - 1;
        if (abs(value) < 1e-10) continue;
        fractions.push({ pole: r, power: j, value, d: q.d });
        terms.push({ ...term(scale(value, 1 / fact), j - 1, r, q.d), shift: q.d });
      }
    }
  }
  return { terms, fractions, impulses };
}

/* ───────────── printing ───────────── */
const realPoly = (p: Poly) => p.map((a) => a.re);
export function polyText(coefficients: number[], v: string): string {
  const parts: string[] = [];
  for (let k = coefficients.length - 1; k >= 0; k--) {
    const a = coefficients[k];
    if (Math.abs(a) < 1e-10) continue;
    const mag = niceNumber(Math.abs(a));
    const power = k === 0 ? '' : k === 1 ? v : `${v}^${k}`;
    const body = !power ? mag : mag === '1' ? power : `${/[/ ]/.test(mag) ? `(${mag})` : mag}*${power}`;
    parts.push(parts.length ? `${a < 0 ? '- ' : '+ '}${body}` : `${a < 0 ? '-' : ''}${body}`);
  }
  return parts.join(' ') || '0';
}
/** Real fraction for each delay: numerator / product of real linear and quadratic factors. */
export function rationalText(groups: Rational[]): string {
  if (!groups.length) return '0';
  return groups.map((q) => {
    const factors: string[] = [];
    for (const { r, m } of q.den) {
      if (r.im < -1e-9) continue;
      const base = Math.abs(r.im) < 1e-9 ? polyText([-r.re, 1], 's') : polyText([r.re * r.re + r.im * r.im, -2 * r.re, 1], 's');
      const body = base === 's' ? 's' : `(${base})`;
      factors.push(m > 1 ? `${body}^${m}` : body);
    }
    const top = polyText(realPoly(q.num), 's');
    const wrap = /[ /]/.test(top) && factors.length ? `(${top})` : top;
    const fraction = factors.length ? `${wrap}/${factors.length > 1 ? `(${factors.join('*')})` : factors[0]}` : top;
    return q.d ? `exp(-${q.d === 1 ? '' : `${niceNumber(q.d)}*`}s)*${/^-/.test(fraction) || /[+-] /.test(fraction) ? `(${fraction})` : fraction}` : fraction;
  }).join(' + ').replace(/\+ -/g, '- ');
}
/** Real form of an exponential-polynomial, grouped by conjugate pairs. */
export function timeText(terms: Term[], v: string): string {
  const parts: string[] = [];
  for (const t of terms) {
    if (t.a.im < -1e-9) continue;
    if (t.delta !== null) { const k = niceNumber(t.c.re); parts.push(`${k === '1' ? '' : `${k}*`}delta(${v}${t.delta ? ` - ${niceNumber(t.delta)}` : ''})`); continue; }
    const x = t.s ? `(${v} - ${niceNumber(t.s)})` : v;
    const power = t.n === 0 ? '' : t.n === 1 ? x : `${x}^${t.n}`;
    const growth = Math.abs(t.a.re) < 1e-9 ? '' : `exp(${t.a.re === 1 ? '' : t.a.re === -1 ? '-' : `${niceNumber(t.a.re)}*`}${x})`;
    const make = (coefficient: number, wave: string) => {
      if (Math.abs(coefficient) < 1e-10) return;
      const factors = [power, growth, wave].filter(Boolean);
      const mag = niceNumber(Math.abs(coefficient));
      const head = factors.length && mag === '1' ? '' : /[/ ]/.test(mag) && factors.length ? `(${mag})` : mag;
      const body = [head, ...factors].filter(Boolean).join('*') + (t.s ? `*u(${v} - ${niceNumber(t.s)})` : '');
      parts.push(`${coefficient < 0 ? '-' : ''}${body}`);
    };
    if (t.a.im > 1e-9) {
      const w = `${Math.abs(t.a.im - 1) < 1e-9 ? '' : `${niceNumber(t.a.im)}*`}${x}`;
      make(2 * t.c.re, `cos(${w})`); make(-2 * t.c.im, `sin(${w})`);
    } else make(t.c.re, '');
  }
  return parts.join(' + ').replace(/\+ -/g, '- ') || '0';
}

/* ───────────── F(s) parser for inverse transforms ───────────── */
export function rationalOf(node: MathNode): Rational[] {
  const x = node as Any;
  const one = (value: C): Rational[] => (isZero(value) ? [] : [{ num: [value], den: [], d: 0 }]);
  const times = (p: Rational[], q: Rational[]) => combine(p.flatMap((a) => q.map((b) => ({ num: pmul(a.num, b.num), den: mergeRoots(a.den, b.den, (m, n) => m + n), d: a.d + b.d }))));
  const invert = (p: Rational[]): Rational[] => {
    const g = combine(p);
    if (!g.length) throw new Error('Division by zero.');
    if (g.length > 1) throw new Error('A sum containing different exp(-c*s) delays cannot be in a denominator.');
    const [q] = g;
    const lead = q.num[q.num.length - 1];
    return [{ num: fromRoots(q.den).map((a) => div(a, lead)), den: polyRoots(q.num), d: -q.d }];
  };
  if (x.isParenthesisNode) return rationalOf(x.content);
  if (x.isConstantNode) return one(c(Number(x.value)));
  if (x.isSymbolNode) {
    if (x.name === 's') return [{ num: [c(0), c(1)], den: [], d: 0 }];
    if (x.name === 'pi') return one(c(Math.PI));
    if (x.name === 'e') return one(c(Math.E));
    throw new Error(`F(s) may only use s, pi and e (found "${x.name}").`);
  }
  if (x.isOperatorNode) {
    const [p, q] = x.args as MathNode[];
    const minus = (list: Rational[]) => list.map((r) => ({ ...r, num: r.num.map((a) => scale(a, -1)) }));
    if (x.fn === 'unaryMinus') return minus(rationalOf(p));
    if (x.fn === 'unaryPlus') return rationalOf(p);
    if (x.fn === 'add') return combine([...rationalOf(p), ...rationalOf(q)]);
    if (x.fn === 'subtract') return combine([...rationalOf(p), ...minus(rationalOf(q))]);
    if (x.fn === 'multiply') return times(rationalOf(p), rationalOf(q));
    if (x.fn === 'divide') return times(rationalOf(p), invert(rationalOf(q)));
    if (x.fn === 'pow') {
      const n = Number((q.compile() as Any).evaluate());
      if (!Number.isInteger(n) || Math.abs(n) > 12) throw new Error('F(s) powers must be whole numbers (no sqrt(s)).');
      let out = one(c(1));
      const base = rationalOf(p);
      for (let k = 0; k < Math.abs(n); k++) out = times(out, base);
      return n < 0 ? invert(out) : out;
    }
  }
  if (x.isFunctionNode && x.fn.name === 'exp' && x.args.length === 1) {
    const inside = combine(rationalOf(x.args[0]));
    if (!inside.length) return one(c(1));
    const [q] = inside;
    if (inside.length > 1 || q.den.length || q.d || q.num.length > 2) throw new Error('Only exp(-c*s) delays are supported.');
    const d = -(q.num[1]?.re ?? 0);
    return [{ num: [c(Math.exp(q.num[0].re))], den: [], d }];
  }
  if (x.isFunctionNode && x.fn.name === 'sqrt') { const v = Number((x.compile() as Any).evaluate()); return one(c(v)); }
  throw new Error('F(s) must be a ratio of polynomials, optionally multiplied by exp(-c*s).');
}

const rationalAt = (groups: Rational[], s: number) => groups.reduce((t, q) => t + div(peval(q.num, c(s)), peval(fromRoots(q.den), c(s))).re * Math.exp(-q.d * s), 0);

/** ∫ f(t) e^{−st} dt by composite Simpson, split at the step points. */
function numericLaplace(terms: Term[], s: number, abscissa: number): number {
  const end = 45 / Math.max(0.2, s - abscissa);
  const cuts = [...new Set([0, ...terms.filter((t) => t.delta === null).map((t) => t.s)])].sort((a, b) => a - b);
  cuts.push(cuts[cuts.length - 1] + end);
  let total = terms.reduce((sum, t) => (t.delta === null ? sum : sum + t.c.re * Math.exp(-s * t.delta)), 0);
  for (let i = 0; i < cuts.length - 1; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]];
    const active = terms.filter((t) => t.delta === null && t.s <= a + 1e-12);
    const g = (x: number) => active.reduce((v, t) => v + evalSmooth(t, x).re, 0) * Math.exp(-s * x);
    const n = 8000, h = (b - a) / n;
    let sum = g(a) + g(b);
    for (let k = 1; k < n; k++) sum += (k % 2 ? 4 : 2) * g(a + k * h);
    total += (sum * h) / 3;
  }
  return total;
}

const readSource = (raw: string, ctx: TopicContext) => unquote(ctx.sources.get(raw) ?? (typeof ctx.scope[raw] === 'string' ? String(ctx.scope[raw]) : raw)).replace(/\bln\s*\(/g, 'log(');
const parseOrFail = (source: string, what: string) => { try { return parse(source); } catch (e) { throw new Error(`Cannot read ${what} = ${source}: ${(e as Error).message}`); } };
const timeAxis = (terms: Term[]) => {
  const decay = terms.filter((t) => t.a.re < -1e-9).map((t) => (6 + t.n * 2) / -t.a.re);
  const growing = terms.some((t) => t.a.re > 1e-9);
  const freq = terms.map((t) => Math.abs(t.a.im)).filter((w) => w > 1e-9);
  const delays = Math.max(0, ...terms.map((t) => t.delta ?? t.s));
  let span = decay.length ? Math.max(...decay) : 10;
  if (freq.length) span = Math.max(span, (3 * 2 * Math.PI) / Math.min(...freq));
  if (growing) span = Math.min(span, 4 / Math.max(...terms.map((t) => t.a.re)));
  return delays + Math.min(60, Math.max(2, span));
};
const sample = (f: (t: number) => number, end: number): Array<[number, number] | null> => Array.from({ length: 601 }, (_, i) => { const t = (end * i) / 600; const v = f(t); return Number.isFinite(v) ? [t, v] : null; });

function poleChart(groups: Rational[]): ChartSpec {
  const poles = groups.flatMap((q) => q.den.map((d) => [d.r.re, d.r.im] as [number, number]));
  const zeros = groups.length === 1 && groups[0].num.length > 1 ? polyRoots(groups[0].num).map((z) => [z.r.re, z.r.im] as [number, number]) : [];
  return { kind: 'xy', equal: true, titleEn: 'Poles and zeros in the s-plane', titleAr: 'الأقطاب والأصفار في مستوى s', xLabel: 'Re s', yLabel: 'Im s', series: [{ name: 'poles', mode: 'points', points: poles }, { name: 'zeros', mode: 'points', points: zeros }] };
}
const poleRows = (groups: Rational[]) => groups.flatMap((q) => q.den.map((d) => [cShow(d.r), d.m, q.d] as Array<string | number>));

/** Roots of P(s) give stability. */
const stability = (poles: C[]) => (poles.every((p) => p.re < -1e-9) ? 'stable' : poles.some((p) => p.re > 1e-9) ? 'unstable' : 'marginal (poles on the imaginary axis)');

export const LAPLACE_PARAMS = { order: ['function'], named: ['variable', 'inverse', 'ode', 'initial', 'at', 'export'] };

export function laplaceTransform(args: Args, ctx: TopicContext): MsReport {
  const modes = ['function', 'inverse', 'ode'].filter((k) => args.get(k) !== undefined);
  if (modes.length !== 1) throw new Error('Use exactly one of: laplace_transform(function="t*exp(-2*t)"), laplace_transform(inverse="1/(s^2+1)"), laplace_transform(ode="y\'\' + y = sin(t)", initial=[0, 0]).');
  const variable = unquote(args.get('variable') ?? 't');
  if (variable === 's') throw new Error('The time variable cannot be s.');
  const s = stepList();
  const warnings: string[] = [];
  const tables: DataTable[] = [];
  const charts: ChartSpec[] = [];
  const exportFlag = asBool(args.get('export'), 'export');
  const base = { schema_version: 1 as const, type: 'ms.laplace' as const, variable, export: exportFlag };
  const finish = () => warnings.forEach((w) => s.add('Warning.', 'تنبيه.', tex(w), tex(w)));
  const check = (terms: Term[], groups: Rational[]) => {
    const abscissa = Math.max(0, ...terms.filter((t) => t.delta === null).map((t) => t.a.re));
    const at = abscissa + 1.3;
    const direct = numericLaplace(terms, at, abscissa), formula = rationalAt(groups, at);
    const ok = Math.abs(direct - formula) <= 1e-5 * Math.max(1e-3, Math.abs(formula));
    if (!ok) warnings.push(`The numerical check differs: integral ${direct.toPrecision(8)}, formula ${formula.toPrecision(8)}.`);
    s.add(`Numerical check at s = ${niceNumber(at)}.`, `تحقق عددي عند s = ${niceNumber(at)}.`, `\\int_0^\\infty f(t)e^{-st}dt = ${niceTex(direct)}`, `F(s) = ${niceTex(formula)}`);
    return { at, direct, formula };
  };

  if (modes[0] === 'function') {
    const source = readSource(args.get('function')!, ctx);
    const terms = expand(parseOrFail(source, `f(${variable})`), variable);
    const pieces = transformTerms(terms);
    const groups = combine(pieces);
    const F = rationalText(groups);
    const fTex = ctx.toTex(source);
    s.add('The function (for t ≥ 0).', 'الدالة (لـ t ≥ 0).', `f(${variable}) = ${fTex}`, `F(s) = \\int_0^{\\infty} f(${variable})\\, e^{-s${variable}}\\, d${variable}`);
    s.add('Transform each exponential-polynomial term.', 'تحويل كل حد على حدة.', '\\mathcal{L}\\{t^n e^{at}\\} = \\frac{n!}{(s-a)^{n+1}},\\quad \\mathcal{L}\\{g(t-c)u(t-c)\\} = e^{-cs}G(s)', tex(`${terms.length} term(s)`),
      pieces.slice(0, 12).map((p, i) => ({ titleEn: `Term ${i + 1}`, titleAr: `الحد ${i + 1}`, latex: p.den.length ? `\\frac{${ctx.toTex(cShow(p.num[0]))}}{\\left(s - (${ctx.toTex(cShow(p.den[0].r))})\\right)^{${p.den[0].m}}}${p.d ? ` e^{-${niceTex(p.d)} s}` : ''}` : `${ctx.toTex(cShow(p.num[0]))}\\, e^{-${niceTex(p.d)} s}` })));
    const abscissa = Math.max(...terms.filter((t) => t.delta === null).map((t) => t.a.re), -Infinity);
    const region = Number.isFinite(abscissa) ? `Re(s) > ${niceNumber(abscissa)}` : 'all s';
    s.add('Combine into real fractions.', 'تجميع الكسور.', `\\mathcal{L}\\{${fTex}\\}`, `F(s) = ${ctx.toTex(F)},\\quad ${tex(region)}`);
    const verified = check(terms, groups);
    if (args.get('at') !== undefined) {
      const at = Number(ctx.evaluate(args.get('at')!));
      s.add(`Evaluate at s = ${at}.`, `التعويض عند s = ${at}.`, `F(${niceTex(at)})`, `= ${niceTex(rationalAt(groups, at))}`);
    }
    charts.push({ kind: 'xy', titleEn: 'f(t)', titleAr: 'الدالة f(t)', xLabel: variable, yLabel: 'f', series: [{ name: 'f', mode: 'line', points: sample((t) => evaluateTerms(terms, t), timeAxis(terms)) }] }, poleChart(groups));
    tables.push({ titleEn: 'Poles of F(s)', titleAr: 'أقطاب F(s)', columns: ['pole', 'order', 'delay'], rows: poleRows(groups) });
    finish();
    return { ...base, titleEn: 'Laplace transform', titleAr: 'تحويل لابلاس', headline: `F(s) = ${ctx.toTex(F)}`, summary: `L{${source}} = ${F}`, mode: 'transform', function: source, F, region_of_convergence: region, check: verified, warnings, steps: s.steps, tables, charts };
  }

  if (modes[0] === 'inverse') {
    const source = readSource(args.get('inverse')!, ctx);
    const groups = combine(rationalOf(parseOrFail(source, 'F(s)')));
    if (groups.some((q) => q.d < 0)) throw new Error('F(s) grows like exp(+c*s): it has no causal inverse transform.');
    const { terms, fractions, impulses } = inverseRational(groups);
    if (impulses.some((p) => p.order > 0)) throw new Error('F(s) grows like s or faster: the inverse contains derivatives of delta(t).');
    for (const p of impulses) terms.push(term(p.value, 0, c(0), 0, p.d));
    const f = timeText(terms, variable);
    s.add('The image function.', 'دالة الصورة.', `F(s) = ${ctx.toTex(source)}`, tex(`poles: ${groups.flatMap((q) => q.den.map((d) => `${cShow(d.r)}${d.m > 1 ? ` (order ${d.m})` : ''}`)).join(', ') || 'none'}`));
    s.add('Partial fraction expansion.', 'تفكيك إلى كسور جزئية.', 'F(s) = \\sum_{k,j} \\frac{A_{kj}}{(s-p_k)^j}', tex(`${fractions.length} fraction(s)`),
      fractions.slice(0, 16).map((q) => ({ titleEn: `pole ${cShow(q.pole)}, power ${q.power}`, titleAr: `القطب ${cShow(q.pole)}، الأس ${q.power}`, latex: `\\frac{${ctx.toTex(cShow(q.value))}}{\\left(s - (${ctx.toTex(cShow(q.pole))})\\right)^{${q.power}}}${q.d ? ` e^{-${niceTex(q.d)} s}` : ''}` })));
    s.add('Invert term by term.', 'التحويل العكسي حداً حداً.', '\\mathcal{L}^{-1}\\left\\{\\frac{A}{(s-p)^j}\\right\\} = A\\frac{t^{j-1}}{(j-1)!}e^{pt}', `f(${variable}) = ${ctx.toTex(f)}`);
    const verified = check(terms, groups);
    charts.push({ kind: 'xy', titleEn: 'f(t)', titleAr: 'الدالة f(t)', xLabel: variable, yLabel: 'f', series: [{ name: 'f', mode: 'line', points: sample((t) => evaluateTerms(terms, t), timeAxis(terms)) }] }, poleChart(groups));
    tables.push({ titleEn: 'Partial fractions', titleAr: 'الكسور الجزئية', columns: ['pole', 'power', 'coefficient', 'delay'], rows: fractions.map((q) => [cShow(q.pole), q.power, cShow(q.value), q.d]) });
    finish();
    return { ...base, titleEn: 'Inverse Laplace transform', titleAr: 'تحويل لابلاس العكسي', headline: `f(${variable}) = ${ctx.toTex(f)}`, summary: `f(${variable}) = ${f}`, mode: 'inverse', F: source, function: f, check: verified, warnings, steps: s.steps, tables, charts };
  }

  // ── linear ODE with constant coefficients ──
  const equation = readSource(args.get('ode')!, ctx);
  const sides = equation.split('=');
  if (sides.length !== 2) throw new Error('ode must be an equation such as "y\'\' + 3*y\' + 2*y = exp(-t)".');
  const rewrite = (side: string) => side.replace(new RegExp(`\\by('*)(\\(\\s*${variable}\\s*\\))?(?![A-Za-z0-9_])`, 'g'), (_, primes: string) => `D${primes.length}`);
  const node = parseOrFail(`(${rewrite(sides[0])}) - (${rewrite(sides[1])})`, 'ode');
  const used = node.filter((n: Any) => n.isSymbolNode && /^D\d$/.test(n.name)).map((n: Any) => Number(n.name.slice(1)));
  if (!used.length) throw new Error('The equation must contain y, y\', y\'\' …');
  const order = Math.max(...used);
  if (order < 1 || order > 8) throw new Error('The order of the equation must be between 1 and 8.');
  const forcingNode = node.transform((n: Any) => (n.isSymbolNode && /^D\d$/.test(n.name) ? parse('0') : n));
  const forcing = expand(forcingNode, variable).map((t) => ({ ...t, c: scale(t.c, -1) }));
  // coefficients of y^(k): replace one derivative by 1 and subtract the forcing part
  const coefficients = Array.from({ length: order + 1 }, (_, k) => {
    const only = node.transform((n: Any) => (n.isSymbolNode && /^D\d$/.test(n.name) ? parse(Number(n.name.slice(1)) === k ? '1' : '0') : n));
    const diff = compress([...expand(only, variable), ...forcing]);
    const value = constantOf(diff);
    if (!value) throw new Error('Only linear equations with constant coefficients are supported.');
    return value.re;
  });
  // linearity check on the whole left side
  const code = node.compile();
  const probe: Record<string, number> = { [variable]: 0.7 };
  coefficients.forEach((_, k) => (probe[`D${k}`] = 1.3 + 0.7 * k));
  const helpers = { u: (x: number) => (x >= 0 ? 1 : 0), heaviside: (x: number) => (x >= 0 ? 1 : 0), step: (x: number) => (x >= 0 ? 1 : 0), delta: () => 0, dirac: () => 0 };
  const expected = coefficients.reduce((sum, a, k) => sum + a * probe[`D${k}`], -evaluateTerms(forcing, 0.7));
  if (Math.abs(Number(code.evaluate({ ...helpers, ...probe })) - expected) > 1e-7 * Math.max(1, Math.abs(expected))) throw new Error('Only linear equations with constant coefficients are supported.');
  const initialRaw = args.get('initial');
  const initial = initialRaw ? listItems(initialRaw).map((v) => Number(ctx.evaluate(v))) : Array.from({ length: order }, () => 0);
  if (initial.length !== order || initial.some((v) => !Number.isFinite(v))) throw new Error(`initial needs ${order} numbers: [y(0), y'(0), …].`);

  const P = coefficients.map((a) => c(a));
  const roots = polyRoots(P);
  const lead = c(coefficients[order]);
  let ic: Poly = [c(0)];
  for (let k = 1; k <= order; k++) for (let j = 0; j < k; j++) {
    const shifted: Poly = Array.from({ length: k - j }, (_, i) => c(i === k - 1 - j ? coefficients[k] * initial[j] : 0));
    ic = padd(ic, shifted);
  }
  const G = transformTerms(forcing);
  const Y = combine([
    { num: ic.map((a) => div(a, lead)), den: roots, d: 0 },
    ...G.map((g) => ({ num: g.num.map((a) => div(a, lead)), den: mergeRoots(g.den, roots, (m, n) => m + n), d: g.d })),
  ]);
  const { terms, fractions, impulses } = inverseRational(Y);
  for (const p of impulses) terms.push(term(p.value, 0, c(0), 0, p.d));
  const solution = timeText(terms, variable);
  const pText = polyText(coefficients, 's');
  s.add('The differential equation.', 'المعادلة التفاضلية.', tex(equation), tex(`order ${order}, initial values ${initial.join(', ')}`));
  s.add('Transform both sides: derivatives become powers of s.', 'تحويل الطرفين: المشتقات تصبح قوى لـ s.', '\\mathcal{L}\\{y^{(n)}\\} = s^nY - s^{n-1}y(0) - \\cdots - y^{(n-1)}(0)',
    `\\left(${ctx.toTex(pText)}\\right) Y(s) = ${ctx.toTex(polyText(realPoly(ic), 's'))} + \\mathcal{L}\\{g\\}`, [{ titleEn: 'Transform of the forcing term g(t)', titleAr: 'تحويل دالة القوة', latex: `G(s) = ${ctx.toTex(rationalText(combine(G)))}` }]);
  const Ytext = rationalText(Y);
  s.add('Solve for Y(s).', 'إيجاد Y(s).', `Y(s)`, `Y(s) = ${ctx.toTex(Ytext)}`);
  s.add('Partial fractions and inverse transform.', 'كسور جزئية ثم تحويل عكسي.', 'y = \\mathcal{L}^{-1}\\{Y\\}', `y(${variable}) = ${ctx.toTex(solution)}`,
    fractions.slice(0, 16).map((q) => ({ titleEn: `pole ${cShow(q.pole)}, power ${q.power}`, titleAr: `القطب ${cShow(q.pole)}`, latex: `\\frac{${ctx.toTex(cShow(q.value))}}{(s - (${ctx.toTex(cShow(q.pole))}))^{${q.power}}}` })));
  const allPoles = roots.map((q) => q.r);
  s.add('Stability from the characteristic roots.', 'الاستقرار من جذور المعادلة المميزة.', `${ctx.toTex(pText)} = 0`, `s \\in \\{${roots.map((q) => `${ctx.toTex(cShow(q.r))}${q.m > 1 ? `\\;(\\times ${q.m})` : ''}`).join(',\\; ')}\\} \\Rightarrow ${tex(stability(allPoles))}`);

  // independent check: integrate the ODE numerically (RK4) from the initial values
  const end = timeAxis(terms);
  const numeric: Array<[number, number]> = [];
  const impulse = forcing.some((t) => t.delta !== null);
  let maxError: number | null = null;
  if (!impulse) {
    const cuts = [...new Set([0, end, ...forcing.map((t) => t.s).filter((x) => x > 0 && x < end)])].sort((a, b) => a - b);
    let state = initial.slice();
    maxError = 0;
    let largest = 1;
    for (let i = 0; i < cuts.length - 1; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]];
      const active = forcing.filter((t) => t.s <= a + 1e-12).map((t) => ({ ...t, s: 0 }));
      const rhs = (t: number, y: number[]) => y.map((_, k) => (k < order - 1 ? y[k + 1] : (evaluateTerms(active, t) - coefficients.slice(0, order).reduce((sum, a2, j) => sum + a2 * y[j], 0)) / coefficients[order]));
      const n = Math.max(20, Math.ceil(((b - a) / end) * 4000)), h = (b - a) / n;
      for (let k = 0; k < n; k++) {
        const t = a + k * h;
        const k1 = rhs(t, state), k2 = rhs(t + h / 2, state.map((v, j) => v + (h / 2) * k1[j])), k3 = rhs(t + h / 2, state.map((v, j) => v + (h / 2) * k2[j])), k4 = rhs(t + h, state.map((v, j) => v + h * k3[j]));
        state = state.map((v, j) => v + (h / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
        if ((k + 1) % 40 === 0 || k === n - 1) {
          numeric.push([t + h, state[0]]);
          largest = Math.max(largest, Math.abs(state[0]));
          maxError = Math.max(maxError, Math.abs(state[0] - evaluateTerms(terms, Math.min(t + h, b - 1e-12))));
        }
      }
    }
    if (maxError > 1e-4 * largest) warnings.push(`The numerical solution differs from the formula by up to ${maxError.toExponential(2)}.`);
    s.add('Check against a numerical (Runge-Kutta) solution.', 'مقارنة مع حل عددي (رونج-كوتا).', tex(`t from 0 to ${Number(end.toPrecision(3))}`), tex(`largest difference ${maxError.toExponential(2)}`));
  }
  charts.push({ kind: 'xy', titleEn: 'Solution y(t)', titleAr: 'الحل y(t)', xLabel: variable, yLabel: 'y', series: [{ name: 'Laplace', mode: 'line', points: sample((t) => evaluateTerms(terms, t), end) }, { name: 'Runge-Kutta', mode: 'points', points: numeric.filter((_, i) => i % 4 === 0) }] }, poleChart(Y));
  tables.push({ titleEn: 'Solution values', titleAr: 'قيم الحل', columns: [variable, 'y'], rows: Array.from({ length: 11 }, (_, i) => { const t = (end * i) / 10; return [Number(t.toPrecision(6)), Number(evaluateTerms(terms, t).toPrecision(10))]; }) });
  finish();
  return { ...base, titleEn: 'Differential equation by Laplace transform', titleAr: 'حل المعادلة التفاضلية بتحويل لابلاس', headline: `y(${variable}) = ${ctx.toTex(solution)}`, summary: `y(${variable}) = ${solution}`, mode: 'ode', ode: equation, initial, Y: Ytext, solution, characteristic_roots: roots.map((q) => ({ root: cShow(q.r), multiplicity: q.m })), stability: stability(allPoles), max_error: maxError, warnings, steps: s.steps, tables, charts };
}
