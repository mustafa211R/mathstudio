/**
 * Topic 11 — Partial differential equations by finite differences: heat, wave, advection,
 * viscous Burgers, and the Laplace / Poisson equations, with error and convergence checks.
 */
import type { Args } from './args';
import { asBool, unquote } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { compileText, numberArg, numberList, round, short, textOf, type Fn } from './common';
import { heatmap } from './linear';

export const PDE_PARAMS = { order: ['equation'], named: ['alpha', 'speed', 'viscosity', 'initial', 'initial_velocity', 'left', 'right', 'top', 'bottom', 'source', 'x', 'y', 't_end', 'nx', 'ny', 'nt', 'method', 'boundary', 'exact', 'export'] };
const EQUATIONS = ['heat', 'wave', 'advection', 'burgers', 'laplace', 'poisson'];

/** Thomas algorithm. */
function tridiagonal(a: number[], b: number[], c: number[], d: number[]) {
  const n = d.length, cp = new Array<number>(n), x = new Array<number>(n);
  cp[0] = c[0] / b[0]; x[0] = d[0] / b[0];
  for (let i = 1; i < n; i++) { const m = b[i] - a[i] * cp[i - 1]; cp[i] = c[i] / m; x[i] = (d[i] - a[i] * x[i - 1]) / m; }
  for (let i = n - 2; i >= 0; i--) x[i] -= cp[i] * x[i + 1];
  return x;
}

interface Setup {
  kind: string; a: number; b: number; T: number; D: number; c: number; nu: number; method: string; periodic: boolean;
  initial: Fn; velocity: Fn; left: Fn; right: Fn; source: Fn;
}
interface Evolution { x: number[]; times: number[]; frames: number[][]; dt: number; dx: number; nt: number; number: number; scheme: string }

