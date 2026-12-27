/**
 * Topic 8 — Numerical ODE solvers: adaptive Dormand-Prince RK45, a stiff (L-stable Rosenbrock) solver,
 * and the fixed-step classics, on single equations, higher-order equations and systems.
 */
import type { Args } from './args';
import { asBool, unquote } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { compileText, numberArg, numberList, round, short, solve, textOf, texts, type Fn } from './common';

type F = (t: number, y: number[]) => number[];
interface Path { t: number[]; y: number[][]; evaluations: number; rejected: number }

/** "x'' = -x - 0.1*x'" and friends → first-order system y' = F(t, y). */
export function buildSystem(equations: string[], variable: string, scope: Record<string, unknown>) {
  const parsed = equations.map((eq) => {
    const m = eq.match(/^\s*([A-Za-z_]\w*)\s*('+)\s*(?:\(\s*[A-Za-z_]\w*\s*\))?\s*=(?!=)([\s\S]+)$/);
    if (!m) throw new Error(`Write each equation with the highest derivative alone on the left, such as "y' = -y" or "x'' = -x". Got: ${eq}`);
    return { name: m[1], order: m[2].length, rhs: m[3].trim() };
  });
  if (new Set(parsed.map((p) => p.name)).size !== parsed.length) throw new Error('Give one equation for each unknown.');
  const states: Array<{ label: string; name: string; k: number }> = [];
  for (const p of parsed) for (let k = 0; k < p.order; k++) states.push({ label: p.name + "'".repeat(k), name: p.name, k });
  if (states.length > 20) throw new Error('At most 20 first-order states.');
  if (states.some((s) => s.name === variable)) throw new Error(`"${variable}" is the independent variable; choose another name for the unknown.`);
  const names = [variable, ...states.map((s) => `${s.name}__${s.k}`)];
  const rewrite = (text: string) => parsed.reduce((out, p) => out.replace(new RegExp(`(?<![A-Za-z0-9_])${p.name}('*)(\\(\\s*${variable}\\s*\\))?(?![A-Za-z0-9_(])`, 'g'), (_, primes: string) => {
    if (primes.length >= p.order) throw new Error(`${p.name}${primes} cannot appear on the right: the equation is of order ${p.order}.`);
    return `${p.name}__${primes.length}`;
  }), text);
  const rhs = parsed.map((p) => compileText(rewrite(p.rhs), names, scope, `${p.name}${"'".repeat(p.order)}`));
  const F: F = (t, y) => {
    const v = [t, ...y];
    const out: number[] = [];
    let at = 0;
    parsed.forEach((p, i) => { for (let k = 0; k < p.order - 1; k++) out.push(y[at + k + 1]); out.push(rhs[i](v)); at += p.order; });
    return out;
  };
  return { F, states, parsed };
}

const axpy = (y: number[], h: number, terms: Array<[number, number[]]>) => y.map((v, i) => v + h * terms.reduce((s, [c, k]) => s + c * k[i], 0));
const bad = (y: number[]) => y.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e30);
const BLOW = (t: number) => new Error(`The solution blows up (or is undefined) near t = ${Number(t.toPrecision(5))}.`);
const scaled = (e: number[], y: number[], z: number[], rtol: number, atol: number) => Math.sqrt(e.reduce((s, v, i) => s + (v / (atol + rtol * Math.max(Math.abs(y[i]), Math.abs(z[i])))) ** 2, 0) / e.length);

const A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
const C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];

