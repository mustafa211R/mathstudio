/**
 * Topic 2 — Symbolic regression: find a formula y = f(x1, x2, …) from data.
 * Three searches feed one Pareto front: (1) a power-law fit, (2) subsets of a library of
 * common terms, (3) multi-gene genetic programming with constant refinement.
 * Deterministic for a given seed.
 */
import type { Args } from './args';
import { asBool, listItems, unquote } from './args';
import { externalTable } from './table';
import { stepList, tex, type MsReport, type TopicContext } from './report';

type Node = { op: 'var'; i: number } | { op: 'const'; v: number } | { op: 'un'; f: Unary; a: Node } | { op: 'bin'; f: Binary; a: Node; b: Node };
type Unary = 'sin' | 'cos' | 'exp' | 'log' | 'sqrt' | 'square' | 'cube' | 'inv' | 'neg';
type Binary = '+' | '-' | '*' | '/';

const UNARY: Record<Unary, (x: number) => number> = {
  sin: Math.sin, cos: Math.cos, exp: Math.exp, log: Math.log, sqrt: Math.sqrt,
  square: (x) => x * x, cube: (x) => x * x * x, inv: (x) => 1 / x, neg: (x) => -x,
};

function run(n: Node, X: number[][], size: number): Float64Array {
  const out = new Float64Array(size);
  if (n.op === 'var') { for (let i = 0; i < size; i++) out[i] = X[n.i][i]; return out; }
  if (n.op === 'const') return out.fill(n.v);
  const a = run(n.a, X, size);
  if (n.op === 'un') { const f = UNARY[n.f]; for (let i = 0; i < size; i++) out[i] = f(a[i]); return out; }
  const b = run(n.b, X, size);
  for (let i = 0; i < size; i++) out[i] = n.f === '+' ? a[i] + b[i] : n.f === '-' ? a[i] - b[i] : n.f === '*' ? a[i] * b[i] : a[i] / b[i];
  return out;
}

const complexity = (n: Node): number => (n.op === 'var' || n.op === 'const' ? 1 : n.op === 'un' ? 1 + complexity(n.a) : 1 + complexity(n.a) + complexity(n.b));
const num = (v: number) => { const s = Number(v.toPrecision(7)); return Object.is(s, -0) ? '0' : String(s); };

function show(n: Node, names: string[]): string {
  if (n.op === 'var') return names[n.i];
  if (n.op === 'const') return n.v < 0 ? `(${num(n.v)})` : num(n.v);
  if (n.op === 'un') {
    const a = show(n.a, names);
    const atom = n.a.op === 'var' || (n.a.op === 'const' && n.a.v >= 0);
    if (n.f === 'square') return atom ? `${a}^2` : `(${a})^2`;
    if (n.f === 'cube') return atom ? `${a}^3` : `(${a})^3`;
    if (n.f === 'inv') return `(1 / ${atom ? a : `(${a})`})`;
    if (n.f === 'neg') return `(-${atom ? a : `(${a})`})`;
    return `${n.f}(${a})`;
  }
  const wrap = (c: Node, strict: boolean) => {
    const s = show(c, names);
    return c.op === 'bin' && (n.f === '/' || (n.f === '*' && (c.f === '+' || c.f === '-')) || (strict && (c.f === '+' || c.f === '-'))) ? `(${s})` : s;
  };
  return `${wrap(n.a, false)} ${n.f} ${wrap(n.b, n.f === '-')}`;
}

