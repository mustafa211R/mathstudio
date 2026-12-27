/** Data behind the Advanced Math workspace; calls the same functions MS programs use. */
import { parse, derivative } from 'mathjs';
import { ADVANCED_MATH_FUNCTIONS as F } from './advancedMath';

export function parseMatrix(text: string): number[][] {
  const rows = text.trim().split(/[;\n]+/).map((r) => r.trim()).filter(Boolean).map((r) => r.split(/[\s,]+/).map(Number));
  if (!rows.length || rows.some((r) => r.length !== rows[0].length || r.some((v) => !Number.isFinite(v)))) throw new Error('Enter rows of equal length with numbers only, e.g. 2 1; 1 3');
  if (rows.length > 10 || rows[0].length > 10) throw new Error('This screen accepts matrices up to 10×10.');
  return rows;
}
export const fmt = (v: unknown): string => (typeof v === 'number' ? String(Number(v.toPrecision(6))) : String(v));
export function eigenView(A: number[][]) {
  const r = F.eigen_analysis(A) as { characteristic_polynomial: number[]; eigenvalues: unknown[]; eigenvectors: unknown[][]; vector_values: unknown[]; residuals: number[]; warnings: string[] };
  const n = A.length;
  const poly = r.characteristic_polynomial.map((c, i) => `${fmt(c)}·λ^${n - i}`).join(' + ');
  const steps = [`p(λ) = det(λI − A) = ${poly} = 0`, `λ = ${r.eigenvalues.map(fmt).join(', ')}`,
    ...r.eigenvectors.map((v, i) => `(A − (${fmt(r.vector_values[i])})I)v = 0  →  v = [${v.map(fmt).join(', ')}],  ‖Av − λv‖ = ${r.residuals[i].toExponential(2)}`)];
  return { ...r, steps };
}
export function svdView(A: number[][], k: number) {
  const s = F.svd_analysis(A) as { U: number[][]; singular_values: number[]; V: number[][]; rank: number; tolerance: number; condition_number: number | string; residual: number };
  const rank = Math.max(1, Math.min(s.singular_values.length, k));
  const low = F.low_rank(A, rank) as { matrix: number[][]; error_frobenius: number };
  return { ...s, k: rank, approx: low.matrix, error: low.error_frobenius };
}

const compile = (expr: string) => {
  const c = parse(expr).compile();
  return (scope: Record<string, number>): number => {
    const v = Number(c.evaluate({ ...scope }));
    if (!Number.isFinite(v)) throw new Error(`"${expr}" is not a finite real number here.`);
    return v;
  };
};

/** A5: one equation in x,y uses ode_solve; several equations (in x, y1, y2, …) use fixed-step RK4. */
export function odeView(equations: string, start: string, end: number, h: number, method: string, exact = '') {
  const eqs = equations.split('\n').map((s) => s.trim()).filter(Boolean);
  const y0 = start.split(/[\s,]+/).filter(Boolean).map(Number);
  if (!eqs.length || y0.length !== eqs.length || y0.some((v) => !Number.isFinite(v))) throw new Error('Give one initial value per equation.');
  if (!(h > 0) || !(end > 0) || end / h > 10000) throw new Error('Need x end > 0, h > 0 and at most 10000 steps.');
  let x: number[], y: number[][];
  if (eqs.length === 1) {
    const r = F.ode_solve(eqs[0], 0, y0[0], end, h, method) as { x: number[]; y: number[] };
    x = r.x; y = r.y.map((v) => [v]);
  } else {
    const f = eqs.map(compile);
    const g = (t: number, s: number[]) => f.map((q) => q({ x: t, ...Object.fromEntries(s.map((v, i) => [`y${i + 1}`, v])) }));
    const add = (s: number[], k: number[], a: number) => s.map((v, i) => v + a * k[i]);
    x = [0]; y = [y0];
    let t = 0, s = y0;
    while (end - t > 1e-12 * end) {
      const d = Math.min(h, end - t);
      const a = g(t, s), b = g(t + d / 2, add(s, a, d / 2)), c = g(t + d / 2, add(s, b, d / 2)), e = g(t + d, add(s, c, d));
      s = s.map((v, i) => v + (d / 6) * (a[i] + 2 * b[i] + 2 * c[i] + e[i]));
      if (s.some((v) => !Number.isFinite(v))) throw new Error('The solution blew up; reduce h.');
      t += d; x.push(t); y.push(s);
    }
  }
  const ex = exact.trim() && eqs.length === 1 ? x.map((v) => compile(exact)({ x: v })) : null;
  return { x, y, exact: ex, maxError: ex ? Math.max(...ex.map((v, i) => Math.abs(v - y[i][0]))) : null, method: eqs.length === 1 ? method : 'rk4' };
}