/** Adaptive integration (Dormand-Prince 5(4) or Rosenbrock 2(3)) reporting the solution at `times`. */
export function adaptive(F: F, y0: number[], times: number[], stiff: boolean, rtol: number, atol: number, maxSteps = 400000): Path {
  const n = y0.length, t0 = times[0], tEnd = times[times.length - 1];
  let t = t0, y = y0.slice(), f = F(t, y), h = (tEnd - t0) / 1000, evaluations = 1, rejected = 0, next = 1, steps = 0;
  if (bad(f)) throw BLOW(t);
  const out: number[][] = [y0.slice()];
  const d = 1 / (2 + Math.SQRT2), e32 = 6 + Math.SQRT2;
  while (next < times.length) {
    if (++steps > maxSteps) throw new Error(stiff ? 'Too many steps: shorten the time interval or raise tolerance=.' : 'Too many steps: the problem looks stiff. Use method="stiff" or a shorter interval.');
    // land exactly on every output time (no interpolation error)
    const proposed = h;
    const clamped = times[next] - t <= h * 1.0001;
    if (clamped) h = times[next] - t;
    let z: number[], fz: number[], err: number, order: number;
    if (!stiff) {
      const k: number[][] = [f];
      for (let s = 1; s < 7; s++) k.push(F(t + C[s] * h, axpy(y, h, A[s].map((a, j) => [a, k[j]] as [number, number[]]))));
      evaluations += 6;
      z = axpy(y, h, A[6].map((a, j) => [a, k[j]] as [number, number[]]));
      fz = k[6];
      err = scaled(axpy(y.map(() => 0), h, E.map((c, j) => [c, k[j]] as [number, number[]])), y, z, rtol, atol);
      order = 5;
    } else {
      // ode23s: (I − h·d·J) k = …, with J and ∂F/∂t by finite differences
      const J = y.map(() => y.map(() => 0));
      for (let j = 0; j < n; j++) {
        const step = 1e-7 * Math.max(1e-5, Math.abs(y[j]));
        const p = y.slice(); p[j] += step;
        const fp = F(t, p);
        for (let i = 0; i < n; i++) J[i][j] = (fp[i] - f[i]) / step;
      }
      const dt = 1e-7 * Math.max(1e-5, Math.abs(t));
      const T = F(t + dt, y).map((v, i) => (v - f[i]) / dt);
      const W = J.map((r, i) => r.map((v, j) => +(i === j) - h * d * v));
      evaluations += n + 3;
      const k1 = solve(W, f.map((v, i) => v + h * d * T[i]));
      if (!k1) { h /= 2; continue; }
      const f1 = F(t + h / 2, axpy(y, h / 2, [[1, k1]]));
      const k2 = solve(W, f1.map((v, i) => v - k1[i]))!.map((v, i) => v + k1[i]);
      z = axpy(y, h, [[1, k2]]);
      fz = F(t + h, z);
      const k3 = solve(W, fz.map((v, i) => v - e32 * (k2[i] - f1[i]) - 2 * (k1[i] - f[i]) + h * d * T[i]))!;
      err = scaled(k1.map((v, i) => (h / 6) * (v - 2 * k2[i] + k3[i])), y, z, rtol, atol);
      order = 3;
    }
    if (bad(z) || !Number.isFinite(err)) { h /= 4; rejected++; if (h < 1e-13 * Math.max(1, Math.abs(t))) throw BLOW(t); continue; }
    if (err <= 1) {
      t = clamped ? times[next] : t + h; y = z; f = fz;
      if (clamped) { out.push(z.slice()); next++; }
    } else rejected++;
    const factor = Math.min(5, Math.max(0.15, 0.9 * (err || 1e-10) ** (-1 / order)));
    // a step shortened only to hit an output time must not shrink the natural step size
    h = err <= 1 && clamped ? Math.max(proposed, h * factor) : h * factor;
    if (h < 1e-13 * Math.max(1, Math.abs(t))) throw BLOW(t);
  }
  return { t: times, y: out, evaluations, rejected };
}

