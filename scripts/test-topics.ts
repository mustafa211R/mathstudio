/** Hard problems for Symbolic Regression, Complex Analysis, matrix decompositions, eigenvalues, Fourier, Laplace, csv() and file=/fileURL=. Run: npm run test:topics */
import assert from 'node:assert/strict';
import { evaluate as evaluateMath } from 'mathjs';
import { evaluateWorksheet } from '../src/engine/evaluate';
import type { FileNode } from '../src/types/ide';

let failures = 0;
const files: FileNode[] = [];
const options = { angleMode: 'rad' as const, precision: 10, numberFormat: 'auto' as const, unitSystem: 'SI' as const, fileId: 'm', filePath: 'm.ms', workspaceFiles: files };
const run = (source: string, extra: Partial<typeof options> & { remoteFiles?: Record<string, string> } = {}) => evaluateWorksheet(source, { ...options, ...extra });
const check = (name: string, body: () => string | void) => {
  const t = Date.now();
  try { const note = body(); console.log(`PASS ${name} (${Date.now() - t} ms)${note ? `\n     ${note}` : ''}`); }
  catch (error) { failures++; console.log(`FAIL ${name}\n     ${(error as Error).message}`); }
};
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const sol = (source: string, extra?: Parameters<typeof run>[1]): Any => {
  const summary = run(source, extra);
  const bad = summary.results.find((r) => r.status === 'error');
  assert.ok(!bad, bad?.error);
  return summary.scope.sol;
};

// ── Symbolic regression: the data are generated here, the formula is never given to the solver ──
const data = (names: string[], rows: number[][]) => names.map((n, i) => `${n} = [${rows.map((r) => r[i]).join(', ')}]`).join('\n');
const grid = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
const regression = (name: string, names: string[], rows: number[][], minR2 = 1 - 1e-9, extra = '') => check(`regression: ${name}`, () => {
  const x = names.length === 2 ? names[0] : `[${names.slice(0, -1).join(', ')}]`;
  const s = sol(`${data(names, rows)}\nsol = symbolic_regression(x=${x}, y=${names.at(-1)}${extra})`);
  assert.ok(s.r2 >= minR2, `R2 = ${s.r2}: ${s.expression}`);
  return `${s.target} = ${s.expression}   R2=${s.r2} test=${s.test_r2}`;
});
regression('Nguyen-5  sin(x^2)cos(x) - 1', ['x', 'y'], grid(40, -1.5, 1.5).map((x) => [x, Math.sin(x * x) * Math.cos(x) - 1]));
regression('Nguyen-7  ln(x+1) + ln(x^2+1)', ['x', 'y'], grid(40, 0, 2).map((x) => [x, Math.log(x + 1) + Math.log(x * x + 1)]));
regression('damped wave 2.5 e^(-x/4) sin(x) + 0.5', ['x', 'y'], grid(60, 0, 12).map((x) => [x, 2.5 * Math.exp(-x / 4) * Math.sin(x) + 0.5]), 1 - 1e-6);
regression('gravity 6.674 m1 m2 / r^2', ['m1', 'm2', 'r', 'F'], grid(48, 0, 47).map((i) => { const a = 1 + ((i * 7) % 11), b = 2 + ((i * 5) % 13), r = 1 + ((i * 3) % 7) / 2; return [a, b, r, (6.674 * a * b) / (r * r)]; }));
regression('Kepler  T = a^1.5', ['a', 'T'], [0.387, 0.723, 1, 1.524, 5.203, 9.537, 19.19, 30.07].map((a) => [a, a ** 1.5]));
regression('relativistic mass 1/sqrt(1 - v^2)', ['v', 'm'], grid(40, 0, 0.95).map((v) => [v, 1 / Math.sqrt(1 - v * v)]), 0.999);
regression('damped, unlisted decay 3 e^(-0.7x) cos(2x)', ['x', 'y'], grid(60, 0, 6).map((x) => [x, 3 * Math.exp(-0.7 * x) * Math.cos(2 * x)]), 0.9);
regression('noisy quadratic (±0.3)', ['x', 'y'], grid(50, -3, 3).map((x, i) => [x, 1.5 * x * x - 2 * x + 4 + 0.3 * Math.sin(i * 12.9898) ]), 0.99, ', max_terms=2');
check('regression is deterministic', () => {
  const src = `${data(['x', 'y'], grid(20, 0, 3).map((x) => [x, x * x * Math.exp(-x) + 0.1 * Math.cos(3 * x)]))}\nsol = symbolic_regression(x=x, y=y, generations=8, population=80)`;
  assert.equal(sol(src).expression, sol(src).expression);
});

