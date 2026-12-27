/**
 * Topic 9 — Optimization: gradient descent, Newton, BFGS, Nelder-Mead, differential evolution,
 * constrained problems (augmented Lagrangian) and linear programs (two-phase simplex).
 */
import type { Args } from './args';
import { asBool, listItems, unquote } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { compileText, numberArg, numberList, partial, plainValue, random, round, short, solve, textOf, texts, type Fn } from './common';

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
const norm = (a: number[]) => Math.hypot(...a);
type Grad = (x: number[]) => number[];
interface Run { x: number[]; value: number; iterations: number; trace: Array<{ x: number[]; value: number }>; converged: boolean }

function lineSearch(f: Fn, x: number[], fx: number, g: number[], d: number[]) {
  let step = 1;
  const slope = dot(g, d);
  for (let k = 0; k < 60; k++, step /= 2) {
    const z = x.map((v, i) => v + step * d[i]);
    const fz = f(z);
    if (Number.isFinite(fz) && fz <= fx + 1e-4 * step * slope) return { z, fz };
  }
  return null;
}
function descend(f: Fn, grad: Grad, start: number[], kind: 'gradient' | 'newton' | 'bfgs', hessian: (x: number[]) => number[][], maxIterations: number): Run {
  let x = start.slice(), fx = f(x), g = grad(x), H = x.map((_, i) => x.map((__, j) => +(i === j)));
  const trace = [{ x: x.slice(), value: fx }];
  let k = 0;
  if (!Number.isFinite(fx)) return { x, value: Infinity, iterations: 0, trace, converged: false };
  for (; k < maxIterations && norm(g) > 1e-9 * Math.max(1, Math.abs(fx)); k++) {
    let d = g.map((v) => -v);
    if (kind === 'bfgs') d = H.map((r) => -dot(r, g));
    if (kind === 'newton') { const s = solve(hessian(x), g.map((v) => -v)); if (s && dot(s, g) < 0) d = s; }
    if (dot(d, g) >= 0) { d = g.map((v) => -v); H = H.map((r, i) => r.map((_, j) => +(i === j))); }
    const next = lineSearch(f, x, fx, g, d);
    if (!next) break;
    const gz = grad(next.z);
    if (kind === 'bfgs') {
      const s = next.z.map((v, i) => v - x[i]), y = gz.map((v, i) => v - g[i]), sy = dot(s, y);
      if (sy > 1e-14 * norm(s) * norm(y)) {
        const Hy = H.map((r) => dot(r, y)), yHy = dot(y, Hy);
        H = H.map((r, i) => r.map((v, j) => v + ((sy + yHy) * s[i] * s[j]) / (sy * sy) - (Hy[i] * s[j] + s[i] * Hy[j]) / sy));
      }
    }
    const small = norm(next.z.map((v, i) => v - x[i])) < 1e-14 * (1 + norm(x));
    x = next.z; fx = next.fz; g = gz;
    trace.push({ x: x.slice(), value: fx });
    if (small) break;
  }
  return { x, value: fx, iterations: k, trace, converged: norm(g) <= 1e-5 * Math.max(1, Math.abs(fx)) };
}

function nelderMead(f: Fn, start: number[], maxIterations: number): Run {
  const n = start.length;
  const value = (x: number[]) => { const v = f(x); return Number.isFinite(v) ? v : Infinity; };
  let simplex = [start, ...start.map((v, i) => start.map((w, j) => (i === j ? v + (v ? 0.1 * Math.abs(v) + 0.1 : 0.5) : w)))].map((x) => ({ x, v: value(x) }));
  const trace: Run['trace'] = [];
  let k = 0;
  for (; k < maxIterations; k++) {
    simplex.sort((a, b) => a.v - b.v);
    trace.push({ x: simplex[0].x.slice(), value: simplex[0].v });
    const spread = Math.max(...simplex.map((p) => norm(p.x.map((v, i) => v - simplex[0].x[i]))));
    if (spread < 1e-10 * (1 + norm(simplex[0].x))) break;
    const worst = simplex[n];
    const c = start.map((_, i) => simplex.slice(0, n).reduce((s, p) => s + p.x[i], 0) / n);
    const move = (a: number) => { const x = c.map((v, i) => v + a * (v - worst.x[i])); return { x, v: value(x) }; };
    const r = move(1);
    if (r.v < simplex[0].v) { const e = move(2); simplex[n] = e.v < r.v ? e : r; }
    else if (r.v < simplex[n - 1].v) simplex[n] = r;
    else {
      const q = move(r.v < worst.v ? 0.5 : -0.5);
      if (q.v < Math.min(r.v, worst.v)) simplex[n] = q;
      else simplex = simplex.map((p, i) => { if (!i) return p; const x = p.x.map((v, j) => simplex[0].x[j] + 0.5 * (v - simplex[0].x[j])); return { x, v: value(x) }; });
    }
  }
  simplex.sort((a, b) => a.v - b.v);
  return { x: simplex[0].x, value: simplex[0].v, iterations: k, trace, converged: k < maxIterations };
}