export const FIXED = ['euler', 'heun', 'rk4', 'backward_euler', 'trapezoid'];
export function fixedStep(F: F, y0: number[], t0: number, t1: number, n: number, method: string): Path {
  const h = (t1 - t0) / n;
  let t = t0, y = y0.slice(), evaluations = 0;
  const ts = [t0], ys = [y0.slice()];
  const implicit = (theta: number) => {
    const f0 = F(t, y);
    let z = axpy(y, h, [[1, f0]]);
    for (let it = 0; it < 40; it++) {
      const fz = F(t + h, z);
      const g = z.map((v, i) => v - y[i] - h * ((1 - theta) * f0[i] + theta * fz[i]));
      const J = z.map((_, i) => z.map((__, j) => +(i === j)));
      for (let j = 0; j < z.length; j++) {
        const step = 1e-7 * Math.max(1e-5, Math.abs(z[j])); const p = z.slice(); p[j] += step;
        const fp = F(t + h, p);
        for (let i = 0; i < z.length; i++) J[i][j] -= (h * theta * (fp[i] - fz[i])) / step;
      }
      evaluations += z.length + 1;
      const delta = solve(J, g);
      if (!delta) throw BLOW(t);
      z = z.map((v, i) => v - delta[i]);
      if (Math.hypot(...delta) < 1e-11 * (1 + Math.hypot(...z))) return z;
    }
    throw new Error(`Newton iteration did not converge near t = ${Number(t.toPrecision(5))}; use a smaller step.`);
  };
  for (let k = 0; k < n; k++) {
    if (method === 'euler') { y = axpy(y, h, [[1, F(t, y)]]); evaluations++; }
    else if (method === 'heun') { const a = F(t, y), b = F(t + h, axpy(y, h, [[1, a]])); y = axpy(y, h, [[0.5, a], [0.5, b]]); evaluations += 2; }
    else if (method === 'rk4') { const a = F(t, y), b = F(t + h / 2, axpy(y, h / 2, [[1, a]])), c = F(t + h / 2, axpy(y, h / 2, [[1, b]])), e = F(t + h, axpy(y, h, [[1, c]])); y = axpy(y, h, [[1 / 6, a], [1 / 3, b], [1 / 3, c], [1 / 6, e]]); evaluations += 4; }
    else y = implicit(method === 'backward_euler' ? 1 : 0.5);
    t = t0 + (k + 1) * h;
    if (bad(y)) throw BLOW(t);
    ts.push(t); ys.push(y);
  }
  return { t: ts, y: ys, evaluations, rejected: 0 };
}

export const ODE_PARAMS = { order: ['equations'], named: ['initial', 't', 'variable', 'method', 'step', 'steps', 'tolerance', 'exact', 'export'] };