// ── Complex analysis: expected values are textbook results ──
const PI = Math.PI;
const integral = (s: Any, re: number, im: number, tol = 1e-7) => assert.ok(Math.hypot(s.integral_numeric[0] - re, s.integral_numeric[1] - im) < tol, `integral ${s.integral_numeric} expected ${re} + ${im}i`);
const at = (s: Any, z: string) => { const q = s.singularities.find((x: Any) => x.z === z); assert.ok(q, `no singularity at ${z}: ${JSON.stringify(s.singularities)}`); return q; };
const ca = (name: string, call: string, body: (s: Any) => void) => check(`complex: ${name}`, () => { const s = sol(`sol = complex_analysis(${call})`); body(s); assert.deepEqual(s.warnings.filter((w: string) => /disagree/.test(w)), []); return s.summary; });
ca('e^z / (z^2 (z^2 + pi^2)), |z| = 4', 'function="exp(z)/(z^2*(z^2+pi^2))", contour_radius=4', (s) => {
  assert.equal(at(s, '0').order, 2); assert.equal(at(s, 'pi*i').order, 1); assert.equal(at(s, '-pi*i').order, 1);
  integral(s, 0, 2 / PI); // 2πi (1/π²) = 2i/π
});
ca('tan(z), |z| = 5: four poles', 'function="tan(z)", contour_radius=5', (s) => { assert.equal(s.singularities.filter((q: Any) => q.type === 'pole' && q.residue === '-1').length, 4); integral(s, 0, -8 * PI, 1e-6); });
ca('essential singularity exp(1/z)', 'function="exp(1/z)", contour_radius=1', (s) => { assert.equal(at(s, '0').type, 'essential'); assert.equal(at(s, '0').residue, '1'); integral(s, 0, 2 * PI); });
ca('z^2 sin(1/z)', 'function="z^2*sin(1/z)", contour_radius=1', (s) => { assert.equal(at(s, '0').residue, '-1/6'); integral(s, 0, -PI / 3); });
ca('removable (1 - cos z)/z^2', 'function="(1-cos(z))/z^2", contour_radius=1', (s) => { assert.equal(at(s, '0').type, 'removable'); integral(s, 0, 0); });
ca('pole of order 5, e^z / z^5', 'function="exp(z)/z^5", contour_radius=1', (s) => { assert.equal(at(s, '0').order, 5); assert.equal(at(s, '0').residue, '1/24'); integral(s, 0, PI / 12); });
ca('1/(z^4 + 1), upper half plane', 'function="1/(z^4+1)", contour_center=1.5*i, contour_radius=1.6', (s) => integral(s, PI / Math.SQRT2, 0));
ca('1/sin(z)^3 at the origin', 'function="1/sin(z)^3", contour_radius=1', (s) => { assert.equal(at(s, '0').order, 3); assert.equal(at(s, '0').residue, '1/2'); integral(s, 0, PI); });
ca('conj(z) is not analytic', 'function="conj(z)", contour_radius=1', (s) => { assert.equal(s.analytic, false); integral(s, 0, 2 * PI); });
check('complex: branch point of ln(z) is reported', () => { const s = sol('sol = complex_analysis(function="ln(z)", contour_radius=1, contour_center=3)'); assert.equal(at(s, '0').type, 'branch'); integral(s, 0, 0); });
check('complex: u, v and derivative agree with f', () => {
  const s = sol('f = "z^2*exp(z)"\nsol = complex_analysis(function=f, at=1+i)');
  const [x, y] = [0.3, -0.7];
  const u = sol(`x = ${x}\ny = ${y}\nsol = ${s.u}`), v = sol(`x = ${x}\ny = ${y}\nsol = ${s.v}`);
  assert.ok(Math.abs(u - Math.exp(x) * ((x * x - y * y) * Math.cos(y) - 2 * x * y * Math.sin(y))) < 1e-9);
  assert.ok(Math.abs(v - Math.exp(x) * ((x * x - y * y) * Math.sin(y) + 2 * x * y * Math.cos(y))) < 1e-9);
  return `f' = ${s.derivative}, f(1+i) = ${s.value_at}`;
});
check('complex: clear errors', () => {
  assert.match(run('sol = complex_analysis(function="1/(z-2)", contour_radius=2)').results[0].error!, /lies on the contour/);
  assert.match(run('sol = complex_analysis(function="a*z")').results[0].error!, /may only use/);
});

// ── csv(), file=, fileURL=, json(), export= ──
files.push({ id: 'd', name: 'data', type: 'folder', parentId: null, updatedAt: 0 } as FileNode,
  { id: 'p', name: 'points.csv', type: 'file', parentId: 'd', content: 'x,y\n1,3\n2,9\n3,19\n4,33\n5,51\n6,73\n7,99\n8,129\n', updatedAt: 0 } as FileNode);