function evolve(p: Setup, nx: number, ntWanted: number | null): Evolution {
  const dx = (p.b - p.a) / nx;
  const count = p.periodic ? nx : nx + 1;
  const x = Array.from({ length: count }, (_, i) => p.a + i * dx);
  let u = x.map((v) => p.initial([v]));
  const amplitude = Math.max(1e-12, ...u.map(Math.abs));
  let nt = ntWanted ?? 0;
  if (!nt) {
    if (p.kind === 'heat') nt = p.method === 'explicit' ? Math.ceil((p.T * p.D) / (0.4 * dx * dx)) : Math.max(100, 2 * nx);
    else if (p.kind === 'wave') nt = Math.ceil((p.T * Math.abs(p.c)) / (0.9 * dx));
    else if (p.kind === 'advection') nt = Math.ceil((p.T * Math.abs(p.c)) / (0.8 * dx));
    else nt = Math.ceil(p.T / Math.min((0.4 * dx) / (1.5 * amplitude), p.nu > 0 ? (0.4 * dx * dx) / p.nu : Infinity));
    nt = Math.max(nt, 20);
  }
  if (nt > 200000 || nt * count > 4e7) throw new Error('This grid needs too much work: use a coarser nx or a shorter t_end.');
  const dt = p.T / nt;
  const keep = Math.max(1, Math.floor(nt / 60));
  const times = [0], frames = [u.slice()];
  let number = 0, scheme = '';
  const wrap = (i: number) => (i + count) % count;
  let previous = u;
  for (let n = 0; n < nt; n++) {
    const t = n * dt, t1 = (n + 1) * dt;
    let v = u.slice();
    if (p.kind === 'heat') {
      number = (p.D * dt) / (dx * dx);
      const theta = p.method === 'explicit' ? 0 : p.method === 'implicit' ? 1 : 0.5;
      scheme = theta === 0 ? 'explicit (FTCS)' : theta === 1 ? 'implicit (backward Euler)' : 'Crank-Nicolson';
      if (theta === 0 && number > 0.5) throw new Error(`The explicit scheme is unstable here (r = ${number.toFixed(3)} > 0.5). Raise nt or use method="crank_nicolson".`);
      const rhs: number[] = [];
      for (let i = 1; i < nx; i++) rhs.push(u[i] + (1 - theta) * number * (u[i - 1] - 2 * u[i] + u[i + 1]) + dt * (theta * p.source([x[i], t1]) + (1 - theta) * p.source([x[i], t])));
      const l = p.left([t1]), r = p.right([t1]);
      if (theta === 0) v = [l, ...rhs, r];
      else {
        rhs[0] += theta * number * l; rhs[rhs.length - 1] += theta * number * r;
        const off = rhs.map(() => -theta * number);
        v = [l, ...tridiagonal(off, rhs.map(() => 1 + 2 * theta * number), off, rhs), r];
      }
    } else if (p.kind === 'wave') {
      number = (Math.abs(p.c) * dt) / dx;
      scheme = 'leapfrog (central differences)';
      if (number > 1 + 1e-9) throw new Error(`The CFL condition fails (c·dt/dx = ${number.toFixed(3)} > 1). Raise nt.`);
      const c2 = number * number;
      for (let i = 1; i < nx; i++) {
        const lap = u[i - 1] - 2 * u[i] + u[i + 1];
        v[i] = n === 0 ? u[i] + dt * p.velocity([x[i]]) + 0.5 * (c2 * lap + dt * dt * p.source([x[i], t])) : 2 * u[i] - previous[i] + c2 * lap + dt * dt * p.source([x[i], t]);
      }
      v[0] = p.left([t1]); v[nx] = p.right([t1]);
    } else if (p.kind === 'advection') {
      number = (p.c * dt) / dx;
      scheme = p.method === 'upwind' ? 'first-order upwind' : 'Lax-Wendroff';
      if (Math.abs(number) > 1 + 1e-9) throw new Error(`The CFL condition fails (|c|·dt/dx = ${Math.abs(number).toFixed(3)} > 1). Raise nt.`);
      v = u.map((ui, i) => {
        const um = u[wrap(i - 1)], up = u[wrap(i + 1)];
        return p.method === 'upwind' ? ui - (number > 0 ? number * (ui - um) : number * (up - ui)) : ui - (number / 2) * (up - um) + (number * number / 2) * (up - 2 * ui + um);
      });
    } else {
      scheme = 'Godunov flux + central diffusion';
      const flux = (l: number, r: number) => (l > r ? Math.max(l * l, r * r) / 2 : l > 0 ? (l * l) / 2 : r < 0 ? (r * r) / 2 : 0);
      number = (Math.max(...u.map(Math.abs)) * dt) / dx;
      if (number > 1 || (p.nu * dt) / (dx * dx) > 0.5) throw new Error('Unstable time step for Burgers: raise nt.');
      const step = (i: number) => { const um = u[p.periodic ? wrap(i - 1) : i - 1], up = u[p.periodic ? wrap(i + 1) : i + 1]; return u[i] - (dt / dx) * (flux(u[i], up) - flux(um, u[i])) + ((p.nu * dt) / (dx * dx)) * (um - 2 * u[i] + up); };
      if (p.periodic) v = u.map((_, i) => step(i));
      else { for (let i = 1; i < nx; i++) v[i] = step(i); v[0] = p.left([t1]); v[nx] = p.right([t1]); }
    }
    previous = u; u = v;
    if (u.some((q) => !Number.isFinite(q) || Math.abs(q) > 1e12)) throw new Error('The numerical solution blew up: refine the time step.');
    if ((n + 1) % keep === 0 || n === nt - 1) { times.push(t1); frames.push(u.slice()); }
  }
  return { x, times, frames, dt, dx, nt, number, scheme };
}

export function pdeSolver(args: Args, ctx: TopicContext): MsReport {
  const kind = unquote(args.get('equation') ?? '').toLowerCase();
  if (!EQUATIONS.includes(kind)) throw new Error(`Syntax: pde_solver(equation="heat", initial="sin(pi*x)", t_end=0.1). Equations: ${EQUATIONS.join(', ')}.`);
  return kind === 'laplace' || kind === 'poisson' ? elliptic(args, ctx, kind) : timeDependent(args, ctx, kind);
}

const expression = (args: Args, ctx: TopicContext, name: string, names: string[], fallback: string) => {
  const text = args.get(name) === undefined ? fallback : textOf(args.get(name)!, ctx);
  return { text, f: compileText(text, names, ctx.scope, name) };
};
const range = (args: Args, ctx: TopicContext, name: string): [number, number] => {
  const v = args.get(name) ? numberList(args.get(name)!, ctx, name) : [0, 1];
  if (v.length !== 2 || !(v[1] > v[0])) throw new Error(`${name} must be [start, end].`);
  return [v[0], v[1]];
};

