import assert from 'node:assert/strict';
import { simulate, analyze, tCritical, pTwoSided } from '../src/engine/statsLab';
import { totalDerivative, differenceErrors, propagate } from '../src/engine/calcLab';
import { solve1d, solveLaplace2d, laplaceSymbolic, transforms } from '../src/engine/pdeLab';
import { regress, analyzeComplex } from '../src/engine/lastLab';
import { parseMatrix, eigenView, svdView, odeView, optimize } from '../src/engine/mathLab';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const e = eigenView(parseMatrix('2 1; 1 2'));
const values = (e.eigenvalues as number[]).slice().sort((a, b) => a - b);
near(values[0], 1); near(values[1], 3);
e.residuals.forEach((r) => near(r, 0));
const s = svdView([[3, 0], [0, 4]], 1);
near(s.singular_values[0], 4); near(s.singular_values[1], 3); near(s.error, 3); near(s.residual, 0);
assert.throws(() => parseMatrix('1 2; 3'), /equal length/);
assert.ok(eigenView([[0, -1], [1, 0]]).warnings.includes('complex eigenvalues'));
const o = odeView('y', '1', 1, 0.01, 'rk4', 'exp(x)');
assert.ok(o.maxError! < 1e-8);
const sys = odeView('y2\n-y1', '0, 1', Math.PI / 2, 0.01, 'rk4');
near(sys.y[sys.y.length - 1][0], 1);
for (const m of ['gradient', 'newton', 'bfgs', 'nelder-mead'] as const) {
  const r = optimize('(x-1)^2 + (y+2)^2', 'x, y', '0, 0', m);
  assert.ok(Math.abs(r.point[0] - 1) < 1e-4 && Math.abs(r.point[1] + 2) < 1e-4, m);
}
assert.ok(Math.abs(optimize('-(x-3)^2', 'x', '0', 'bfgs', true).point[0] - 3) < 1e-4);
const mc = simulate('x^2', 'uniform', 0, 1, 50000, 7);
assert.ok(Math.abs(mc.estimate - 1 / 3) < 0.01);
assert.equal(mc.estimate, simulate('x^2', 'uniform', 0, 1, 50000, 7).estimate);
for (const [d, a, b, mean] of [['normal', 5, 2, 5], ['exponential', 2, 0, 0.5], ['bernoulli', 0.3, 0, 0.3], ['poisson', 4, 0, 4]] as const)
  assert.ok(Math.abs(simulate('x', d, a, b, 50000, 3).estimate - mean) < 0.05, d);
assert.ok(Math.abs(tCritical(4) - 2.776445) < 1e-5);
assert.ok(Math.abs(pTwoSided(2.228139, 10) - 0.05) < 1e-5);
const st = analyze('1 2 3 4 5', '3 5 7 9 11', 3);
near(st.regression!.slope, 2); near(st.regression!.intercept, 1); near(st.oneSample.p, 1);
const td = totalDerivative('x^2 + y', 'x = s*t\ny = sin(t)', 't', 's = 2; t = 1');
near(td.numeric!, 8 + Math.cos(1));
near(totalDerivative('u', 'u = v^2; v = 3*t', 't', 't = 1').numeric!, 18);
assert.throws(() => totalDerivative('a', 'a = b; b = a', 't'), /Circular/);
const de = differenceErrors('sin(x)', 1);
assert.ok(de.rows[3].central < de.rows[3].forward);
near(propagate('x*y', 'x = 2 +- 0.1\ny = 5 +- 0.2').uncertainty, Math.hypot(0.5, 0.4));
const heat = solve1d('heat', 'sin(pi*x)', 1, 1, 0.1, 20, 100);
assert.ok(Math.abs(heat.snapshots.at(-1)!.u[10] - Math.exp(-(Math.PI ** 2) * 0.1)) < 0.005);
const wave = solve1d('wave', 'sin(pi*x)', 1, 1, 1, 50, 100);
assert.ok(Math.abs(wave.snapshots.at(-1)!.u[25] + 1) < 0.01);
assert.throws(() => solve1d('heat', 'x', 1, 1, 1, 20, 10), /Unstable/);
const lap = solveLaplace2d(100, 0, 0, 0);
assert.ok(lap.converged && Math.abs(lap.grid[12][12] - 25) < 0.1);
assert.deepEqual(laplaceSymbolic('exp(-2*t)'), { F: '1/(s+2)', region: 'Re(s) > -2' });
assert.deepEqual(laplaceSymbolic('1 + exp(-2*t)'), { F: '1/s + 1/(s+2)', region: 'Re(s) > 0' });
assert.equal(laplaceSymbolic('t^2')!.F, '1*2/s^3');
assert.equal(laplaceSymbolic('tan(t)'), null);
near(transforms('sin(2*t)', 256, 2 * Math.PI, 1).peakFrequency, 2 / (2 * Math.PI));
const data = Array.from({ length: 30 }, (_, i) => `${i + 1}, ${3 * (i + 1) ** 2 + 2}`).join('\n');
for (const series of [false, true]) {
  const out = regress(data, 1, series);
  assert.ok(out.candidates[0].rmse < 1e-6 && out.candidates[0].formula.includes('(x1)^2'), out.candidates[0].formula);
  assert.equal(new Set(out.candidates.map((q) => q.formula)).size, out.candidates.length);
}
// a nested structure, not available in a fixed term list
const bell = Array.from({ length: 30 }, (_, i) => { const x = i / 10 - 1.5; return `${x}, ${2 * Math.exp(-x * x) + 1}`; }).join('\n');
const nested = regress(bell, 1).candidates[0];
assert.ok(nested.rmse < 1e-8 && nested.formula.includes('exp(-((x1)^2))'), nested.formula);
// changing only test targets must not change which equations are chosen
const base = regress(data, 5);
const changed = data.split('\n').map((l, i) => (base.testRows.includes(i) ? `${i + 1}, 0` : l)).join('\n');
assert.deepEqual(regress(changed, 5).candidates.map((q) => q.formula), base.candidates.map((q) => q.formula));
const c = analyzeComplex('1/(z^2+1)', 0, 1, 1);
assert.equal(c.theorem!.inside.length, 1);
near(c.theorem!.inside[0].residue.im, -0.5);
assert.ok(c.theorem!.difference < 1e-8);
near(analyzeComplex('1/z^2', 0, 0, 1).theorem!.inside[0].residue.re, 0);
assert.throws(() => analyzeComplex('1/(z-1)', 0, 0, 1), /contour/);
assert.ok(analyzeComplex('z^2', 1, 1, 1).point!.cauchyRiemann.satisfied);
assert.ok(!analyzeComplex('conj(z)', 1, 1, 1).point!.cauchyRiemann.satisfied);
console.log('math lab: all checks passed');