export function odeSolver(args: Args, ctx: TopicContext): MsReport {
  const raw = args.get('equations');
  if (!raw || !args.get('initial') || !args.get('t')) throw new Error('Syntax: ode_solver(equations="y\' = -2*y", initial=[1], t=[0, 5])  — systems: equations=["x\' = y", "y\' = -x"]');
  const variable = unquote(args.get('variable') ?? 't');
  const equations = texts(raw, ctx);
  const { F, states, parsed } = buildSystem(equations, variable, ctx.scope);
  const y0 = numberList(args.get('initial')!, ctx, 'initial');
  if (y0.length !== states.length) throw new Error(`initial needs ${states.length} values, in the order [${states.map((s) => s.label).join(', ')}].`);
  const span = numberList(args.get('t')!, ctx, 't');
  if (span.length !== 2 || !(span[1] > span[0])) throw new Error('t must be [start, end] with end > start.');
  const [t0, t1] = span;
  const method = unquote(args.get('method') ?? 'rk45').toLowerCase();
  const allowed = ['rk45', 'stiff', 'compare', ...FIXED];
  if (!allowed.includes(method)) throw new Error(`method must be one of: ${allowed.join(', ')}.`);
  const tol = numberArg(args, ctx, 'tolerance', 1e-9, 1e-12, 1e-2);
  const h = args.get('step') ? numberArg(args, ctx, 'step', 0, 1e-9) : null;
  const n = Math.round(h ? (t1 - t0) / h : numberArg(args, ctx, 'steps', 200, 1));
  if (n < 1 || n > 200000) throw new Error('The number of steps must be from 1 to 200000.');
  const exactRaw = args.get('exact');
  const exact: Fn[] | null = exactRaw ? texts(exactRaw, ctx).map((e) => compileText(e, [variable], ctx.scope, 'exact')) : null;
  const exactAt = (t: number) => exact!.map((g) => g([t]));

  const times = Array.from({ length: 1001 }, (_, i) => t0 + ((t1 - t0) * i) / 1000);
  const warnings: string[] = [];
  const s = stepList();
  const labels = states.map((q) => q.label);
  s.add('The initial value problem.', 'مسألة القيمة الابتدائية.', parsed.map((p) => `${p.name}${"'".repeat(p.order)} = ${ctx.toTex(p.rhs)}`).join(',\\quad '),
    `${labels.map((l, i) => `${l}(${short(t0)}) = ${short(y0[i])}`).join(',\\; ')},\\quad ${variable}\\in[${short(t0)}, ${short(t1)}]`);
  if (states.length > parsed.length) s.add('Rewrite as a first-order system.', 'التحويل إلى نظام من الرتبة الأولى.', tex('higher-order equations'), `\\mathbf{y} = (${labels.join(', ')}),\\quad \\mathbf{y}' = F(${variable}, \\mathbf{y})`);

  let path: Path;
  const tables: DataTable[] = [];
  const charts: ChartSpec[] = [];
  const comparison: Array<Record<string, unknown>> = [];
  if (method === 'compare') {
    const stiffReference = (() => { try { return adaptive(F, y0, [t0, t1], false, 1e-11, 1e-12, 60000); } catch { return adaptive(F, y0, [t0, t1], true, 1e-9, 1e-12); } })();
    const reference = exact ? exactAt(t1) : stiffReference.y.at(-1)!;
    for (const m of FIXED) {
      const errorAt = (k: number) => { try { const r = fixedStep(F, y0, t0, t1, k, m); return { r, e: Math.hypot(...r.y.at(-1)!.map((v, i) => v - reference[i])) }; } catch { return null; } };
      const a = errorAt(n), b = errorAt(2 * n);
      const order = a && b && b.e > 1e-13 ? Math.log2(a.e / b.e) : null;
      comparison.push({ method: m, steps: n, error: a ? a.e : 'unstable', error_half_step: b ? b.e : 'unstable', observed_order: order === null ? '-' : Number(order.toFixed(2)) });
    }
    path = adaptive(F, y0, times, false, tol, tol * 1e-2);
    tables.push({ titleEn: `Methods with ${n} steps, error at ${variable} = ${round(t1, 6)}`, titleAr: 'مقارنة الطرق', columns: ['method', 'steps', 'error', 'error_half_step', 'observed_order'], rows: comparison.map((r) => Object.values(r).map((v) => (typeof v === 'number' ? Number(v.toPrecision(4)) : (v as string)))) });
    s.add('Each fixed-step method, then with half the step: the error ratio shows the order.', 'كل طريقة بخطوة ثم بنصف الخطوة: نسبة الخطأ تبين الرتبة.', `p \\approx \\log_2\\frac{e(h)}{e(h/2)},\\quad h = ${short((t1 - t0) / n)}`, tex(comparison.map((r) => `${r.method} ${r.observed_order}`).join(', ')));
  } else if (FIXED.includes(method)) {
    path = fixedStep(F, y0, t0, t1, n, method);
    const formula: Record<string, string> = { euler: 'y_{n+1} = y_n + hF(t_n,y_n)', heun: "y_{n+1} = y_n + \\tfrac h2 (k_1 + k_2)", rk4: 'y_{n+1} = y_n + \\tfrac h6 (k_1+2k_2+2k_3+k_4)', backward_euler: 'y_{n+1} = y_n + hF(t_{n+1},y_{n+1})', trapezoid: 'y_{n+1} = y_n + \\tfrac h2 (F_n + F_{n+1})' };
    s.add(`${method}: ${n} fixed steps.`, `${method}: ${n} خطوة ثابتة.`, formula[method], `h = ${short((t1 - t0) / n)}`,
      path.t.slice(1, 4).map((t, i) => ({ titleEn: `Step ${i + 1}`, titleAr: `الخطوة ${i + 1}`, latex: `${variable} = ${short(t)}:\\; (${path.y[i + 1].map(short).join(', ')})` })));
  } else {
    path = adaptive(F, y0, times, method === 'stiff', Math.max(tol, method === 'stiff' ? 1e-7 : 1e-12), Math.max(tol, method === 'stiff' ? 1e-7 : 1e-12) * 1e-3);
    s.add(method === 'stiff' ? 'Stiff solver: L-stable Rosenbrock method with adaptive step.' : 'Dormand-Prince Runge-Kutta 5(4) with adaptive step.', method === 'stiff' ? 'حلّال المسائل الصلبة: طريقة روزنبروك بخطوة متكيفة.' : 'رونج-كوتا دورماند-برنس 5(4) بخطوة متكيفة.',
      tex(`tolerance ${tol}`), tex(`${path.evaluations} evaluations of F, ${path.rejected} rejected steps`));
  }

  const final = path.y.at(-1)!;
  s.add(`Value at the final time.`, 'القيمة عند نهاية الفترة.', `${variable} = ${short(t1)}`, labels.map((l, i) => `${l} = ${short(final[i])}`).join(',\\; '));
  let maxError: number | null = null;
  const errorPoints: Array<[number, number]> = [];
  if (exact) {
    if (exact.length > states.length) throw new Error('exact= has more expressions than there are states.');
    maxError = 0;
    path.t.forEach((t, k) => { const e = Math.max(...exactAt(t).map((v, i) => Math.abs(path.y[k][i] - v))); maxError = Math.max(maxError!, e); errorPoints.push([t, Math.log10(Math.max(e, 1e-17))]); });
    s.add('Compare with the exact solution.', 'المقارنة مع الحل الدقيق.', `\\max_${variable} |y_{num} - y_{exact}|`, `= ${short(maxError)}`);
  }
  const every = Math.max(1, Math.floor(path.t.length / 1000));
  const series = states.map((q, i) => ({ q, i })).filter(({ q }) => q.k === 0).slice(0, 4);
  charts.push({ kind: 'xy', titleEn: 'Solution', titleAr: 'الحل', xLabel: variable, yLabel: 'y', series: series.map(({ q, i }) => ({ name: q.label, mode: 'line', points: path.t.filter((_, k) => k % every === 0).map((t, k) => [t, path.y[k * every][i]]) })) });
  if (states.length > 1) charts.push({ kind: 'xy', titleEn: `Phase plane: ${labels[1]} against ${labels[0]}`, titleAr: 'المستوى الطوري', xLabel: labels[0], yLabel: labels[1], series: [{ name: 'orbit', mode: 'line', points: path.y.map((y) => [y[0], y[1]]) }] });
  if (exact) charts.push({ kind: 'xy', titleEn: 'log10 of the error', titleAr: 'لوغاريتم الخطأ', xLabel: variable, yLabel: 'log10 error', series: [{ name: 'error', mode: 'line', points: errorPoints }] });
  const last = path.t.length - 1;
  tables.push({ titleEn: 'Solution values', titleAr: 'قيم الحل', columns: [variable, ...labels], rows: Array.from({ length: Math.min(20, last) + 1 }, (_, i) => Math.round((i * last) / Math.min(20, last))).map((k) => [round(path.t[k]), ...path.y[k].map((v) => round(v))]) });

  return {
    schema_version: 1, type: 'ms.ode', titleEn: 'Numerical ODE solution', titleAr: 'الحل العددي للمعادلات التفاضلية',
    headline: `${labels.slice(0, 4).map((l, i) => `${l}(${short(t1)}) = ${short(final[i])}`).join(',\\; ')}`,
    summary: `${method} · ${labels.slice(0, 4).map((l, i) => `${l}(${round(t1, 6)}) = ${round(final[i], 8)}`).join(', ')}`,
    method, equations: equations.map((e) => textOf(e, ctx)), states: labels, final: final.map((v) => round(v, 12)), max_error: maxError, evaluations: path.evaluations, comparison,
    warnings, steps: s.steps, tables, charts, export: asBool(args.get('export'), 'export'),
  };
}