/** Least squares with intercept, by modified Gram–Schmidt on unit-length columns. Dependent columns get weight 0. */
function leastSquares(cols: Float64Array[], y: Float64Array, idx: number[]): { w: number[]; mse: number } | null {
  const m = idx.length;
  const all = [new Float64Array(m).fill(1), ...cols.map((c) => { const v = new Float64Array(m); for (let i = 0; i < m; i++) v[i] = c[idx[i]]; return v; })];
  const k = all.length;
  const Q: Float64Array[] = [], R: number[][] = Array.from({ length: k }, () => new Array(k).fill(0)), qty = new Array(k).fill(0), scale = new Array(k).fill(1);
  const r = Float64Array.from(idx, (i) => y[i]);
  for (let j = 0; j < k; j++) {
    const v = all[j];
    let s = 0;
    for (let i = 0; i < m; i++) { if (!Number.isFinite(v[i]) || Math.abs(v[i]) > 1e12) return null; s += v[i] * v[i]; }
    scale[j] = Math.sqrt(s) || 1;
    for (let i = 0; i < m; i++) v[i] /= scale[j];
    for (let p = 0; p < j; p++) {
      let d = 0;
      for (let i = 0; i < m; i++) d += Q[p][i] * v[i];
      R[p][j] = d;
      for (let i = 0; i < m; i++) v[i] -= d * Q[p][i];
    }
    let norm = 0;
    for (let i = 0; i < m; i++) norm += v[i] * v[i];
    norm = Math.sqrt(norm);
    if (norm < 1e-7) { Q.push(new Float64Array(m)); R[j][j] = 0; continue; }
    R[j][j] = norm;
    for (let i = 0; i < m; i++) v[i] /= norm;
    Q.push(v);
    let d = 0;
    for (let i = 0; i < m; i++) d += v[i] * r[i];
    qty[j] = d;
    for (let i = 0; i < m; i++) r[i] -= d * v[i];
  }
  const w = new Array(k).fill(0);
  for (let j = k - 1; j >= 0; j--) {
    if (!R[j][j]) continue;
    let s = qty[j];
    for (let q = j + 1; q < k; q++) s -= R[j][q] * w[q];
    w[j] = s / R[j][j];
  }
  let sse = 0;
  for (let i = 0; i < m; i++) sse += r[i] * r[i];
  return { w: w.map((v, j) => v / scale[j]), mse: sse / m };
}

interface Model { genes: Node[]; w: number[]; size: number; train: number; test: number }

export interface Dataset { X: number[][]; y: number[]; names: string[]; target: string }