function evolve(f: Fn, bounds: number[][], seed: number, generations: number): Run {
  const n = bounds.length, size = Math.min(300, Math.max(40, 30 * n)), rand = random(seed);
  const point = () => bounds.map(([a, b]) => a + (b - a) * rand());
  const value = (x: number[]) => { const v = f(x); return Number.isFinite(v) ? v : Infinity; };
  const population = Array.from({ length: size }, () => { const x = point(); return { x, v: value(x) }; });
  const trace: Run['trace'] = [];
  let k = 0;
  for (; k < generations; k++) {
    const best = population.reduce((a, b) => (b.v < a.v ? b : a));
    trace.push({ x: best.x.slice(), value: best.v });
    for (let i = 0; i < size; i++) {
      const pick = () => population[Math.floor(rand() * size)].x;
      // alternate low crossover (good for separable functions) with high (good for rotated valleys)
      const a = pick(), b = pick(), c = pick(), F = 0.5 + 0.4 * rand(), keep = Math.floor(rand() * n), cross = rand() < 0.5 ? 0.15 : 0.9;
      const base = rand() < 0.8 ? a : best.x;
      const x = population[i].x.map((v, j) => (rand() < cross || j === keep ? Math.min(bounds[j][1], Math.max(bounds[j][0], base[j] + F * (b[j] - c[j]))) : v));
      const v = value(x);
      if (v <= population[i].v) population[i] = { x, v };
    }
    const values = population.map((p) => p.v);
    if (Math.max(...values) - Math.min(...values) < 1e-12 * (1 + Math.abs(Math.min(...values)))) break;
  }
  const best = population.reduce((a, b) => (b.v < a.v ? b : a));
  return { x: best.x, value: best.v, iterations: k, trace, converged: true };
}

/** max/min c·x subject to rows (a·x ≤ / = b), variables free unless bounded. Two-phase simplex, Bland's rule. */
export function simplexSolve(c: number[], rows: Array<{ a: number[]; b: number; equal: boolean }>, nonNegative: boolean[]) {
  const n = c.length;
  const columns: Array<{ j: number; sign: number }> = [];
  for (let j = 0; j < n; j++) { columns.push({ j, sign: 1 }); if (!nonNegative[j]) columns.push({ j, sign: -1 }); }
  const m = rows.length, slack = rows.filter((r) => !r.equal).length, real = columns.length + slack, total = real + m;
  let s = columns.length;
  const T = rows.map((r, i) => {
    const line = Array.from({ length: total + 1 }, () => 0);
    columns.forEach((col, k) => (line[k] = col.sign * r.a[col.j]));
    if (!r.equal) line[s++] = 1;
    line[total] = r.b;
    if (r.b < 0) for (let k = 0; k <= total; k++) line[k] = -line[k];
    line[real + i] = 1;
    return line;
  });
  const basis = rows.map((_, i) => real + i);
  let pivots = 0;
  const run = (cost: number[], limit: number): boolean => {
    for (; pivots < 2000; pivots++) {
      const reduced = (k: number) => cost[k] - T.reduce((sum, r, i) => sum + cost[basis[i]] * r[k], 0);
      let enter = -1;
      for (let k = 0; k < limit; k++) if (reduced(k) < -1e-9) { enter = k; break; }
      if (enter < 0) return true;
      let leave = -1, ratio = Infinity;
      T.forEach((r, i) => { if (r[enter] > 1e-10) { const q = r[total] / r[enter]; if (q < ratio - 1e-12 || (q < ratio + 1e-12 && leave >= 0 && basis[i] < basis[leave])) { ratio = q; leave = i; } } });
      if (leave < 0) return false;
      pivot(leave, enter);
    }
    throw new Error('The simplex method did not finish.');
  };
  const pivot = (row: number, col: number) => {
    const p = T[row][col];
    T[row] = T[row].map((v) => v / p);
    T.forEach((r, i) => { if (i !== row && r[col]) { const f = r[col]; T[i] = r.map((v, k) => v - f * T[row][k]); } });
    basis[row] = col;
  };
  run(Array.from({ length: total }, (_, k) => (k >= real ? 1 : 0)), total);
  if (T.reduce((sum, r, i) => sum + (basis[i] >= real ? r[total] : 0), 0) > 1e-7) throw new Error('The linear program is infeasible: the constraints contradict each other.');
  basis.forEach((b, i) => { if (b >= real) { const k = T[i].slice(0, real).findIndex((v) => Math.abs(v) > 1e-9); if (k >= 0) pivot(i, k); } });
  const cost = Array.from({ length: total }, (_, k) => (k < columns.length ? columns[k].sign * c[columns[k].j] : 0));
  if (!run(cost, real)) throw new Error('The linear program is unbounded: the objective can grow without limit.');
  const x = Array.from({ length: n }, () => 0);
  basis.forEach((b, i) => { if (b < columns.length) x[columns[b].j] += columns[b].sign * T[i][total]; });
  return { x, pivots };
}