check('file= inside the project', () => {
  const s = sol('sol = symbolic_regression(file="data/points.csv", target="y", generations=0)');
  assert.equal(s.expression, '2 * x^2 + 1');
  const table = run('csv(file="data/points.csv")').results[0].tables![0];
  assert.deepEqual([table.columns, table.rows.length, table.rows[1]], [['x', 'y'], 8, [2, 9]]);
  assert.match(run('csv(file="no.csv")').results[0].error!, /not found/);
});
check('rounded planetary data give the simple law, not an over-fit', () => {
  const s = sol('a=[0.387,0.723,1,1.524,5.203,9.537,19.19,30.07]\nT=[0.2408,0.6149,1,1.8814,11.8677,29.4522,84.0618,164.9180]\nsol = symbolic_regression(x=a, y=T)');
  assert.ok(s.complexity <= 8, s.expression);
  return s.expression;
});
check('fileURL= uses the downloaded text', () => {
  const url = 'https://example.org/a.csv';
  const r = run(`csv(fileURL="${url}") // comment`, { remoteFiles: { [url]: 'name,score\n"Ali, A",90\n' } }).results[0];
  assert.deepEqual(r.tables![0].rows[0], ['Ali, A', 90]);
});
check('csv() of values and reports, export=true, json()', () => {
  const summary = run('sol = complex_analysis(function="1/(z^2+1)")\ncsv(sol)\njson(sol)\nm = csv([[1,2],[3,4]], export=true)');
  assert.deepEqual(summary.results.map((r) => r.status), ['ok', 'ok', 'ok', 'ok']);
  assert.equal(summary.results[1].tables!.length, 3);
  assert.ok(summary.results[0].charts!.length === 3 && summary.results[2].steps!.length > 4);
  assert.deepEqual(summary.exports, [{ name: 'm.csv', content: 'c1,c2\n1,2\n3,4\n' }]);
});
check('total_derivative with t listed among the variables', () => {
  const s = sol('t = 0\nx = 3*t^2\ny = sin(t)\nz = exp(2^t)\nf = x^2 + 4*y*ln(z)\nsol = total_derivative(f, [x, y, z, t], t)');
  assert.ok(Math.abs(s.value - 4) < 1e-9, String(s.value)); // d/dt [9t^4 + 4 sin t · 2^t] at 0 = 4
  assert.ok(!JSON.stringify(s.steps).includes('undefined'));
});

// ── Matrix decomposition: hard cases, each factorisation is multiplied back ──
const hilbert = (n: number) => `[${Array.from({ length: n }, (_, i) => `[${Array.from({ length: n }, (_, j) => `1/${i + j + 1}`).join(', ')}]`).join(', ')}]`;
const small = (v: number, tol: number, what: string) => assert.ok(v <= tol, `${what} = ${v}`);
const md = (name: string, call: string, body: (s: Any) => void) => check(`decomposition: ${name}`, () => { const s = sol(`sol = matrix_decomposition(${call})`); body(s); return s.summary; });
md('Hilbert 8x8 (ill-conditioned)', `matrix=${hilbert(8)}`, (s) => {
  assert.equal(s.rank, 8); assert.ok(s.condition_number > 1.4e10 && s.condition_number < 1.6e10, String(s.condition_number));
  for (const k of ['svd_error', 'lu_error', 'qr_error', 'cholesky_error']) small(s[k], 1e-12, k);
});
md('rank deficient 4x3 with least squares', 'matrix=[[1,2,3],[4,5,6],[7,8,9],[10,11,12]], b=[1,0,0,1]', (s) => {
  assert.equal(s.rank, 2); assert.equal(s.condition_number, 'infinite'); small(s.svd_error, 1e-12, 'svd'); small(s.qr_error, 1e-12, 'qr'); small(s.lu_error, 1e-12, 'lu');
  assert.ok(Math.abs(s.residual_norm - 1) < 1e-9, String(s.residual_norm));
});
md('wide 2x4 with known singular values', 'matrix=[[3,2,2,0],[2,3,-2,0]]', (s) => { assert.ok(Math.abs(s.singular_values[0] - 5) < 1e-9 && Math.abs(s.singular_values[1] - 3) < 1e-9); small(s.svd_error, 1e-12, 'svd'); });
md('rank-2 approximation obeys Eckart-Young', 'matrix=[[4,1,2,0,1],[1,5,0,2,0],[2,0,6,1,3],[0,2,1,7,1]], rank=2', (s) => {
  const predicted = Math.hypot(...s.singular_values.slice(2)); assert.ok(Math.abs(s.approximation_error - predicted) < 1e-8);
});
md('singular square matrix has det 0', 'matrix=[[0,1],[0,0]]', (s) => { assert.equal(s.det, 0); assert.equal(s.rank, 1); small(s.svd_error, 1e-12, 'svd'); });

