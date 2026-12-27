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
console.log('prime notation tests passed');