interface Constraint { text: string; equal: boolean; g: Fn; expression: string } // g(x) ≤ 0 or = 0

export const OPT_PARAMS = { order: ['function'], named: ['variables', 'start', 'method', 'bounds', 'constraints', 'maximize', 'seed', 'iterations', 'export'] };

export function optimization(args: Args, ctx: TopicContext): MsReport {
  const raw = args.get('function');
  if (!raw) throw new Error('Syntax: optimization(function="(1-x)^2 + 100*(y-x^2)^2", variables=[x, y], start=[-1.2, 1])');
  const source = textOf(raw, ctx);
  const names = args.get('variables') ? listItems(args.get('variables')!).map((v) => unquote(v)) : ['x'];
  if (!names.length || names.length > 20) throw new Error('Give 1 to 20 variables, such as variables=[x, y].');
  const n = names.length;
  const maximize = asBool(args.get('maximize'), 'maximize');
  const sign = maximize ? -1 : 1;
  const objective = compileText(source, names, ctx.scope, 'function');
  const f: Fn = (x) => sign * objective(x);
  const seed = numberArg(args, ctx, 'seed', 7);
  const iterations = numberArg(args, ctx, 'iterations', 500, 1, 20000);
  let bounds: number[][] | null = null;
  if (args.get('bounds')) {
    const v = plainValue(ctx.evaluate(args.get('bounds')!)) as unknown[];
    bounds = v.map((r) => (plainValue(r) as unknown[]).map(Number));
    if (bounds.length === 2 && n === 1 && !Array.isArray(plainValue(v[0]))) bounds = [v.map(Number)];
    if (bounds.length !== n || bounds.some((b) => b.length !== 2 || !(b[0] < b[1]))) throw new Error(`bounds must be [[min, max], …] for ${n} variable(s).`);
  }
  const start = args.get('start') ? numberList(args.get('start')!, ctx, 'start') : bounds ? bounds.map(([a, b]) => (a + b) / 2) : names.map(() => 0.5);
  if (start.length !== n) throw new Error(`start needs ${n} values.`);
  const method = unquote(args.get('method') ?? 'auto').toLowerCase();
  const methods = ['auto', 'gradient', 'newton', 'bfgs', 'nelder_mead', 'global'];
  if (!methods.includes(method)) throw new Error(`method must be one of: ${methods.join(', ')}.`);

  const constraints: Constraint[] = (args.get('constraints') ? texts(args.get('constraints')!, ctx) : []).map((text) => {
    const m = text.match(/^(.*?)(<=|>=|==|=)(.*)$/);
    if (!m) throw new Error(`A constraint needs <=, >= or = : ${text}`);
    const [, left, op, right] = m;
    const expression = op === '>=' ? `(${right}) - (${left})` : `(${left}) - (${right})`;
    return { text, equal: op === '=' || op === '==', expression, g: compileText(expression, names, ctx.scope, 'constraint') };
  });

  const derivatives = names.map((_, k) => partial(source, names, k, ctx.scope));
  const grad: Grad = (x) => derivatives.map((d) => sign * d.f(x));
  const hessian = (x: number[]) => {
    const h = 1e-5;
    const columns = x.map((v, j) => { const step = h * Math.max(1, Math.abs(v)); const p = x.slice(), m = x.slice(); p[j] += step; m[j] -= step; const a = grad(p), b = grad(m); return a.map((q, i) => (q - b[i]) / (2 * step)); });
    return x.map((_, i) => x.map((__, j) => (columns[j][i] + columns[i][j]) / 2));
  };

  const s = stepList();
  const warnings: string[] = [];
  const tables: DataTable[] = [];
  const charts: ChartSpec[] = [];
  const variablesTex = names.join(', ');
  s.add('The problem.', 'المسألة.', `\\${maximize ? 'max' : 'min'}_{${variablesTex}}\\; ${ctx.toTex(source)}`, constraints.length ? tex(`subject to ${constraints.map((c) => c.text).join(' ; ')}`) : tex(bounds ? 'inside the given bounds' : 'unconstrained'));

  // is it a linear program?
  const probe = random(11);
  const points = Array.from({ length: 6 }, () => names.map(() => 6 * probe() - 3));
  const linear = (g: Fn) => {
    const zero = g(names.map(() => 0));
    const c = names.map((_, j) => g(names.map((__, i) => +(i === j))) - zero);
    return Number.isFinite(zero) && points.every((p) => Math.abs(g(p) - zero - dot(c, p)) < 1e-9 * (1 + Math.abs(g(p)))) ? { c, zero } : null;
  };
  const lf = linear(f), lc = constraints.map((c) => linear(c.g));
  let best: Run;
  let used = method;
  const minima: Run[] = [];
  let multipliers: number[] | null = null;

  if (lf && (constraints.length || bounds) && lc.every(Boolean) && method === 'auto') {
    used = 'simplex';
    const rows = constraints.map((c, i) => ({ a: lc[i]!.c, b: -lc[i]!.zero, equal: c.equal }));
    bounds?.forEach(([a, b], j) => { rows.push({ a: names.map((_, i) => +(i === j)), b, equal: false }, { a: names.map((_, i) => -+(i === j)), b: -a, equal: false }); });
    const r = simplexSolve(lf.c, rows, names.map(() => false));
    best = { x: r.x, value: f(r.x), iterations: r.pivots, trace: [], converged: true };
    s.add('Objective and constraints are linear: two-phase simplex method (exact vertex).', 'دالة الهدف والقيود خطية: طريقة السمبلكس (رأس دقيق).', tex('linear program'), `${names.map((v, i) => `${v} = ${short(r.x[i])}`).join(',\\; ')}`);
  } else if (constraints.length) {
    used = 'augmented Lagrangian';
    const all = [...constraints, ...(bounds ?? []).flatMap(([a, b], j) => [{ text: '', equal: false, expression: '', g: ((x: number[]) => a - x[j]) as Fn }, { text: '', equal: false, expression: '', g: ((x: number[]) => x[j] - b) as Fn }])];
    const starts = [start, ...Array.from({ length: 8 }, (_, k) => (bounds ?? names.map(() => [-5, 5])).map(([a, b]) => { const r = random(seed + k * 31 + a); r(); return a + (b - a) * r(); }))];
    const rand = random(seed);
    starts.forEach((p, k) => { if (k) starts[k] = (bounds ?? names.map((_, i) => [start[i] - 4, start[i] + 4])).map(([a, b]) => a + (b - a) * rand()); void p; });
    let chosen: { run: Run; violation: number; lambda: number[] } | null = null;
    // Simple bounds (given, or written as constraints such as x >= 0) also clip the point the objective sees,
    // so that an objective like x*y*z cannot run away through the infeasible region faster than the penalty grows.
    const low = names.map((_, j) => bounds?.[j][0] ?? -Infinity), high = names.map((_, j) => bounds?.[j][1] ?? Infinity);
    constraints.forEach((c, i) => {
      const l = lc[i];
      const used = l ? l.c.map((v, j) => [v, j]).filter(([v]) => Math.abs(v) > 1e-12) : [];
      if (c.equal || used.length !== 1) return;
      const [a, j] = used[0], limit = -l!.zero / a;
      if (a > 0) high[j] = Math.min(high[j], limit); else low[j] = Math.max(low[j], limit);
    });
    // implied bounds: x + 2y + 2z <= 72 with x, y, z >= 0 also means x <= 72, y <= 36, z <= 36
    lc.forEach((l) => {
      if (!l) return;
      l.c.forEach((a, j) => {
        if (!(a > 1e-12) || !l.c.every((v, k) => k === j || (v >= 0 && (v === 0 || Number.isFinite(low[k]))))) return;
        high[j] = Math.min(high[j], (-l.zero - l.c.reduce((sum, v, k) => sum + (k === j || v === 0 ? 0 : v * low[k]), 0)) / a);
      });
    });
    const clip = (z: number[]) => z.map((v, j) => Math.min(high[j], Math.max(low[j], v)));
    for (const from of starts) {
      let x = from.slice(), mu = 10, previous = Infinity;
      const lambda = all.map(() => 0);
      let inner: Run | null = null;
      const trace: Run['trace'] = [];
      for (let outer = 0; outer < 30; outer++) {
        const merit: Fn = (z) => f(clip(z)) + all.reduce((sum, c, i) => {
          const g = c.g(z);
          return sum + (c.equal ? lambda[i] * g + (mu / 2) * g * g : (Math.max(0, lambda[i] + mu * g) ** 2 - lambda[i] ** 2) / (2 * mu));
        }, 0);
        const g: Grad = (z) => z.map((v, i) => { const h = 1e-7 * Math.max(1, Math.abs(v)); const p = z.slice(), m = z.slice(); p[i] += h; m[i] -= h; return (merit(p) - merit(m)) / (2 * h); });
        inner = descend(merit, g, x, 'bfgs', () => [], 200);
        x = inner.x;
        trace.push({ x: x.slice(), value: f(x) });
        const violation = Math.max(0, ...all.map((c) => (c.equal ? Math.abs(c.g(x)) : c.g(x))));
        // feasibility alone is not enough: a positive multiplier on a slack constraint means we have not converged
        const residual = Math.max(0, ...all.map((c, i) => Math.abs(c.equal ? c.g(x) : Math.max(c.g(x), -lambda[i] / mu))));
        all.forEach((c, i) => (lambda[i] = c.equal ? lambda[i] + mu * c.g(x) : Math.max(0, lambda[i] + mu * c.g(x))));
        if (residual < 1e-9 && outer > 2) break;
        if (residual > 0.25 * previous) mu = Math.min(mu * 10, 1e8);
        previous = residual;
      }
      const violation = Math.max(0, ...all.map((c) => (c.equal ? Math.abs(c.g(x)) : c.g(x))));
      if (Number.isFinite(f(x)) && violation < 1e-5 && (!chosen || f(x) < chosen.run.value - 1e-9)) chosen = { run: { x, value: f(x), iterations: trace.length, trace, converged: true }, violation, lambda: lambda.slice(0, constraints.length) };
    }
    if (!chosen) throw new Error('No feasible point was found: check the constraints, or give start= / bounds=.');
    best = chosen.run;
    multipliers = chosen.lambda;
    s.add('Augmented Lagrangian from several starting points (BFGS inside).', 'لاغرانج المعزز من عدة نقاط بداية.', `\\mathcal{L}_\\mu = f + \\sum \\lambda_i g_i + \\tfrac{\\mu}{2}\\sum g_i^2`, `${names.map((v, i) => `${v} = ${short(best.x[i])}`).join(',\\; ')}`,
      constraints.map((c, i) => ({ titleEn: `${c.text}: ${c.equal || Math.abs(c.g(best.x)) < 1e-5 ? 'active' : 'inactive'}`, titleAr: c.text, latex: `\\lambda_{${i + 1}} = ${short(multipliers![i])},\\quad g = ${short(c.g(best.x))}` })));
  } else {
    s.add('Gradient.', 'التدرج.', `\\nabla f`, `\\left(${derivatives.map((d) => (d.text.startsWith('d/d') || d.text.length > 120 ? tex('numerical') : ctx.toTex(d.text))).join(',\\; ')}\\right)`);
    if (method === 'gradient' || method === 'newton' || method === 'bfgs') best = descend(f, grad, start, method, hessian, iterations);
    else if (method === 'nelder_mead') best = nelderMead(f, start, iterations * 4);
    else if (method === 'global') {
      const box = bounds ?? start.map((v) => [v - 10, v + 10]);
      const de = evolve(f, box, seed, Math.max(300, iterations));
      const polished = descend(f, grad, de.x, 'bfgs', hessian, 300);
      best = polished.value <= de.value ? { ...polished, trace: [...de.trace, ...polished.trace] } : de;
    } else {
      // auto: BFGS from the start and from random points; keep every distinct local minimum
      const box = bounds ?? start.map((v) => [v - 5, v + 5]);
      const rand = random(seed);
      const starts = [start, ...Array.from({ length: 24 }, () => box.map(([a, b]) => a + (b - a) * rand()))];
      for (const from of starts) {
        const r = descend(f, grad, from, 'bfgs', hessian, iterations);
        if (!r.converged || (bounds && r.x.some((v, i) => v < bounds![i][0] - 1e-9 || v > bounds![i][1] + 1e-9))) continue;
        if (!minima.some((q) => norm(q.x.map((v, i) => v - r.x[i])) < 1e-4 * (1 + norm(r.x)))) minima.push(r);
      }
      const de = bounds ? evolve(f, bounds, seed, 200) : null;
      if (de) { const r = descend(f, grad, de.x, 'bfgs', hessian, 200); const ok = r.value <= de.value && r.x.every((v, i) => v >= bounds![i][0] - 1e-9 && v <= bounds![i][1] + 1e-9); const q = ok ? r : de; if (!minima.some((m) => norm(m.x.map((v, i) => v - q.x[i])) < 1e-4 * (1 + norm(q.x)))) minima.push(q); }
      if (!minima.length) minima.push(nelderMead(f, start, iterations * 4));
      minima.sort((a, b) => a.value - b.value);
      best = minima[0];
      used = 'BFGS with multiple starts';
      if (!minima[0].converged) warnings.push('No stationary point was reached; the objective may be unbounded.');
    }
    if (method !== 'auto' && bounds && best.x.some((v, i) => v < bounds![i][0] - 1e-9 || v > bounds![i][1] + 1e-9)) warnings.push('The result lies outside the bounds; use method="auto" or "global".');
    s.add(`Iterate with ${used}.`, `التكرار بطريقة ${used}.`, `x_0 = (${start.map(short).join(', ')})`, `x^* = (${best.x.map(short).join(', ')})`,
      best.trace.slice(0, 5).map((p, i) => ({ titleEn: `Iteration ${i}`, titleAr: `التكرار ${i}`, latex: `(${p.x.map(short).join(', ')}),\\; f = ${short(sign * p.value)}` })));
    // classify with the Hessian: Cholesky succeeds exactly when it is positive definite
    const H = hessian(best.x);
    const definite = (M: number[][]) => { const L = M.map((r) => r.map(() => 0)); for (let j = 0; j < n; j++) { const d = M[j][j] - L[j].slice(0, j).reduce((a, v) => a + v * v, 0); if (!(d > 1e-6)) return false; L[j][j] = Math.sqrt(d); for (let i = j + 1; i < n; i++) L[i][j] = (M[i][j] - L[i].slice(0, j).reduce((a, v, k) => a + v * L[j][k], 0)) / L[j][j]; } return true; };
    s.add('Second-order check.', 'فحص المشتقة الثانية.', `\\lVert\\nabla f(x^*)\\rVert = ${short(norm(grad(best.x)))}`, tex(definite(H) ? `Hessian ${maximize ? 'negative' : 'positive'} definite: a strict local ${maximize ? 'maximum' : 'minimum'}` : 'the Hessian test is inconclusive (flat or degenerate point)'));
    if (!best.converged) warnings.push('The method stopped before the gradient became small; try another method or start.');
  }

  const value = objective(best.x);
  s.add('Result.', 'النتيجة.', `f(${variablesTex})`, `${names.map((v, i) => `${v}^* = ${short(best.x[i])}`).join(',\\; ')},\\quad f^* = ${short(value)}`);
  warnings.forEach((w) => s.add('Warning.', 'تنبيه.', tex(w), tex(w)));
  tables.push({ titleEn: 'Solution', titleAr: 'الحل', columns: ['variable', 'value'], rows: [...names.map((v, i) => [v, round(best.x[i])] as [string, number]), ['f', round(value)]] });
  if (minima.length > 1) tables.push({ titleEn: 'Local optima found', titleAr: 'النقاط المثلى المحلية', columns: [...names, 'f'], rows: minima.slice(0, 20).map((r) => [...r.x.map((v) => round(v, 8)), round(sign * r.value, 8)]) });
  if (best.trace.length > 1) {
    const floor = Math.min(...best.trace.map((p) => p.value));
    charts.push({ kind: 'xy', titleEn: 'Convergence: log10(f − best)', titleAr: 'التقارب', xLabel: 'iteration', yLabel: 'log10 gap', series: [{ name: 'gap', mode: 'line', points: best.trace.map((p, i) => [i, Math.log10(Math.max(Math.abs(p.value - floor), 1e-16))]) }] });
  }
  if (n === 2) charts.push(contourChart(f, constraints, best, bounds, minima));

  return {
    schema_version: 1, type: 'ms.optimization', titleEn: 'Optimization', titleAr: 'خوارزميات الأمثلية',
    headline: `f^* = ${short(value)}\\;\\text{at}\\; (${best.x.map(short).join(', ')})`,
    summary: `${maximize ? 'max' : 'min'} = ${round(value, 8)} at (${best.x.map((v) => round(v, 8)).join(', ')}) · ${used}`,
    function: source, variables: names, maximize, method: used, x: best.x.map((v) => round(v, 12)), value: round(value, 12), iterations: best.iterations,
    local_optima: minima.map((r) => ({ x: r.x.map((v) => round(v, 8)), value: round(sign * r.value, 8) })), multipliers, warnings, steps: s.steps, tables, charts, export: asBool(args.get('export'), 'export'),
  };
}