// ── Eigenvalues ──
const eg = (name: string, matrix: string, expected: string[], body?: (s: Any) => void) => check(`eigen: ${name}`, () => {
  const s = sol(`sol = eigen_decomposition(matrix=${matrix})`);
  assert.deepEqual([...s.eigenvalues].sort(), [...expected].sort()); assert.deepEqual(s.warnings, []);
  for (const row of s.tables[0].rows) small(Number(row[4]), 1e-7, 'residual');
  body?.(s); return s.summary;
});
eg('companion matrix of (x-1)(x-2)(x-3)(x-4)', '[[10,-35,50,-24],[1,0,0,0],[0,1,0,0],[0,0,1,0]]', ['1', '2', '3', '4']);
eg('rotation + scaling: complex pair', '[[0,-1,0],[1,0,0],[0,0,2]]', ['i', '-i', '2']);
eg('defective Jordan block of size 3', '[[5,4,2],[0,5,7],[0,0,5]]', ['5', '5', '5'], (s) => { assert.equal(s.diagonalizable, false); assert.equal(s.multiplicities[0].geometric, 1); });
eg('defective but disguised', '[[3,1,0],[-1,1,0],[1,1,2]]', ['2', '2', '2'], (s) => { assert.equal(s.diagonalizable, false); });
eg('repeated yet diagonalisable', '[[1,0,0],[1,2,-1],[1,1,0]]', ['1', '1', '1'], (s) => assert.equal(s.multiplicities[0].algebraic, 3));
eg('cyclic permutation (4th roots of unity)', '[[0,0,0,1],[1,0,0,0],[0,1,0,0],[0,0,1,0]]', ['1', '-1', 'i', '-i']);
check('eigen: symmetric 12x12 second-difference matrix', () => {
  const n = 12;
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 2 : Math.abs(i - j) === 1 ? -1 : 0)));
  const s = sol(`sol = eigen_decomposition(matrix=${JSON.stringify(A)})`);
  const exact = Array.from({ length: n }, (_, k) => 2 - 2 * Math.cos(((k + 1) * Math.PI) / (n + 1))).sort((a, b) => b - a);
  s.eigenvalues_numeric.forEach((z: number[], i: number) => assert.ok(Math.abs(z[0] - exact[i]) < 1e-9 && z[1] === 0));
  assert.equal(s.definiteness, 'positive definite');
});

// ── Laplace ──
const PI2 = Math.PI;
const lt = (name: string, call: string, body: (s: Any) => void) => check(`laplace: ${name}`, () => { const s = sol(`sol = laplace_transform(${call})`); assert.deepEqual(s.warnings, []); body(s); return s.summary; });
const value = (expression: string, v: string, x: number) => Number(evaluateMath(expression, { [v]: x, u: (q: number) => (q >= 0 ? 1 : 0) }));
const same = (got: string, want: (x: number) => number, v: string, points: number[]) => points.forEach((x) => assert.ok(Math.abs(value(got, v, x) - want(x)) < 1e-6 * Math.max(1, Math.abs(want(x))), `${got} at ${x}: ${value(got, v, x)} vs ${want(x)}`));
lt('t^3 e^(-2t) sin(3t)', 'function="t^3*exp(-2*t)*sin(3*t)"', (s) => same(s.F, (p) => { const a = p + 2, b = 3; return (24 * a * b * (a * a - b * b)) / (a * a + b * b) ** 4; }, 's', [0.5, 1, 4]));
lt('cosh(2t) cos(3t)', 'function="cosh(2*t)*cos(3*t)"', (s) => same(s.F, (p) => 0.5 * ((p - 2) / ((p - 2) ** 2 + 9) + (p + 2) / ((p + 2) ** 2 + 9)), 's', [3, 5]));
lt('delayed ramp and pulse', 'function="(t-1)^2*u(t-2) + delta(t-3)"', (s) => same(s.F, (p) => Math.exp(-2 * p) * (2 / p ** 3 + 2 / p ** 2 + 1 / p) + Math.exp(-3 * p), 's', [0.7, 2]));
lt('inverse with triple and complex poles', 'inverse="(s^2+1)/((s+1)^3*(s^2+4))"', (s) => assert.ok(s.check.direct !== 0));
lt('inverse 1/(s^4+4)', 'inverse="1/(s^4+4)"', (s) => same(s.function, (t) => (Math.sin(t) * Math.cosh(t) - Math.cos(t) * Math.sinh(t)) / 4, 't', [0.3, 1, 2.5]));
lt('inverse of expanded cube', 'inverse="6/(s^3+3*s^2+3*s+1)"', (s) => same(s.function, (t) => 3 * t * t * Math.exp(-t), 't', [0.5, 2, 6]));
lt('inverse with delay', 'inverse="exp(-2*s)/(s^2+1)"', (s) => same(s.function, (t) => (t >= 2 ? Math.sin(t - 2) : 0), 't', [1, 3, 5]));
lt('improper gives a delta', 'inverse="(s^2+2)/(s^2+1)"', (s) => assert.match(s.function, /delta\(t\)/));
const ode = (name: string, call: string, exact: (t: number) => number) => lt(`ODE ${name}`, call, (s) => same(s.solution, exact, 't', [0.2, 1, 2.7, 5]));
ode("y'' + 3y' + 2y = e^(-t)", `ode="y'' + 3*y' + 2*y = exp(-t)", initial=[0, 0]`, (t) => t * Math.exp(-t) - Math.exp(-t) + Math.exp(-2 * t));
ode('resonance', `ode="y'' + 4*y = sin(2*t)", initial=[0, 0]`, (t) => Math.sin(2 * t) / 8 - (t * Math.cos(2 * t)) / 4);
ode('damped with switched forcing', `ode="y'' + 2*y' + 5*y = 10*u(t - 3)", initial=[1, -1]`, (t) => Math.exp(-t) * Math.cos(2 * t) + (t >= 3 ? 2 - Math.exp(-(t - 3)) * (2 * Math.cos(2 * (t - 3)) + Math.sin(2 * (t - 3))) : 0));
ode('fourth order', `ode="y'''' - y = 0", initial=[0, 1, 0, 0]`, (t) => (Math.sin(t) + Math.sinh(t)) / 2);
ode('impulse', `ode="y'' + y = delta(t - 2)", initial=[0, 0]`, (t) => (t >= 2 ? Math.sin(t - 2) : 0));