function timeDependent(args: Args, ctx: TopicContext, kind: string): MsReport {
  if (!args.get('initial') || !args.get('t_end')) throw new Error('Time-dependent equations need initial= and t_end=.');
  const [a, b] = range(args, ctx, 'x');
  const method = unquote(args.get('method') ?? (kind === 'heat' ? 'crank_nicolson' : kind === 'advection' ? 'lax_wendroff' : 'auto')).toLowerCase();
  const methods: Record<string, string[]> = { heat: ['crank_nicolson', 'explicit', 'implicit'], advection: ['lax_wendroff', 'upwind'], wave: ['auto'], burgers: ['auto'] };
  if (!methods[kind].includes(method)) throw new Error(`method for ${kind} must be: ${methods[kind].join(', ')}.`);
  const boundary = unquote(args.get('boundary') ?? (kind === 'advection' ? 'periodic' : 'dirichlet')).toLowerCase();
  if (!['dirichlet', 'periodic'].includes(boundary) || (boundary === 'periodic' && (kind === 'heat' || kind === 'wave')) || (kind === 'advection' && boundary !== 'periodic')) throw new Error('boundary: heat and wave use "dirichlet", advection uses "periodic", burgers accepts both.');
  const initial = expression(args, ctx, 'initial', ['x'], '0'), velocity = expression(args, ctx, 'initial_velocity', ['x'], '0');
  const left = expression(args, ctx, 'left', ['t'], '0'), right = expression(args, ctx, 'right', ['t'], '0'), source = expression(args, ctx, 'source', ['x', 't'], '0');
  const setup: Setup = {
    kind, a, b, method, periodic: boundary === 'periodic',
    T: numberArg(args, ctx, 't_end', 1, 1e-9, 1e6), D: numberArg(args, ctx, 'alpha', 1, 1e-12), c: numberArg(args, ctx, 'speed', 1), nu: numberArg(args, ctx, 'viscosity', 0.01, 0),
    initial: initial.f, velocity: velocity.f, left: left.f, right: right.f, source: source.f,
  };
  const nx = Math.round(numberArg(args, ctx, 'nx', kind === 'burgers' || kind === 'advection' ? 200 : 50, 4, 2000));
  const nt = args.get('nt') ? Math.round(numberArg(args, ctx, 'nt', 0, 1, 200000)) : null;
  const run = evolve(setup, nx, nt);
  const final = run.frames.at(-1)!;
  const exact = args.get('exact') ? expression(args, ctx, 'exact', ['x', 't'], '0') : null;
  const errorOf = (r: Evolution) => Math.max(...r.x.map((v, i) => Math.abs(r.frames.at(-1)![i] - exact!.f([v, setup.T]))));
  let maxError: number | null = null, order: number | null = null, refinedError: number | null = null;
  if (exact) {
    maxError = errorOf(run);
    try { refinedError = errorOf(evolve(setup, nx * 2, kind === 'heat' && method === 'explicit' ? run.nt * 4 : run.nt * 2)); if (refinedError > 1e-13) order = Math.log2(maxError / refinedError); } catch { order = null; }
  }
  const equations: Record<string, string> = { heat: 'u_t = \\alpha u_{xx} + s', wave: 'u_{tt} = c^2 u_{xx} + s', advection: 'u_t + c\\,u_x = 0', burgers: 'u_t + u\\,u_x = \\nu u_{xx}' };
  const s = stepList();
  s.add('The problem.', 'المسألة.', equations[kind], `u(x,0) = ${ctx.toTex(initial.text)},\\; x\\in[${short(a)}, ${short(b)}],\\; t\\in[0, ${short(setup.T)}]`, [{ titleEn: 'Boundary conditions', titleAr: 'الشروط الحدية', latex: setup.periodic ? tex('periodic') : `u(${short(a)},t) = ${ctx.toTex(left.text)},\\; u(${short(b)},t) = ${ctx.toTex(right.text)}` }]);
  s.add(`Discretise with ${run.scheme}.`, `التقطيع بطريقة ${run.scheme}.`, `\\Delta x = ${short(run.dx)},\\; \\Delta t = ${short(run.dt)}`, `${kind === 'heat' ? 'r = \\alpha\\Delta t/\\Delta x^2' : 'CFL'} = ${short(run.number)},\\quad ${nx}\\times ${run.nt}`);
  s.add('March in time to the final solution.', 'التقدم في الزمن حتى الحل النهائي.', `t = ${short(setup.T)}`, `\\max|u| = ${short(Math.max(...final.map(Math.abs)))}`);
  if (exact) s.add('Compare with the exact solution and refine the grid.', 'المقارنة بالحل الدقيق وتنعيم الشبكة.', `\\max|u - u_{exact}| = ${short(maxError!)}`, refinedError !== null ? `${tex('halved grid')}: ${short(refinedError)}${order === null ? '' : `,\\; ${tex('observed order')}\\ ${order.toFixed(2)}`}` : tex('refinement not run'));

  const pick = [0, 0.25, 0.5, 0.75, 1].map((q) => Math.round(q * (run.frames.length - 1)));
  const thin = Math.max(1, Math.ceil(run.x.length / 60));
  const rowsStep = Math.max(1, Math.ceil(run.frames.length / 40));
  const charts: ChartSpec[] = [
    { kind: 'xy', titleEn: 'u(x) at several times', titleAr: 'الحل عند أزمنة مختلفة', xLabel: 'x', yLabel: 'u', series: [pick[0], pick[2], pick[4], pick[1]].map((k) => ({ name: `t = ${Number(run.times[k].toPrecision(3))}`, mode: 'line' as const, points: run.x.map((v, i) => [v, run.frames[k][i]] as [number, number]) })) },
    heatmap('Space-time map (x across, time downward)', 'خريطة الزمكان (x أفقياً والزمن نحو الأسفل)', run.frames.filter((_, k) => k % rowsStep === 0).map((f) => f.filter((_, i) => i % thin === 0))),
  ];
  const every = Math.max(1, Math.floor((run.x.length - 1) / 20));
  const table: DataTable = { titleEn: `Solution at t = ${round(setup.T, 6)}`, titleAr: 'الحل النهائي', columns: exact ? ['x', 'u', 'exact', 'error'] : ['x', 'u'], rows: run.x.map((v, i) => ({ v, i })).filter(({ i }) => i % every === 0).map(({ v, i }) => (exact ? [round(v, 8), round(final[i], 8), round(exact.f([v, setup.T]), 8), Number(Math.abs(final[i] - exact.f([v, setup.T])).toPrecision(3))] : [round(v, 8), round(final[i], 8)])) };
  const middle = final[Math.floor(run.x.length / 2)];
  return {
    schema_version: 1, type: 'ms.pde', titleEn: 'Partial differential equation', titleAr: 'المعادلة التفاضلية الجزئية',
    headline: `u(${short(run.x[Math.floor(run.x.length / 2)])}, ${short(setup.T)}) \\approx ${short(middle)}`,
    summary: `${kind} · ${run.scheme} · ${nx}×${run.nt}${maxError === null ? '' : ` · max error ${maxError.toExponential(2)}`}`,
    equation: kind, scheme: run.scheme, x: run.x.map((v) => round(v)), u: final.map((v) => round(v)), nx, nt: run.nt, stability_number: run.number, max_error: maxError, observed_order: order,
    warnings: [], steps: s.steps, tables: [table], charts, export: asBool(args.get('export'), 'export'),
  };
}