export function searchFormula(data: Dataset, options: { maxTerms: number; generations: number; population: number; seed: number; functions: Unary[] }) {
  const n = data.y.length;
  const X = data.X;
  const y = Float64Array.from(data.y);
  const testIdx = [...Array(n).keys()].filter((i) => n >= 12 && i % 5 === 2);
  const trainIdx = [...Array(n).keys()].filter((i) => !testIdx.includes(i));
  const mean = data.y.reduce((a, b) => a + b, 0) / n;
  const variance = data.y.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  if (!(variance > 0)) throw new Error('The target values are all equal; there is nothing to fit.');

  const front = new Map<number, Model>();
  const fit = (genes: Node[]): Model | null => {
    const cols = genes.map((g) => run(g, X, n));
    const res = leastSquares(cols, y, trainIdx);
    if (!res) return null;
    let test = 0;
    for (const i of testIdx) {
      let p = res.w[0];
      for (let j = 0; j < cols.length; j++) p += res.w[j + 1] * cols[j][i];
      test += (p - y[i]) ** 2;
    }
    test = testIdx.length ? test / testIdx.length : res.mse;
    if (!Number.isFinite(test) || !Number.isFinite(res.mse)) return null;
    const size = genes.reduce((s, g) => s + complexity(g) + 1, 1);
    const model = { genes, w: res.w, size, train: res.mse, test };
    const held = front.get(size);
    if (!held || model.train + model.test < held.train + held.test) front.set(size, model);
    return model;
  };
  const exact = variance * 1e-16;

  // 1) power law  y = C * x1^p1 * x2^p2 …
  if (data.y.every((v) => v > 0) && X.every((c) => c.every((v) => v > 0))) {
    const res = leastSquares(X.map((c) => Float64Array.from(c, Math.log)), Float64Array.from(data.y, Math.log), trainIdx);
    if (res) {
      let term: Node | null = null;
      res.w.slice(1).forEach((p, i) => {
        const nice = Math.round(p * 6) / 6;
        const power = Math.abs(p - nice) < 1e-3 ? nice : p;
        if (Math.abs(power) < 1e-9) return;
        const v: Node = { op: 'var', i };
        const factor: Node = power === 1 ? v : power === 2 ? { op: 'un', f: 'square', a: v } : power === 3 ? { op: 'un', f: 'cube', a: v }
          : power === -1 ? { op: 'un', f: 'inv', a: v } : power === -2 ? { op: 'un', f: 'inv', a: { op: 'un', f: 'square', a: v } } : power === 0.5 ? { op: 'un', f: 'sqrt', a: v }
          : { op: 'un', f: 'exp', a: { op: 'bin', f: '*', a: { op: 'const', v: power }, b: { op: 'un', f: 'log', a: v } } };
        term = term ? { op: 'bin', f: '*', a: term, b: factor } : factor;
      });
      if (term) fit([term]);
    }
  }

  // 2) library of common terms: every single term and pair, then greedy growth
  const library: Node[] = [];
  const allow = (f: Unary) => options.functions.includes(f);
  const un = (f: Unary, a: Node): Node => ({ op: 'un', f, a });
  const unaries: Node[] = [];
  data.names.forEach((_, i) => {
    const v: Node = { op: 'var', i };
    library.push(v, un('square', v), un('cube', v), un('inv', v), un('inv', un('square', v)), un('square', un('square', v)));
    for (const f of ['sin', 'cos', 'exp', 'log', 'sqrt'] as Unary[]) if (allow(f)) unaries.push(un(f, v));
    if (allow('sin')) unaries.push(un('sin', un('square', v)));
    if (allow('cos')) unaries.push(un('cos', un('square', v)));
    if (allow('exp')) unaries.push(un('exp', un('neg', v)), un('exp', un('neg', un('square', v))));
    if (allow('log')) unaries.push(un('log', { op: 'bin', f: '+', a: v, b: { op: 'const', v: 1 } }), un('log', { op: 'bin', f: '+', a: un('square', v), b: { op: 'const', v: 1 } }));
  });
  // Radicals, rational forms and damping with a constant that the refinement step can tune.
  const k = (v: number): Node => ({ op: 'const', v });
  data.names.forEach((_, i) => {
    const v: Node = { op: 'var', i };
    for (const c of [1, -1]) {
      const base: Node = { op: 'bin', f: '+', a: k(1), b: { op: 'bin', f: '*', a: k(c), b: un('square', v) } };
      library.push(un('inv', base));
      if (allow('sqrt')) library.push(un('sqrt', base), un('inv', un('sqrt', base)));
    }
    if (allow('exp')) unaries.push(un('exp', { op: 'bin', f: '*', a: k(-0.5), b: v }));
    for (const f of ['sin', 'cos'] as Unary[]) if (allow(f)) unaries.push(un(f, { op: 'bin', f: '*', a: k(2), b: v }));
  });
  library.push(...unaries);
  data.names.forEach((_, i) => data.names.forEach((__, j) => {
    const a: Node = { op: 'var', i }, b: Node = { op: 'var', i: j };
    if (j >= i && i !== j) library.push({ op: 'bin', f: '*', a, b });
    if (i !== j) library.push({ op: 'bin', f: '/', a, b }, { op: 'bin', f: '*', a: un('square', a), b });
  }));
  if (data.names.length === 1) for (let p = 0; p < unaries.length; p++) {
    library.push({ op: 'bin', f: '*', a: { op: 'var', i: 0 }, b: unaries[p] });
    for (let q = p + 1; q < unaries.length; q++) library.push({ op: 'bin', f: '*', a: unaries[p], b: unaries[q] });
  }
  const singles = library.map((g) => fit([g])).filter((m): m is Model => m !== null).sort((a, b) => a.train - b.train);
  const top = singles.slice(0, 60).map((m) => m.genes[0]);
  let beam: Model[] = [];
  if (options.maxTerms >= 2) {
    for (let p = 0; p < top.length; p++) for (const g of library.slice(0, 120)) { const m = fit([top[p], g]); if (m) beam.push(m); }
    for (let terms = 3; terms <= Math.min(options.maxTerms, 6); terms++) {
      beam = beam.sort((a, b) => a.train - b.train).slice(0, 25);
      if ((beam[0]?.train ?? Infinity) <= exact) break;
      const next: Model[] = [];
      for (const m of beam) for (const g of library.slice(0, 150)) { if (m.genes.includes(g)) continue; const c = fit([...m.genes, g]); if (c) next.push(c); }
      beam = next;
    }
  }
  const solved = () => [...front.values()].some((m) => m.train <= exact && m.test <= exact);

  // Tune the constants inside a model's terms (coordinate search with shrinking steps).
  const constants = (t: Node): Array<{ op: 'const'; v: number }> => (t.op === 'const' ? [t] : t.op === 'un' ? constants(t.a) : t.op === 'bin' ? [...constants(t.a), ...constants(t.b)] : []);
  const swap = (t: Node, at: Node, by: Node): Node => (t === at ? by : t.op === 'un' ? { ...t, a: swap(t.a, at, by) } : t.op === 'bin' ? { ...t, a: swap(t.a, at, by), b: swap(t.b, at, by) } : t);
  const refine = (start: Model) => {
    let m = start;
    for (let step = 0.5; step > 1e-9 && m.train > exact; step /= 2) {
      for (let guard = 0; guard < 8; guard++) {
        let improved = false;
        for (let gi = 0; gi < m.genes.length; gi++) for (let ci = 0; ci < constants(m.genes[gi]).length; ci++) for (const d of [step, -step]) {
          const target = constants(m.genes[gi])[ci];
          if (Math.abs(target.v) === 1) continue; // structural constants of 1 + c·v²
          const trial = fit(m.genes.map((g, i) => (i === gi ? swap(g, target, { op: 'const', v: target.v + d }) : g)));
          if (trial && trial.train < m.train * (1 - 1e-6)) { m = trial; improved = true; break; }
        }
        if (!improved) break;
      }
    }
  };
  singles.filter((m) => constants(m.genes[0]).length).slice(0, 12).forEach(refine);

  // 3) genetic programming
  let state = options.seed >>> 0 || 1;
  const rand = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const unaryOps: Unary[] = [...options.functions, 'square', 'neg', 'inv'];
  const grow = (depth: number): Node => {
    if (depth <= 0 || rand() < 0.3) return rand() < 0.75 ? { op: 'var', i: Math.floor(rand() * data.names.length) } : { op: 'const', v: Math.round((rand() * 8 - 4) * 4) / 4 || 1 };
    return rand() < 0.35 ? { op: 'un', f: pick(unaryOps), a: grow(depth - 1) } : { op: 'bin', f: pick<Binary>(['+', '-', '*', '*', '/']), a: grow(depth - 1), b: grow(depth - 1) };
  };
  const nodes = (t: Node): Node[] => (t.op === 'un' ? [t, ...nodes(t.a)] : t.op === 'bin' ? [t, ...nodes(t.a), ...nodes(t.b)] : [t]);
  const replace = (t: Node, at: Node, by: Node): Node => (t === at ? by : t.op === 'un' ? { ...t, a: replace(t.a, at, by) } : t.op === 'bin' ? { ...t, a: replace(t.a, at, by), b: replace(t.b, at, by) } : t);
  const score = (m: Model) => Math.log(m.train / variance + 1e-18) + 0.012 * m.size;
  let population: Model[] = [];
  const add = (genes: Node[], into: Model[]) => { if (genes.every((g) => complexity(g) <= 20)) { const m = fit(genes); if (m) into.push(m); } };
  [...front.values()].forEach((m) => population.push(m));
  for (let guard = 0; population.length < options.population && guard < options.population * 5; guard++) add(Array.from({ length: 1 + Math.floor(rand() * Math.min(3, options.maxTerms)) }, () => grow(3)), population);
  let generation = 0;
  for (; generation < options.generations && !solved(); generation++) {
    population.sort((a, b) => score(a) - score(b));
    const next = population.slice(0, 12);
    const select = () => { let best = pick(population); for (let i = 0; i < 4; i++) { const c = pick(population); if (score(c) < score(best)) best = c; } return best; };
    for (let guard = 0; next.length < options.population && guard < options.population * 4; guard++) {
      const genes = [...select().genes];
      const g = Math.floor(rand() * genes.length);
      const r = rand();
      if (r < 0.4) { const donor = pick(select().genes); genes[g] = replace(genes[g], pick(nodes(genes[g])), pick(nodes(donor))); }
      else if (r < 0.6) genes[g] = replace(genes[g], pick(nodes(genes[g])), grow(2));
      else if (r < 0.72) { const cs = nodes(genes[g]).filter((x) => x.op === 'const') as Array<{ op: 'const'; v: number }>; const t = cs.length ? pick(cs) : null; genes[g] = t ? replace(genes[g], t as Node, { op: 'const', v: t.v * (1 + (rand() - 0.5) * 0.6) + (rand() - 0.5) * 0.2 }) : { op: 'bin', f: '*', a: { op: 'const', v: rand() * 2 }, b: genes[g] }; }
      else if (r < 0.86 && genes.length < options.maxTerms) genes.push(rand() < 0.5 ? grow(2) : pick(pick(population).genes));
      else if (genes.length > 1) genes.splice(g, 1);
      else genes[g] = { op: 'un', f: pick(unaryOps), a: genes[g] };
      add(genes, next);
    }
    population = next;
  }

  [...front.values()].sort((a, b) => score(a) - score(b)).slice(0, 25).forEach(refine);

  // Pareto front: keep a model only if it is clearly better than every simpler one.
  const pareto: Model[] = [];
  let bestSoFar = Infinity;
  for (const m of [...front.values()].sort((a, b) => a.size - b.size)) {
    const error = m.train + m.test;
    if (error < bestSoFar * 0.9) { pareto.push(m); bestSoFar = error; }
    if (m.train <= exact && m.test <= exact) break;
  }
  const exactModels = pareto.filter((m) => m.train <= exact && m.test <= exact);
  const bic = (m: Model) => n * Math.log((m.train * trainIdx.length + m.test * testIdx.length) / n / variance + 1e-18) + m.size * Math.log(n);
  // Rounded measurements: the simplest formula that is practically exact beats extra terms that fit the rounding.
  const close = pareto.find((m) => m.train <= variance * 2e-7 && m.test <= variance * 2e-7);
  const best = (close && (!exactModels[0] || close.size * 2 <= exactModels[0].size) ? close : exactModels[0] ?? close) ?? [...pareto].sort((a, b) => bic(a) - bic(b))[0];
  if (!best) throw new Error('No finite formula was found for this data.');

  const text = (m: Model): string => {
    const parts: string[] = [];
    const scale = Math.sqrt(variance);
    const snap = (v: number) => { for (const d of [1, 2, 4, 5, 10]) { const r = Math.round(v * d) / d; if (Math.abs(v - r) < 1e-7 * Math.max(1, Math.abs(v))) return r; } return v; };
    m.genes.forEach((gene, i) => {
      // Fold constant factors into the weight: 0.43 * (2.31 * u) reads as 1 * u.
      let g = gene, factor = m.w[i + 1];
      while (g.op === 'bin' && ((g.f === '*' && (g.a.op === 'const' || g.b.op === 'const')) || (g.f === '/' && g.b.op === 'const'))) {
        if (g.f === '/') { factor /= (g.b as { v: number }).v; g = g.a; }
        else if (g.a.op === 'const') { factor *= g.a.v; g = g.b; }
        else { factor *= (g.b as { v: number }).v; g = g.a; }
      }
      let w = snap(factor);
      if (Math.abs(Math.abs(w) - 1) < 2e-5) w = Math.sign(w);
      const column = run(g, X, n);
      if (Math.abs(w) * Math.max(...column.map(Math.abs)) < 1e-9 * scale) return;
      const body = show(g, data.names);
      const term = Math.abs(w) === 1 ? body : `${num(Math.abs(w))} * ${g.op === 'bin' && (g.f === '+' || g.f === '-' || g.f === '/') ? `(${body})` : body}`;
      parts.push(parts.length ? `${w < 0 ? '-' : '+'} ${term}` : `${w < 0 ? '-' : ''}${term}`);
    });
    const c = snap(m.w[0]);
    if (Math.abs(c) > 1e-9 * Math.max(scale, 1e-30) || !parts.length) parts.push(parts.length ? `${c < 0 ? '-' : '+'} ${num(Math.abs(c))}` : num(c));
    return parts.join(' ');
  };
  const predict = (m: Model) => {
    const cols = m.genes.map((g) => run(g, X, n));
    return data.y.map((_, i) => m.genes.reduce((s, __, j) => s + m.w[j + 1] * cols[j][i], m.w[0]));
  };
  return { best, pareto, text, predict, variance, mean, generation, librarySize: library.length, trainCount: trainIdx.length, testCount: testIdx.length, testIdx };
}