// ── Fourier ──
const ft = (name: string, call: string, body: (s: Any) => void, prefix = '') => check(`fourier: ${name}`, () => { const s = sol(`${prefix}sol = fourier_transform(${call})`); assert.deepEqual(s.warnings, []); body(s); return s.summary; });
const close = (a: number, b: number, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
ft('square wave series', 'function="sign(t)", period=2*pi, terms=25', (s) => { assert.equal(s.symmetry, 'odd'); close(s.b[0], 4 / PI2); close(s.b[2], 4 / (3 * PI2)); close(s.b[1], 0); });
ft('t^2 gives pi^2/3 and 4(-1)^n/n^2', 'function="t^2", period=2*pi, terms=12', (s) => { close(s.a0 / 2, PI2 ** 2 / 3); s.a.forEach((a: number, i: number) => close(a, (4 * (-1) ** (i + 1)) / (i + 1) ** 2)); });
ft('Gaussian', 'function="exp(-2*t^2)"', (s) => { small(s.max_error, 1e-9, 'error'); close(s.samples[0][1], Math.sqrt(PI2 / 2)); });
ft('rectangular pulse', 'function="rect(t/4)"', (s) => { small(s.max_error, 1e-9, 'error'); close(s.samples[2][1], 2 * Math.sin(2), 1e-8); });
ft('Lorentzian (slow decay, closed form)', 'function="1/(1+t^2)"', (s) => close(s.samples[2][1], PI2 / Math.E, 1e-8));
ft('causal damped sine', 'function="u(t)*exp(-t)*sin(5*t)"', (s) => { assert.ok(s.closed_form); close(s.samples[0][1], 5 / 26, 1e-7); });
const tones = Array.from({ length: 1000 }, (_, i) => i / 500).map((t) => (1.5 + 3 * Math.sin(2 * PI2 * 17 * t) + 0.8 * Math.cos(2 * PI2 * 60.5 * t)).toFixed(10));
ft('two tones plus offset from data', 'signal=x, sample_rate=500', (s) => {
  const peak = (f: number) => s.peaks.find((p: Any) => Math.abs(p.frequency - f) < 1e-9);
  close(peak(17).amplitude, 3, 1e-6); close(peak(60.5).amplitude, 0.8, 1e-6); close(peak(0).amplitude, 1.5, 1e-6); small(s.parseval_error, 1e-12, 'parseval');
}, `x = [${tones.join(', ')}]\n`);

// ── files, csv and json for the new topics ──
// ── Numerical methods and statistics; reference values computed independently with SciPy 1.18 ──
const rel = (a: number, b: number, tol: number, what = '') => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what} ${a} vs ${b}`);
const hard = (name: string, call: string, body: (s: Any) => void, prefix = '') => check(name, () => { const s = sol(`${prefix}sol = ${call}`); body(s); return s.summary; });

hard('ode: Lorenz system to t = 10', `ode_solver(equations=["x' = 10*(y - x)", "y' = x*(28 - z) - y", "z' = x*y - 8*z/3"], initial=[1,1,1], t=[0,10])`,
  (s) => [-4.90268754, -3.74387292, 24.6908581].forEach((v, i) => rel(s.final[i], v, 1e-5, 'lorenz')));
hard('ode: stiff Robertson kinetics', `ode_solver(equations=["a' = -0.04*a + 1e4*b*c", "b' = 0.04*a - 1e4*b*c - 3e7*b^2", "c' = 3e7*b^2"], initial=[1,0,0], t=[0,40], method="stiff", tolerance=1e-7)`,
  (s) => { rel(s.final[0], 0.715827069, 1e-5); rel(s.final[2], 0.284163746, 1e-5); });
hard('ode: van der Pol, mu = 1000', `ode_solver(equations="x'' = 1000*(1 - x^2)*x' - x", initial=[2,0], t=[0,3000], method="stiff", tolerance=1e-6)`,
  (s) => rel(s.final[0], -1.510606936, 3e-3, 'vdp'));
hard('ode: observed orders of the fixed-step methods', `ode_solver(equations="y' = y - t^2 + 1", initial=[0.5], t=[0,2], method="compare", exact="(t+1)^2 - 0.5*exp(t)", steps=100)`,
  (s) => { const order = Object.fromEntries(s.comparison.map((r: Any) => [r.method, r.observed_order])); rel(order.euler, 1, 0.1); rel(order.heun, 2, 0.1); rel(order.rk4, 4, 0.1); rel(order.backward_euler, 1, 0.1); rel(order.trapezoid, 2, 0.1); assert.ok(s.max_error < 1e-7); });

hard('optimization: Rosenbrock 5D', 'optimization(function="100*(b-a^2)^2+(1-a)^2+100*(c-b^2)^2+(1-b)^2+100*(d-c^2)^2+(1-c)^2+100*(f-d^2)^2+(1-d)^2", variables=[a,b,c,d,f], start=[-1.2,1,-1.2,1,-1.2])',
  (s) => { assert.ok(s.value < 1e-12, String(s.value)); s.x.forEach((v: number) => rel(v, 1, 1e-5)); });
hard('optimization: four minima of Himmelblau', 'optimization(function="(x^2+y-11)^2+(x+y^2-7)^2", variables=[x,y], bounds=[[-6,6],[-6,6]])',
  (s) => assert.equal(s.local_optima.filter((m: Any) => m.value < 1e-8).length, 4));
hard('optimization: global minimum of Rastrigin 4D', 'optimization(function="40 + a^2-10*cos(2*pi*a) + b^2-10*cos(2*pi*b) + c^2-10*cos(2*pi*c) + d^2-10*cos(2*pi*d)", variables=[a,b,c,d], bounds=[[-5.12,5.12],[-5.12,5.12],[-5.12,5.12],[-5.12,5.12]], method="global", iterations=1500)',
  (s) => assert.ok(Math.abs(s.value) < 1e-6, String(s.value)));
hard('optimization: Hock-Schittkowski 71', 'optimization(function="a*d*(a+b+c)+c", variables=[a,b,c,d], start=[1,5,5,1], bounds=[[1,5],[1,5],[1,5],[1,5]], constraints=["a*b*c*d >= 25", "a^2+b^2+c^2+d^2 = 40"])',
  (s) => rel(s.value, 17.0140172891, 1e-5));
hard('optimization: linear program by simplex', 'optimization(function="3*x+5*y", variables=[x,y], maximize=true, constraints=["x <= 4", "2*y <= 12", "3*x+2*y <= 18", "x >= 0", "y >= 0"])',
  (s) => { assert.equal(s.method, 'simplex'); rel(s.value, 36, 1e-10); rel(s.x[0], 2, 1e-10); });

hard('monte carlo: area of the unit disc', 'monte_carlo_simulation(variables=[x,y], bounds=[[-1,1],[-1,1]], condition="x^2+y^2<=1", samples=200000, exact=pi)',
  (s) => assert.ok(Math.abs(s.estimate - Math.PI) < 4 * s.std_error));
hard('monte carlo: Black-Scholes call price', 'monte_carlo_simulation(distributions=["z = normal(0,1)"], function="exp(-0.05)*max(100*exp(0.05-0.02+0.2*z) - 100, 0)", samples=400000)',
  (s) => assert.ok(Math.abs(s.estimate - 10.4505835722) < 4 * s.std_error, String(s.estimate)));
hard('monte carlo: 6D integral, quasi-random', 'monte_carlo_simulation(function="a*b*c*d*f*g", variables=[a,b,c,d,f,g], bounds=[[0,1],[0,1],[0,1],[0,1],[0,1],[0,1]], method="quasi", samples=100000)',
  (s) => rel(s.estimate, 1 / 64, 1e-3));
hard('monte carlo: same seed, same result', 'monte_carlo_simulation(function="exp(-x^2)", bounds=[0,3], seed=5, samples=5000)',
  (s) => assert.equal(s.estimate, sol('sol = monte_carlo_simulation(function="exp(-x^2)", bounds=[0,3], seed=5, samples=5000)').estimate));

hard('pde: heat equation, second order', 'pde_solver(equation="heat", initial="sin(pi*x)+0.5*sin(3*pi*x)", t_end=0.1, exact="exp(-pi^2*t)*sin(pi*x)+0.5*exp(-9*pi^2*t)*sin(3*pi*x)")',
  (s) => { assert.ok(s.max_error < 5e-4); rel(s.observed_order, 2, 0.1); });
hard('pde: wave equation', 'pde_solver(equation="wave", speed=2, initial="sin(2*pi*x)", t_end=0.7, nx=100, exact="sin(2*pi*x)*cos(4*pi*t)")', (s) => assert.ok(s.max_error < 2e-3, String(s.max_error)));
hard('pde: advection after one period', 'pde_solver(equation="advection", initial="exp(-100*(x-0.5)^2)", t_end=1, nx=400, exact="exp(-100*(x-0.5)^2)")', (s) => assert.ok(s.max_error < 2e-2, String(s.max_error)));
hard('pde: viscous Burgers travelling wave', 'pde_solver(equation="burgers", viscosity=0.05, x=[-2,2], initial="1/(1+exp((x)/0.1))", left="1", right="0", t_end=1, nx=400, exact="1/(1+exp((x-0.5*t)/0.1))")', (s) => assert.ok(s.max_error < 2e-2, String(s.max_error)));
hard('pde: Laplace with harmonic boundary data', 'pde_solver(equation="laplace", bottom="x^2", top="x^2-1", left="-y^2", right="1-y^2", exact="x^2-y^2")', (s) => assert.ok(s.max_error < 1e-9, String(s.max_error)));
hard('pde: Poisson, second order', 'pde_solver(equation="poisson", source="-2*pi^2*sin(pi*x)*sin(pi*y)", exact="sin(pi*x)*sin(pi*y)")', (s) => { assert.ok(s.max_error < 1e-3); rel(s.observed_order, 2, 0.05); });

const G = 'a=[12.1,11.8,12.6,13.0,12.2,11.9,12.8,12.4]\nb=[11.2,11.5,10.9,11.8,11.1,11.6,11.0]\nc=[12.9,13.4,13.1,12.7,13.6,13.2]\n';
const st = (name: string, call: string, statistic: number | null, p: number, body?: (s: Any) => void) => hard(`statistics: ${name}`, `advanced_statistics(${call})`, (s) => { if (statistic !== null) rel(s.statistic, statistic, 1e-9, 'statistic'); assert.ok(Math.abs(s.p_value - p) <= 1e-6 * p, `p ${s.p_value} vs ${p}`); body?.(s); }, G);
st('Welch t-test', 'test="ttest", groups=[a, b]', 5.313638687148479, 0.00014476983497150345, (s) => rel(s.df, 12.885928089067347, 1e-9));
st('paired t-test', 'test="ttest", groups=[[12.1,11.8,12.6,13.0,12.2,11.9,12.8], b], paired=true', 4.601612156308495, 0.003685772138471277);
st('one-sample t-test', 'test="ttest", data=a, mu=12', 2.3150323971815263, 0.05378657359982974);
st('ANOVA', 'test="anova", groups=[a, b, c]', 40.573432579444585, 2.142602766947311e-7);
st('chi-square independence', 'test="chisquare", data=[[20,15,25],[30,25,10]]', 10.74576465201465, 0.004640735900808558);
st('chi-square goodness of fit', 'test="chisquare", data=[18,22,30,30]', 4.32, 0.22891886433610517);
hard('statistics: multiple regression', 'advanced_statistics(test="regression", x=[[1,2],[2,1],[3,5],[4,4],[5,7],[6,5],[7,9],[8,8]], y=[3.1,4.0,8.2,8.9,12.5,12.0,16.8,16.9])', (s) => {
  [0.43284855, 1.27587763, 0.80501505].forEach((v, i) => rel(s.coefficients[i], v, 1e-7)); [0.16109842, 0.06709304, 0.05869686].forEach((v, i) => rel(s.std_errors[i], v, 1e-6));
});
hard('statistics: correlation', 'advanced_statistics(test="correlation", data=[[1,3.1],[2,4.0],[3,8.2],[4,8.9],[5,12.5],[6,12.0],[7,16.8],[8,16.9]])', (s) => { rel(s.pearson[0][1], 0.9791596939449627, 1e-10); rel(s.spearman[0][1], 0.9761904761904763, 1e-10); });
hard('statistics: describe, logistic, PCA, Mann-Whitney', 'advanced_statistics(test="mann_whitney", groups=[[1,5,7,9,11],[2,3,4,6,8]])', (s) => {
  assert.ok(Math.abs(s.p_value - 0.4206349206349207) < 1e-8, String(s.p_value));
  rel(sol('sol = advanced_statistics(test="describe", data=[2,4,4,4,5,5,7,9,30])').median, 5, 1e-12);
  const logistic = sol('sol = advanced_statistics(test="logistic", x=[1,2,3,4,5,6,7,8,9,10], y=[0,0,0,1,0,1,0,1,1,1])'); rel(logistic.coefficients[0] / logistic.coefficients[1], -5.5, 1e-8);
  const pca = sol('sol = advanced_statistics(test="pca", data=[[1,2,1],[2,4,0],[3,6,1],[4,8,0],[5,10,1]])'); rel(pca.eigenvalues.reduce((a: number, b: number) => a + b, 0), 3, 1e-10); assert.ok(pca.explained[0] > 0.66);
});

check('new numerical topics: files, export and errors', () => {
  files.push({ id: 'st', name: 's.csv', type: 'file', path: 's.csv', content: 'g1,g2\n1,4\n2,6\n3,5\n4,9\n' } as unknown as FileNode);
  const summary = run('sol = advanced_statistics(test="anova", file="s.csv", export=true)\ncsv(sol)\njson(sol)');
  const failed = summary.results.find((r) => r.status === 'error'); assert.ok(!failed, failed?.error);
  const error = (src: string) => run(src).results.find((r) => r.status === 'error')?.error ?? '';
  assert.match(error('ode_solver(equations="y\' = y^2", initial=[1], t=[0,2])'), /blows up|steps/);
  assert.match(error('optimization(function="x", variables=[x], constraints=["x>=1","x<=0"])'), /infeasible/);
  assert.match(error('optimization(function="x", variables=[x], maximize=true, constraints=["x>=0"])'), /unbounded/);
  assert.match(error('pde_solver(equation="heat", initial="sin(pi*x)", t_end=1, method="explicit", nx=100, nt=100)'), /unstable/);
  assert.match(error('monte_carlo_simulation(distributions=["x = cauchy(0,1)"], function="x")'), /Distributions/);
  assert.match(error('advanced_statistics(test="logistic", x=[1,2,3,4], y=[0,0,1,1])'), /separated/);
});

check('new topics read files and export', () => {
  files.push({ id: 'mat', name: 'a.csv', type: 'file', path: 'a.csv', content: 'name,x,y\nr1,2,1\nr2,1,2\n' } as unknown as FileNode);
  const summary = run('sol = eigen_decomposition(file="a.csv", export=true)\ncsv(sol)\njson(sol)\nt = matrix_decomposition(fileURL="https://x.test/m.csv")', { remoteFiles: { 'https://x.test/m.csv': 'a,b\n1,2\n3,4\n' } });
  const bad = summary.results.find((r) => r.status === 'error');
  assert.ok(!bad, bad?.error);
  assert.deepEqual((summary.scope.sol as Any).eigenvalues, ['3', '1']);
  assert.ok((summary.exports ?? []).some((e) => e.name === 'sol.json'));
});
check('new topics report clear errors', () => {
  const error = (src: string) => run(src).results.find((r) => r.status === 'error')?.error ?? '';
  assert.match(error('eigen_decomposition([[1,2,3],[4,5,6]])'), /square/);
  assert.match(error('laplace_transform(function="1/t")'), /supported/);
  assert.match(error('laplace_transform(ode="y*y\' = 1")'), /linear/);
  assert.match(error('fourier_transform(function="t")'), /decay/);
  assert.match(error('matrix_decomposition([[1,2],[3]])'), /same length/);
});

check('constrained cubic objective does not run away', () => {
  const r = run('sol = optimization(function="x*y*z", variables=[x, y, z], maximize=true, start=[10,10,10], constraints=["x + 2*y + 2*z <= 72", "x >= 0", "y >= 0", "z >= 0"])');
  assert.ok(Math.abs((r.scope.sol as Any).value - 3456) < 1e-3, String((r.scope.sol as Any).value));
});

console.log(failures ? `${failures} FAILED` : 'topics: all checks passed');
process.exit(failures ? 1 : 0);