/** Gaussian elimination with partial pivoting; null when singular. */
export function solve(A: number[][], b: number[]): number[] | null {
  const M = A.map((r, i) => [...r, b[i]]), n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; M[r] = M[r].map((v, j) => v - k * M[c][j]); }
  }
  return M.map((r, i) => r[n] / r[i]);
}

export type OptMethod = 'gradient' | 'newton' | 'bfgs' | 'nelder-mead';
/** A6: unconstrained optimisation; "history" is the best objective value after each iteration. */
export function optimize(expr: string, variables: string, start: string, method: OptMethod, maximize = false) {
  const names = variables.split(',').map((s) => s.trim()).filter(Boolean);
  let p = start.split(/[\s,]+/).filter(Boolean).map(Number);
  if (!names.length || p.length !== names.length || p.some((v) => !Number.isFinite(v))) throw new Error('Give one start value per variable.');
  const sign = maximize ? -1 : 1, obj = compile(expr);
  const scope = (v: number[]) => Object.fromEntries(names.map((n, i) => [n, v[i]]));
  const f = (v: number[]) => { try { return sign * obj(scope(v)); } catch { return Infinity; } };
  const history: number[] = [];
  let converged = false;
  if (method === 'gradient') {
    const r = F.minimize(maximize ? `-(${expr})` : expr, names.join(','), p, 500) as { point: number[]; converged: boolean; history: number[] };
    p = r.point; converged = r.converged; history.push(...r.history);
  } else if (method === 'nelder-mead') {
    let simplex = [p, ...p.map((_, i) => p.map((v, j) => (i === j ? v + 0.5 : v)))].map((v) => ({ v, y: f(v) }));
    for (let it = 0; it < 500 && !converged; it++) {
      simplex.sort((a, b) => a.y - b.y);
      const best = simplex[0], worst = simplex[simplex.length - 1];
      history.push(sign * best.y);
      converged = simplex.every((s) => s.v.every((v, i) => Math.abs(v - best.v[i]) < 1e-7));
      const c = p.map((_, i) => simplex.slice(0, -1).reduce((a, s) => a + s.v[i], 0) / p.length);
      const move = (k: number) => { const v = c.map((q, i) => q + k * (q - worst.v[i])); return { v, y: f(v) }; };
      let next = move(1);
      if (next.y < best.y) { const e = move(2); if (e.y < next.y) next = e; }
      else if (next.y >= simplex[simplex.length - 2].y) next = move(-0.5);
      if (next.y < worst.y) simplex[simplex.length - 1] = next;
      else simplex = simplex.map((s) => { const v = s.v.map((q, i) => (q + best.v[i]) / 2); return { v, y: f(v) }; });
    }
    p = simplex.sort((a, b) => a.y - b.y)[0].v;
  } else {
    const d = names.map((n) => derivative(expr, n));
    const G = d.map((e) => compile(e.toString()));
    const H = d.map((e) => names.map((n) => compile(derivative(e, n).toString())));
    const grad = (v: number[]) => G.map((q) => sign * q(scope(v)));
    let B: number[][] = names.map((_, i) => names.map((__, j) => (i === j ? 1 : 0))); // inverse Hessian estimate
    let g = grad(p);
    for (let it = 0; it < 200; it++) {
      history.push(sign * f(p));
      if (Math.hypot(...g) < 1e-8) { converged = true; break; }
      let dir = method === 'newton' ? solve(H.map((r) => r.map((q) => sign * q(scope(p)))), g.map((v) => -v)) : B.map((r) => -r.reduce((a, v, j) => a + v * g[j], 0));
      // not a descent direction (indefinite or singular Hessian): fall back to steepest descent
      if (!dir || dir.reduce((a, v, i) => a + v * g[i], 0) >= 0) dir = g.map((v) => -v);
      let a = 1, q = p;
      const y = f(p), slope = dir.reduce((s, v, i) => s + v * g[i], 0);
      for (; a > 1e-12; a /= 2) { q = p.map((v, i) => v + a * dir![i]); if (f(q) <= y + 1e-4 * a * slope) break; }
      if (a <= 1e-12) break;
      const g2 = grad(q), s = q.map((v, i) => v - p[i]), dy = g2.map((v, i) => v - g[i]);
      const sy = s.reduce((t, v, i) => t + v * dy[i], 0);
      if (sy > 1e-12) {
        const By = B.map((r) => r.reduce((t, v, j) => t + v * dy[j], 0));
        const yBy = dy.reduce((t, v, i) => t + v * By[i], 0);
        B = B.map((r, i) => r.map((v, j) => v + ((sy + yBy) * s[i] * s[j]) / sy ** 2 - (By[i] * s[j] + s[i] * By[j]) / sy));
      }
      p = q; g = g2;
    }
  }
  return { method, point: p, value: sign * f(p), converged, iterations: history.length, history, note: 'Local result only; no constraints.' };
}
