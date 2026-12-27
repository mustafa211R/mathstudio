import assert from 'node:assert/strict';
import { evaluateWorksheet } from '../src/engine/evaluate';
import { toMs } from '../src/engine/toMs';

const run = (src: string): any[] => (evaluateWorksheet(src, {} as any) as any).results;
const r = run("f(x) = x^3 + 2*x^2 - 1\nf'(x)\nf''(x)\nf'''(x)\nf'(2)\nf''(1) + 1\ny' = 3*x^2\ng'(x)\ng(x) = f'(x)\ng'(x)");
for (const x of r) console.log(x.line, x.inputLatex ?? '', '->', x.text ?? x.error ?? x.kind);
const at = (line: number) => r.find(x => x.line === line);
const same = (a: string, b: string) => assert.equal(a.replace(/[\s*]/g, ''), b.replace(/[\s*]/g, ''));
same(at(2).text, '3x^2 + 4x'); same(at(3).text, '6x + 4'); same(at(4).text, '6'); same(at(5).text, '20');
assert.match(String(at(6).text), /11/);
assert.notEqual(at(7).status, 'error'); assert.equal(at(8).status, 'error');
same(at(10).text, '6x + 4');
assert.equal(toMs("f ^ { \\prime } ( x ) = 2 x").ms.startsWith("f'("), true);
// primes inside quoted equations belong to the topic function, not to the f'(x) notation
const q = run(`a = ode_solver(equations="y'' = -y + 0*y'", initial=[1, 0], t=[0, 1])
b = laplace_transform(ode="y'' + 2*y' + y = 0", initial=[1, 0])
p(x) = x^2
p'(3)`);
for (const x of q) assert.notEqual(x.status, 'error', x.error);
assert.equal(String(q.at(-1).text), '6');
const extra = run(`f(x) = x^2 // square
f'(3)
o = ode_solver(equations=y' = -2*y, initial=[1], t=[0, 1])
s = advanced_statistics(test="describe", data=[f'(1), 2, 3])`);
for (const x of extra) assert.notEqual(x.status, 'error', x.error);
assert.equal(String(extra[1].text), '6');
// name' = expression means: differentiate the expression (order = number of primes)
const cases: [string, string][] = [
  ["f'(x) = x^2", '2x'], ["w'(x) = x^3", '3x^2'], ["y' = 3*x^2", '6x'], ["g''(t) = t^4", '12t^2'],
  ["h'''(x) = x^5", '60x^2'], ["q''''(x) = x^5", '120x'], ["v' = t^2", '2t'], ["f(x) = x^3 + 2*x\nf'(x) = x^3 + 2*x", '3x^2+2'],
  ["f'(x) = x^2\nf'(3)", '6'], ["f'(x) = x^4\nf''(x)", '12x^2'], ["a = 5\nf'(x) = a*x^2", '2ax'],
  ["f(x) = x^2\nf'(x) = 14", 'x=7'], ["x + 2 = 5", 'x=3'], ["f(x) = x^2\ng(x) = f'(x)\ng(4)", '8'], ["diff(x^3, x)", '3x^2'],
];
for (const [src, want] of cases) {
  const x = run(src).at(-1);
  console.log(JSON.stringify(src), '->', x.status, x.text ?? x.error);
  assert.equal(String(x.text).replace(/[\s*]/g, ''), want, src);
}
for (const src of ["dsolve(y' + y = 0, y, x)", "y'(t) = -2*y", "f'(x) = sin(x)", "A = [1,2;3,4]\nB = A'"]) {
  const x = run(src).at(-1);
  console.log('conflict check', JSON.stringify(src), '->', x.status, x.text ?? x.error);
}
// Leibniz, Newton and equations that contain the unknown
for (const src of ["dy/dx = x^3 + 2*x", "d^2y/dx^2 = 6*x", "y' + 2*y = x", "y' + 2y = x", "dy/dx = 3*y", "y' = -2*y", "y'(t) = -2*y",
  "y'' + y = 0", "x_dot = -2*x", "m = 1\nc = 3\nk = 2\nm*x_ddot + c*x_dot + k*x = 0", "dy/dx = k*y",
  "y(x) = x^3\ndy/dx", "y(x) = x^3\nd^2y/dx^2", "x(t) = t^4\nx_dot", "x(t) = t^4\nx_ddot", "x_dot = 5", "dy = 4\ndx = 2\ndy/dx"]) {
  const x = run(src).at(-1);
  console.log(JSON.stringify(src), '->', x.status, x.text ?? x.error);
}
for (const [src, want] of [
  ["y' + 2*y = x", /C_1/], ["y' + 2y = x", /C_1/], ["y'' + y = 0", /cos/], ["d^2y/dx^2 = 6*x", /x\^3.*C_2/], ["dy/dx = 3*y", /C_1/],
  ["x_dot = -2*x", /C_1/], ["y(x) = x^3\nd^2y/dx^2", /^6 \* x$/], ["x(t) = t^4\nx_ddot", /12/],
] as [string, RegExp][]) {
  const x = run(src).at(-1);
  assert.equal(x.status, 'ok', src + ': ' + x.error);
  assert.match(String(x.text), want, src);
}
console.log('prime notation tests passed');
