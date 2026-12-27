/** npm run test:advanced-math */
import assert from 'node:assert/strict';
import { ADVANCED_MATH_FUNCTIONS as M, buildTotalDerivativeReport } from '../src/engine/advancedMath';
import { evaluateWorksheet } from '../src/engine/evaluate';
import { buildDetailedSolutionInsertion } from '../src/engine/solutionInsertion';
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} != ${b}`);

const e = M.eigen_analysis([[2, 1], [1, 2]]);
assert.deepEqual(e.characteristic_polynomial, [1, -4, 3]);
assert.deepEqual((e.eigenvalues as number[]).map((v) => Math.round(v * 1e9) / 1e9).sort(), [1, 3]);
assert.ok(e.residuals.every((r) => r < 1e-9));
for (const A of [[[3, 0], [0, 2], [0, 0]], [[1, 2, 3], [4, 5, 6]], [[1, 2], [2, 4]], [[0, 0], [0, 0]]]) assert.ok(M.svd_analysis(A).residual < 1e-9);
assert.equal(M.svd_analysis([[1, 2], [2, 4]]).rank, 1);
near(M.low_rank([[3, 0], [0, 2]], 1).error_frobenius, 2);
const td = M.total_derivative('x^2 * y', 't', 'x = cos(t); y = sin(t)', 1) as { value: number };
near(td.value, -2 * Math.cos(1) * Math.sin(1) ** 2 + Math.cos(1) ** 3);
near(M.ode_solve('y', 0, 1, 1, 0.01, 'rk4').final, Math.E);
near(M.ode_solve('y', 0, 1, 1, 0.1, 'rk45', 1e-9).final, Math.E);
near(M.ode_solve('y', 0, 1, 1, 0.5, 'euler').final, 2.25);
near(M.ode_solve('y', 0, 1, 1, 0.5, 'heun').final, 1.625 ** 2);
assert.throws(() => M.ode_solve('y^2', 0, 1, 3, 0.1), /blew up|finite/);
const min = M.minimize('(x-2)^2 + 3*(y+1)^2', 'x, y', [0, 0]);
assert.ok(min.converged); near(min.point[0], 2); near(min.point[1], -1);
const mc = M.monte_carlo('x^2 + y^2 <= 1', 'x, y', [-1, -1], [1, 1], 50000, 3);
near(mc.integral_estimate, Math.PI, 0.05);
assert.equal(M.monte_carlo('x', 'x', [0], [1], 100, 5).mean, M.monte_carlo('x', 'x', [0], [1], 100, 5).mean);
assert.equal(typeof M.error_analysis(0.1, 0).relative, 'string');


// MS worksheet integration: named parameters, source-definition retention, and json() rendering.
const totalDerivativeWorksheet = evaluateWorksheet(`t = 0
x = 3*t^2
y = sin(t)
z = exp(2^t)
f = (x^2 + 4*y*ln(z))
sol = total_derivative(function=f, variables=[x, y, z], differentiate_with_respect_to=t)
json(sol)`, { angleMode: 'rad', precision: 12, numberFormat: 'auto', unitSystem: 'SI', fileId: 'total-derivative', filePath: 'total-derivative.ms', workspaceFiles: [] } as never);
assert.ok(totalDerivativeWorksheet.results.every((r) => r.status === 'ok'), totalDerivativeWorksheet.results.map((r) => r.error).join(' | '));
const totalReport = totalDerivativeWorksheet.scope.sol as { type: string; value?: number; dependencies: unknown[]; chain_rule: string; steps: Array<{ ruleId: string; beforeLatex: string; subSteps?: Array<{ children?: unknown[] }> }> };
assert.equal(totalReport.type, 'ms.total-derivative');
near(totalReport.value!, 4, 1e-10); // exp(2^0) = e, so only the y contribution remains.
assert.equal(totalReport.dependencies.length, 3);
assert.ok(totalReport.steps.some((step) => step.ruleId === 'total-derivative-chain-rule'));
const renderedJson = totalDerivativeWorksheet.results.at(-1)!;
assert.equal(renderedJson.status, 'ok');
assert.match(renderedJson.text ?? '', /Total differentiation/);
assert.ok(renderedJson.steps?.some((step) => step.ruleId === 'total-derivative-chain-rule'));
assert.match(totalReport.chain_rule, /ln\(/);
assert.match(totalReport.steps[0].beforeLatex, /\\ln/);
assert.equal(totalReport.steps.find((step) => step.ruleId === 'total-derivative-chain-rule')?.subSteps?.[0]?.children?.length, 2);
const insertedDetailedSolution = buildDetailedSolutionInsertion(renderedJson, 'en');
assert.match(insertedDetailedSolution, /\/\/ In-depth solution for line/);
assert.match(insertedDetailedSolution, /\/\/ Step 1:/);
assert.ok(insertedDetailedSolution.includes('∂'), 'partial-derivative symbols should remain mathematical symbols');
assert.ok(insertedDetailedSolution.split('\n').some((line) => line.trim() && !line.trim().startsWith('//')), 'math formulas should be inserted as ordinary worksheet lines');

// The short positional form remains supported as well.
const positionalWorksheet = evaluateWorksheet(`t = 0
x = 3*t^2
y = sin(t)
z = exp(2^t)
f = x^2 + 4*y*ln(z)
sol = total_derivative(f, [x, y, z], t)`, { angleMode: 'rad', precision: 12, numberFormat: 'auto', unitSystem: 'SI', fileId: 'total-derivative-positional', filePath: 'total-derivative-positional.ms', workspaceFiles: [] } as never);
assert.ok(positionalWorksheet.results.every((r) => r.status === 'ok'), positionalWorksheet.results.map((r) => r.error).join(' | '));
near((positionalWorksheet.scope.sol as { value: number }).value, 4, 1e-10);

// Difficult case 1: nested elementary functions; compare symbolic chain rule with a central finite difference.
const hardOne = buildTotalDerivativeReport('exp(x*y)*ln(z) + sin(x^2 + z)', [
  { name: 'x', expression: 't^3 + sin(t)' },
  { name: 'y', expression: 'exp(-t^2)' },
  { name: 'z', expression: '1 + t^4' },
], 't', 0.7);
const hardOneFunction = (t: number) => {
  const x = t ** 3 + Math.sin(t), y = Math.exp(-(t ** 2)), z = 1 + t ** 4;
  return Math.exp(x * y) * Math.log(z) + Math.sin(x ** 2 + z);
};
const h = 1e-5;
near(hardOne.value!, (hardOneFunction(0.7 + h) - hardOneFunction(0.7 - h)) / (2 * h), 2e-5);
assert.ok(hardOne.trace_tree[0].children?.length === 3);

// Difficult case 2: nested dependency graph (v depends on u) and mixed exp/log/trigonometric terms.
const hardTwo = buildTotalDerivativeReport('u^2*exp(v) + cos(u*v)', [
  { name: 'u', expression: 'exp(t) + t^2' },
  { name: 'v', expression: 'sin(u)*ln(1+t^2)' },
], 't', 0.35);
const hardTwoFunction = (t: number) => {
  const u = Math.exp(t) + t ** 2;
  const v = Math.sin(u) * Math.log(1 + t ** 2);
  return u ** 2 * Math.exp(v) + Math.cos(u * v);
};
near(hardTwo.value!, (hardTwoFunction(0.35 + h) - hardTwoFunction(0.35 - h)) / (2 * h), 3e-5);

// Difficult case 3: an explicit t term in f in addition to dependent-variable terms.
const hardThree = buildTotalDerivativeReport('t^2 + x^2*y', [
  { name: 'x', expression: 'sin(t^2)' },
  { name: 'y', expression: 'ln(t + 2)' },
], 't', 0.8);
const hardThreeFunction = (t: number) => t ** 2 + Math.sin(t ** 2) ** 2 * Math.log(t + 2);
near(hardThree.value!, (hardThreeFunction(0.8 + h) - hardThreeFunction(0.8 - h)) / (2 * h), 2e-5);
assert.notEqual(hardThree.direct_partial_derivative, '0');
assert.throws(() => buildTotalDerivativeReport('x+y', [
  { name: 'x', expression: 'y + t' }, { name: 'y', expression: 'x - t' },
], 't', 1), /Circular dependency/);

const x = [1, 2, -1, 0.5, 3];
const X = M.dft(x);
M.idft(X.re, X.im).forEach((v, i) => near(v, x[i]));
near(M.laplace_numeric('exp(-t)', 2), 1 / 3); near(M.laplace_numeric('sin(t)', 1), 0.5);
const ms = evaluateWorksheet('A = [2 1; 1 2]\nr = eigen_analysis(A)\nr.characteristic_polynomial\ns = ode_solve("y", 0, 1, 1, 0.1)\ns.steps', { angleMode: 'deg', precision: 10, numberFormat: 'auto', unitSystem: 'SI', fileId: 'm', filePath: 'm.ms', workspaceFiles: [] } as never);
assert.ok(ms.results.every((r) => r.status === 'ok'), ms.results.map((r) => r.error).join(' '));
assert.equal(ms.results.at(-1)!.text, '10');
console.log('advanced math: all checks passed');