function elliptic(args: Args, ctx: TopicContext, kind: string): MsReport {
  const [a, b] = range(args, ctx, 'x'), [c, d] = range(args, ctx, 'y');
  const top = expression(args, ctx, 'top', ['x'], '0'), bottom = expression(args, ctx, 'bottom', ['x'], '0');
  const left = expression(args, ctx, 'left', ['y'], '0'), right = expression(args, ctx, 'right', ['y'], '0');
  if (kind === 'laplace' && args.get('source')) throw new Error('The Laplace equation has no source; use equation="poisson".');
  const source = expression(args, ctx, 'source', ['x', 'y'], '0');
  const exact = args.get('exact') ? expression(args, ctx, 'exact', ['x', 'y'], '0') : null;
  const nx = Math.round(numberArg(args, ctx, 'nx', 40, 4, 200)), ny = Math.round(numberArg(args, ctx, 'ny', nx, 4, 200));
  const solveGrid = (mx: number, my: number) => {
    const hx = (b - a) / mx, hy = (d - c) / my;
    const u = Array.from({ length: mx + 1 }, () => new Float64Array(my + 1));
    for (let i = 0; i <= mx; i++) { u[i][0] = bottom.f([a + i * hx]); u[i][my] = top.f([a + i * hx]); }
    for (let j = 0; j <= my; j++) { u[0][j] = left.f([c + j * hy]); u[mx][j] = right.f([c + j * hy]); }
    const g = Array.from({ length: mx + 1 }, (_, i) => Float64Array.from({ length: my + 1 }, (__, j) => source.f([a + i * hx, c + j * hy])));
    const wx = 1 / (hx * hx), wy = 1 / (hy * hy), diag = 2 * (wx + wy);
    const rho = (wx * Math.cos(Math.PI / mx) + wy * Math.cos(Math.PI / my)) / (wx + wy);
    const omega = 2 / (1 + Math.sqrt(1 - rho * rho));
    let iterations = 0, change = Infinity;
    for (; iterations < 20000 && change > 1e-12; iterations++) {
      change = 0;
      let size = 1;
      for (let i = 1; i < mx; i++) for (let j = 1; j < my; j++) {
        const next = (wx * (u[i - 1][j] + u[i + 1][j]) + wy * (u[i][j - 1] + u[i][j + 1]) - g[i][j]) / diag;
        const delta = omega * (next - u[i][j]);
        u[i][j] += delta;
        change = Math.max(change, Math.abs(delta)); size = Math.max(size, Math.abs(u[i][j]));
      }
      change /= size;
    }
    let error: number | null = null;
    if (exact) { error = 0; for (let i = 1; i < mx; i++) for (let j = 1; j < my; j++) error = Math.max(error, Math.abs(u[i][j] - exact.f([a + i * hx, c + j * hy]))); }
    return { u, hx, hy, iterations, omega, converged: change <= 1e-12, error };
  };
  const run = solveGrid(nx, ny);
  const fine = exact && nx <= 100 && ny <= 100 ? solveGrid(nx * 2, ny * 2) : null;
  const order = fine && fine.error! > 1e-13 ? Math.log2(run.error! / fine.error!) : null;
  const s = stepList();
  s.add('The problem.', 'المسألة.', kind === 'laplace' ? 'u_{xx} + u_{yy} = 0' : `u_{xx} + u_{yy} = ${ctx.toTex(source.text)}`, `[${short(a)}, ${short(b)}]\\times[${short(c)}, ${short(d)}]`, [
    { titleEn: 'Boundary values (bottom, top, left, right)', titleAr: 'القيم الحدية', latex: [bottom, top, left, right].map((q) => ctx.toTex(q.text)).join(',\\; ') }]);
  s.add('Five-point finite differences.', 'الفروق المحدودة بخمس نقاط.', `\\frac{u_{i-1,j}-2u_{ij}+u_{i+1,j}}{h_x^2} + \\frac{u_{i,j-1}-2u_{ij}+u_{i,j+1}}{h_y^2} = s_{ij}`, `h_x = ${short(run.hx)},\\; h_y = ${short(run.hy)}`);
  s.add('Solve by successive over-relaxation.', 'الحل بطريقة SOR.', `\\omega = ${short(run.omega)}`, tex(`${run.iterations} sweeps`));
  if (exact) s.add('Compare with the exact solution and refine the grid.', 'المقارنة بالحل الدقيق.', `\\max|u-u_{exact}| = ${short(run.error!)}`, order === null ? tex('exact to rounding') : `${tex('halved grid')}: ${short(fine!.error!)},\\; ${tex('order')}\\ ${order.toFixed(2)}`);
  const warnings = run.converged ? [] : ['SOR did not reach the tolerance; the solution is approximate.'];
  const center = run.u[Math.floor(nx / 2)][Math.floor(ny / 2)];
  const sx = Math.max(1, Math.ceil(nx / 50)), sy = Math.max(1, Math.ceil(ny / 50));
  const grid: number[][] = [];
  for (let j = ny; j >= 0; j -= sy) { const row: number[] = []; for (let i = 0; i <= nx; i += sx) row.push(run.u[i][j]); grid.push(row); }
  const slice = (j: number) => Array.from({ length: nx + 1 }, (_, i) => [a + i * run.hx, run.u[i][j]] as [number, number]);
  const charts: ChartSpec[] = [
    heatmap('Solution u(x, y)', 'الحل u(x, y)', grid),
    { kind: 'xy', titleEn: 'Horizontal slices', titleAr: 'مقاطع أفقية', xLabel: 'x', yLabel: 'u', series: [0.25, 0.5, 0.75].map((q) => ({ name: `y = ${Number((c + Math.round(q * ny) * run.hy).toPrecision(3))}`, mode: 'line' as const, points: slice(Math.round(q * ny)) })) },
  ];
  const ex = Math.max(1, Math.floor(nx / 8)), ey = Math.max(1, Math.floor(ny / 8));
  const rows: Array<Array<number>> = [];
  for (let i = 0; i <= nx; i += ex) for (let j = 0; j <= ny; j += ey) rows.push([round(a + i * run.hx, 8), round(c + j * run.hy, 8), round(run.u[i][j], 8)]);
  return {
    schema_version: 1, type: 'ms.pde', titleEn: 'Partial differential equation', titleAr: 'المعادلة التفاضلية الجزئية',
    headline: `u(\\text{centre}) \\approx ${short(center)}`,
    summary: `${kind} · ${nx}×${ny} · ${run.iterations} sweeps${run.error === null ? '' : ` · max error ${run.error.toExponential(2)}`}`,
    equation: kind, center, nx, ny, iterations: run.iterations, max_error: run.error, observed_order: order,
    warnings, steps: s.steps, tables: [{ titleEn: 'Solution samples', titleAr: 'عينات من الحل', columns: ['x', 'y', 'u'], rows }], charts, export: asBool(args.get('export'), 'export'),
  };
}