const plain = (v: unknown): unknown => (v && typeof (v as { toArray?: unknown }).toArray === 'function' ? (v as { toArray: () => unknown }).toArray() : v);
const numbers = (v: unknown, what: string): number[] => {
  const a = plain(v);
  if (!Array.isArray(a)) throw new Error(`${what} must be a list of numbers.`);
  return a.flat().map((x) => { const k = Number(x); if (x === '' || !Number.isFinite(k)) throw new Error(`${what} contains a value that is not a finite number: "${x}".`); return k; });
};

export const SR_PARAMS = { order: ['x', 'y'], named: ['file', 'fileURL', 'target', 'features', 'functions', 'max_terms', 'generations', 'population', 'seed', 'export'] };

export function symbolicRegression(args: Args, ctx: TopicContext): MsReport {
  const table = externalTable(args, ctx);
  let data: Dataset;
  if (table) {
    if (args.get('x') || args.get('y')) throw new Error('With file=/fileURL= choose columns using features=[...] and target="..." instead of x and y.');
    const target = unquote(args.get('target') ?? table.columns[table.columns.length - 1]);
    const features = args.get('features') ? listItems(args.get('features')!) : table.columns.filter((c) => c !== target);
    const column = (name: string) => {
      const i = table.columns.indexOf(name);
      if (i < 0) throw new Error(`Column "${name}" is not in the file. Columns: ${table.columns.join(', ')}.`);
      return numbers(table.rows.map((r) => r[i]), `column "${name}"`);
    };
    data = { X: features.map(column), y: column(target), names: features.map((f, i) => (/^[A-Za-z_]\w*$/.test(f) ? f : `x${i + 1}`)), target: /^[A-Za-z_]\w*$/.test(target) ? target : 'y' };
  } else {
    const xRaw = args.get('x'), yRaw = args.get('y');
    if (!xRaw || !yRaw) throw new Error('Syntax: symbolic_regression(x=X, y=Y)  or  symbolic_regression(x=[x1, x2], y=Y)  or  symbolic_regression(file="data.csv", target="y")');
    // x=[x1, x2] names several input lists; x=X is one list.
    const items = xRaw.startsWith('[') ? listItems(xRaw) : [];
    const several = items.length > 0 && items.every((i) => /^[A-Za-z_]\w*$/.test(i) && i in ctx.scope);
    const names = several ? items : [/^[A-Za-z_]\w*$/.test(xRaw) ? xRaw : 'x'];
    const X = several ? items.map((i) => numbers(ctx.scope[i], i)) : [numbers(ctx.evaluate(xRaw), 'x')];
    data = { X, y: numbers(ctx.evaluate(yRaw), 'y'), names, target: /^[A-Za-z_]\w*$/.test(yRaw) ? yRaw : 'y' };
  }
  if (!data.X.length || data.X.length > 6) throw new Error('Use between 1 and 6 input variables.');
  if (data.X.some((c) => c.length !== data.y.length)) throw new Error('All inputs and the target need the same number of values.');
  if (data.y.length < 6) throw new Error('Symbolic regression needs at least 6 data points.');
  const warnings: string[] = [];
  const total = data.y.length;
  if (total > 400) {
    const keep = Array.from({ length: 400 }, (_, i) => Math.floor((i * total) / 400));
    data = { ...data, X: data.X.map((c) => keep.map((i) => c[i])), y: keep.map((i) => data.y[i]) };
    warnings.push(`${total} rows: 400 evenly spaced rows were used.`);
  }
  const int = (name: string, fallback: number, lo: number, hi: number) => {
    const raw = args.get(name);
    if (raw === undefined) return fallback;
    const v = Number(ctx.evaluate(raw));
    if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(`${name} must be an integer from ${lo} to ${hi}.`);
    return v;
  };
  const known: Unary[] = ['sin', 'cos', 'exp', 'log', 'sqrt'];
  const functions = args.get('functions') ? listItems(args.get('functions')!).map((f) => (f === 'ln' ? 'log' : f) as Unary) : known;
  const bad = functions.find((f) => !known.includes(f));
  if (bad) throw new Error(`functions can contain: sin, cos, exp, ln, sqrt (got "${bad}").`);
  const options = { maxTerms: int('max_terms', 4, 1, 6), generations: int('generations', 25, 0, 300), population: int('population', 200, 20, 1000), seed: int('seed', 1, 0, 1e9), functions };
  const exportCsv = asBool(args.get('export'), 'export');

  const found = searchFormula(data, options);
  const { best, pareto, text, variance } = found;
  const expression = text(best);
  const predicted = found.predict(best);
  const mse = data.y.reduce((s, v, i) => s + (v - predicted[i]) ** 2, 0) / data.y.length;
  const r2 = 1 - mse / variance;
  const testR2 = found.testCount ? 1 - best.test / variance : null;
  const clean = (v: number) => Number(v.toPrecision(8));
  const headline = `${ctx.toTex(data.target)} = ${ctx.toTex(expression)}`;
  if (testR2 !== null && testR2 < 0.9 && r2 > 0.95) warnings.push('The fit is much worse on held-out points: the formula may be over-fitted.');
  if (r2 < 0.9) warnings.push('R² is low: the data may be noisy, or the relation may need other functions, more max_terms or more generations.');

  const s = stepList();
  s.add('Read the data and hold out every fifth point for testing.', 'قراءة البيانات وحجز نقطة من كل خمس للاختبار.', tex(`inputs: ${data.names.join(', ')} - target: ${data.target}`), tex(`${data.y.length} points: ${found.trainCount} training, ${found.testCount} test`));
  s.add('Search: power law, a library of common terms, then genetic programming.', 'البحث: قانون القوة، ثم مكتبة الحدود الشائعة، ثم البرمجة الجينية.', tex(`${found.librarySize} library terms - population ${options.population}`), tex(`${found.generation} generations (seed ${options.seed})`));
  s.add('Trade accuracy against complexity (Pareto front).', 'المفاضلة بين الدقة والبساطة (جبهة باريتو).', tex(`${pareto.length} non-dominated formulas`), tex('each one is clearly more accurate than every simpler one'),
    pareto.map((m) => ({ titleEn: `Complexity ${m.size}`, titleAr: `التعقيد ${m.size}`, detailEn: `R² = ${num(1 - m.train / variance)}`, detailAr: `R² = ${num(1 - m.train / variance)}`, latex: `${ctx.toTex(data.target)} = ${ctx.toTex(text(m))}` })));
  s.add('Selected formula.', 'الصيغة المختارة.', tex('least complex exact formula, otherwise best BIC'), headline);
  s.add('Check the fit.', 'فحص جودة المطابقة.', `R^2 = ${num(r2)}`, `\\mathrm{MSE} = ${num(mse).replace(/e(-?\+?\d+)/, '\\times 10^{$1}')}${testR2 === null ? '' : `,\\quad R^2_{test} = ${num(testR2)}`}`);
  warnings.forEach((w) => s.add('Warning.', 'تنبيه.', tex(w), tex(w)));

  const order = data.X[0].map((_, i) => i).sort((a, b) => data.X[0][a] - data.X[0][b]);
  const oneInput = data.names.length === 1;
  const lo = Math.min(...data.y), hi = Math.max(...data.y);
  const charts: MsReport['charts'] = [
    oneInput
      ? { kind: 'xy', titleEn: 'Data and fitted formula', titleAr: 'البيانات والصيغة المطابقة', xLabel: data.names[0], yLabel: data.target, series: [
          { name: 'data', mode: 'points', points: order.map((i) => [data.X[0][i], data.y[i]]) },
          { name: 'formula', mode: 'line', points: order.map((i) => [data.X[0][i], predicted[i]]) }] }
      : { kind: 'xy', titleEn: 'Predicted against actual', titleAr: 'المتوقع مقابل الفعلي', xLabel: 'actual', yLabel: 'predicted', series: [
          { name: 'points', mode: 'points', points: data.y.map((v, i) => [v, predicted[i]]) },
          { name: 'ideal', mode: 'line', points: [[lo, lo], [hi, hi]] }] },
    { kind: 'xy', titleEn: 'Residuals', titleAr: 'البواقي', xLabel: oneInput ? data.names[0] : 'row', yLabel: 'actual - predicted', series: [
      { name: 'residual', mode: 'points', points: data.y.map((v, i) => [oneInput ? data.X[0][i] : i + 1, v - predicted[i]]) }] },
  ];
  return {
    schema_version: 1, type: 'ms.symbolic-regression', titleEn: 'Symbolic regression', titleAr: 'الانحدار الرمزي',
    headline, summary: `${data.target} = ${expression} · R² = ${num(r2)}`,
    expression, target: data.target, variables: data.names, r2: clean(r2), mse: clean(mse), test_r2: testR2 === null ? '' : clean(testR2),
    complexity: best.size, warnings,
    steps: s.steps,
    tables: [
      { titleEn: 'Pareto front', titleAr: 'جبهة باريتو', columns: ['complexity', 'R2_train', 'R2_test', 'formula'], rows: pareto.map((m) => [m.size, clean(1 - m.train / variance), clean(1 - m.test / variance), text(m)]) },
      { titleEn: 'Predictions', titleAr: 'القيم المتوقعة', columns: [...data.names, data.target, 'predicted', 'residual'], rows: data.y.map((v, i) => [...data.X.map((c) => clean(c[i])), clean(v), clean(predicted[i]), clean(v - predicted[i])]) },
    ],
    charts,
    export: exportCsv,
  };
}