/** Contour lines (marching squares), constraint curves, the path and the optimum. */
function contourChart(f: Fn, constraints: Constraint[], best: Run, bounds: number[][] | null, minima: Run[]): ChartSpec {
  const interesting = [best.x, ...best.trace.map((p) => p.x), ...minima.map((m) => m.x)];
  const range = (k: number): [number, number] => {
    if (bounds) return [bounds[k][0], bounds[k][1]];
    const v = interesting.map((p) => p[k]).filter(Number.isFinite);
    const lo = Math.min(...v), hi = Math.max(...v), pad = Math.max(1, (hi - lo) * 0.25);
    return [lo - pad, hi + pad];
  };
  const [x0, x1] = range(0), [y0, y1] = range(1), N = 90;
  const grid = (g: Fn) => Array.from({ length: N + 1 }, (_, i) => Array.from({ length: N + 1 }, (_, j) => g([x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N])));
  const lines = (values: number[][], level: number) => {
    const out: Array<[number, number] | null> = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const corners: Array<[number, number, number]> = [[i, j, values[i][j]], [i + 1, j, values[i + 1][j]], [i + 1, j + 1, values[i + 1][j + 1]], [i, j + 1, values[i][j + 1]]];
      const cross: Array<[number, number]> = [];
      for (let k = 0; k < 4; k++) {
        const [a, b, va] = corners[k], [c, d, vb] = corners[(k + 1) % 4];
        if ((va < level) === (vb < level) || !Number.isFinite(va) || !Number.isFinite(vb)) continue;
        const q = (level - va) / (vb - va);
        cross.push([x0 + ((x1 - x0) * (a + q * (c - a))) / N, y0 + ((y1 - y0) * (b + q * (d - b))) / N]);
      }
      for (let k = 0; k + 1 < cross.length; k += 2) out.push(cross[k], cross[k + 1], null);
    }
    return out;
  };
  const values = grid(f);
  const sorted = values.flat().filter(Number.isFinite).sort((a, b) => a - b);
  const levels = [0.01, 0.04, 0.1, 0.2, 0.33, 0.48, 0.65, 0.82].map((q) => sorted[Math.floor(q * (sorted.length - 1))]);
  return {
    kind: 'xy', titleEn: 'Contour lines, path and optimum', titleAr: 'خطوط الكنتور والمسار والنقطة المثلى', xLabel: 'x1', yLabel: 'x2',
    series: [
      { name: 'contours', mode: 'line', points: levels.flatMap((l) => lines(values, l)) },
      { name: 'optimum', mode: 'points', points: [[best.x[0], best.x[1]], ...minima.slice(1).map((m) => [m.x[0], m.x[1]] as [number, number])] },
      { name: constraints.length ? 'constraints' : 'path', mode: 'line', points: constraints.length ? constraints.flatMap((c) => lines(grid(c.g), 0)) : best.trace.map((p) => [p.x[0], p.x[1]]) },
    ],
  };
}
