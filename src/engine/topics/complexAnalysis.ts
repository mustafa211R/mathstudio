/**
 * Topic 3 — Complex analysis of f(z): real/imaginary parts, Cauchy–Riemann, derivative,
 * zeros and singularities (classified), residues, contour integrals, Laurent series and graphs.
 * Symbolic parts are exact; roots, residues and integrals are numerical (and cross-checked).
 */
import { all, create, parse, derivative, simplify, type MathNode } from 'mathjs';
import type { Args } from './args';
import { asBool, unquote } from './args';
import { stepList, tex, type ChartSpec, type MsReport, type TopicContext } from './report';

const math = create(all, {});
type C = { re: number; im: number };
type Any = any;
const c = (re: number, im = 0): C => ({ re, im });
const add = (a: C, b: C) => c(a.re + b.re, a.im + b.im);
const sub = (a: C, b: C) => c(a.re - b.re, a.im - b.im);
const mul = (a: C, b: C) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a: C, b: C) => { const d = b.re * b.re + b.im * b.im; return c((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
const abs = (a: C) => Math.hypot(a.re, a.im);
const polar = (r: number, t: number) => c(r * Math.cos(t), r * Math.sin(t));
const finite = (a: C) => Number.isFinite(a.re) && Number.isFinite(a.im);

export function compileComplex(source: string, variable: string): (z: C) => C {
  const code = parse(source.replace(/\bln\s*\(/g, 'log(')).compile();
  return (z) => {
    try {
      const v = code.evaluate({ [variable]: math.complex(z.re, z.im) }) as Any;
      if (typeof v === 'number') return c(v, 0);
      return v && typeof v.re === 'number' ? c(v.re, v.im) : c(NaN, NaN);
    } catch { return c(NaN, NaN); }
  };
}

/** Readable numbers: recognises small fractions and fractions of π. */
export function niceReal(v: number): string {
  if (Math.abs(v) < 1e-9) return '0';
  for (const [unit, label] of [[1, ''], [Math.PI, 'pi']] as Array<[number, string]>) {
    for (const d of [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32, 64, 120, 720]) {
      const n = Math.round((v / unit) * d);
      if (n !== 0 && Math.abs(v - (n * unit) / d) < 1e-9 * Math.max(1, Math.abs(v))) {
        const top = label ? (Math.abs(n) === 1 ? `${n < 0 ? '-' : ''}pi` : `${n}*pi`) : String(n);
        return d === 1 ? top : `${top}/${d}`;
      }
    }
  }
  return String(Number(v.toPrecision(8)));
}
export function niceComplex(z: C): string {
  const re = niceReal(z.re), im = niceReal(z.im);
  if (im === '0') return re;
  const mag = im.replace(/^-/, '');
  const imag = mag === '1' ? 'i' : `${mag}*i`;
  if (re === '0') return `${im.startsWith('-') ? '-' : ''}${imag}`;
  return `${re} ${im.startsWith('-') ? '-' : '+'} ${imag}`;
}
const snapRoot = (z: C, g: (z: C) => C): C => {
  const snap = (v: number) => { for (const unit of [1, Math.PI, Math.SQRT1_2]) for (const d of [1, 2, 3, 4, 6, 12]) { const s = (Math.round((v / unit) * d) * unit) / d; if (Math.abs(v - s) < 1e-5) return s; } return v; };
  const s = c(snap(z.re), snap(z.im));
  const a = abs(g(s)), b = abs(g(z));
  return !Number.isFinite(a) || a <= b + 1e-12 ? s : z;
};

/** Newton iteration from a grid of starting points. */
function findRoots(g: (z: C) => C, region: [number, number, number, number]): C[] {
  const [x0, x1, y0, y1] = region;
  const roots: C[] = [];
  const N = 17;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    let z = c(x0 + ((x1 - x0) * (i + 0.137)) / N, y0 + ((y1 - y0) * (j + 0.291)) / N);
    let ok = false;
    for (let k = 0; k < 80; k++) {
      const v = g(z);
      if (!finite(v)) break;
      if (abs(v) === 0) { ok = true; break; }
      const h = 1e-6 * Math.max(1e-3, abs(z));
      const d = div(sub(g(add(z, c(h))), g(sub(z, c(h)))), c(2 * h));
      if (!finite(d) || abs(d) === 0) break;
      const step = div(v, d);
      z = sub(z, step);
      if (abs(step) < 1e-9 * Math.max(1, abs(z))) { ok = true; break; }
      if (abs(z) > 1e4) break;
    }
    if (!ok) continue;
    z = snapRoot(z, g);
    if (z.re < x0 - 1e-9 || z.re > x1 + 1e-9 || z.im < y0 - 1e-9 || z.im > y1 + 1e-9) continue;
    if (!(abs(g(z)) < 1e-6) && finite(g(z))) continue;
    if (!roots.some((r) => abs(sub(r, z)) < 1e-3)) roots.push(z);
    if (roots.length > 40) return roots;
  }
  return roots;
}

/** Subexpressions whose zeros can make f singular. */
function singularSources(node: MathNode): Array<{ expr: string; branch: boolean }> {
  const out: Array<{ expr: string; branch: boolean }> = [];
  node.traverse((n: Any) => {
    const push = (e: MathNode | string, branch = false) => { const expr = String(e); if (parse(expr).filter((m: Any) => m.isSymbolNode && !['i', 'e', 'pi', 'log'].includes(m.name)).length && !out.some((o) => o.expr === expr && o.branch === branch)) out.push({ expr, branch }); };
    if (n.type === 'OperatorNode' && n.fn === 'divide') push(n.args[1]);
    if (n.type === 'OperatorNode' && n.fn === 'pow') {
      let exponent: number | null = null;
      try { exponent = Number(n.args[1].compile().evaluate()); } catch { /* depends on z */ }
      if (exponent !== null && exponent < 0 && Number.isInteger(exponent)) push(n.args[0]);
      if (exponent !== null && !Number.isInteger(exponent)) push(n.args[0], true);
    }
    if (n.type === 'FunctionNode') {
      const a = n.args[0];
      if (n.fn.name === 'log' || n.fn.name === 'sqrt' || n.fn.name === 'nthRoot') push(a, true);
      if (n.fn.name === 'tan' || n.fn.name === 'sec') push(`cos(${a})`);
      if (n.fn.name === 'cot' || n.fn.name === 'csc') push(`sin(${a})`);
      if (n.fn.name === 'tanh' || n.fn.name === 'sech') push(`cosh(${a})`);
      if (n.fn.name === 'coth' || n.fn.name === 'csch') push(`sinh(${a})`);
    }
  });
  return out;
}

/** Laurent coefficients c_n around a, from samples on a circle (trapezoidal rule, spectrally accurate). */
function laurent(f: (z: C) => C, a: C, r: number, from: number, to: number, N = 1024) {
  const samples = Array.from({ length: N }, (_, k) => f(add(a, polar(r, (2 * Math.PI * (k + 0.5)) / N))));
  const scale = Math.max(...samples.map((v) => (finite(v) ? abs(v) : 0)));
  const coefficients = new Map<number, C>();
  for (let n = from; n <= to; n++) {
    let s = c(0);
    for (let k = 0; k < N; k++) s = add(s, mul(samples[k], polar(r ** -n, (-n * 2 * Math.PI * (k + 0.5)) / N)));
    coefficients.set(n, c(s.re / N, s.im / N));
  }
  return { coefficients, scale, finite: samples.every(finite) };
}

function contourIntegral(f: (z: C) => C, center: C, r: number, N = 4096) {
  let total = c(0), maxJump = 0, turns = 0, previous: C | null = null, maxAbs = 0;
  const first = f(add(center, c(r)));
  for (let k = 0; k <= N; k++) {
    const t = (2 * Math.PI * k) / N;
    const v = k === N ? first : f(add(center, polar(r, t)));
    if (!finite(v)) throw new Error('The function is not finite on the contour: a singularity lies on it. Change contour_radius or contour_center.');
    maxAbs = Math.max(maxAbs, abs(v));
    if (previous) {
      maxJump = Math.max(maxJump, abs(sub(v, previous)));
      turns += Math.atan2(v.im * previous.re - v.re * previous.im, v.re * previous.re + v.im * previous.im);
    }
    if (k < N) total = add(total, mul(v, mul(c(0, 1), polar(r, t))));
    previous = v;
  }
  return { value: c((total.re * 2 * Math.PI) / N, (total.im * 2 * Math.PI) / N), winding: turns / (2 * Math.PI), jump: maxJump > 0.05 * Math.max(1, maxAbs) };
}

/** Exact u(x,y), v(x,y) for f(x + iy). */
export function splitParts(node: MathNode, variable: string): [string, string] | null {
  const w = (s: string) => `(${s})`;
  const times = (a: [string, string], b: [string, string]): [string, string] => [`${w(a[0])}*${w(b[0])} - ${w(a[1])}*${w(b[1])}`, `${w(a[0])}*${w(b[1])} + ${w(a[1])}*${w(b[0])}`];
  const over = (a: [string, string], b: [string, string]): [string, string] => { const d = `(${w(b[0])}^2 + ${w(b[1])}^2)`; return [`(${w(a[0])}*${w(b[0])} + ${w(a[1])}*${w(b[1])}) / ${d}`, `(${w(a[1])}*${w(b[0])} - ${w(a[0])}*${w(b[1])}) / ${d}`]; };
  const exp = ([a, b]: [string, string]): [string, string] => [`exp(${a})*cos(${b})`, `exp(${a})*sin(${b})`];
  const ln = ([a, b]: [string, string]): [string, string] => [`log(sqrt(${w(a)}^2 + ${w(b)}^2))`, `atan2(${b}, ${a})`];
  const walk = (n: Any): [string, string] => {
    if (n.type === 'ParenthesisNode') return walk(n.content);
    if (n.type === 'ConstantNode') return [String(n.value), '0'];
    if (n.type === 'SymbolNode') {
      if (n.name === variable) return ['x', 'y'];
      if (n.name === 'i') return ['0', '1'];
      if (n.name === 'pi' || n.name === 'e') return [n.name, '0'];
      throw new Error('unknown symbol');
    }
    if (n.type === 'OperatorNode') {
      const a = walk(n.args[0]);
      if (n.fn === 'unaryMinus') return [`-${w(a[0])}`, `-${w(a[1])}`];
      if (n.fn === 'unaryPlus') return a;
      if (n.fn === 'pow') {
        if (n.args[0].type === 'SymbolNode' && n.args[0].name === 'e') return exp(walk(n.args[1]));
        const k = n.args[1].type === 'ConstantNode' ? Number(n.args[1].value) : NaN;
        if (Number.isInteger(k) && k >= 0 && k <= 5) { let r: [string, string] = ['1', '0']; for (let j = 0; j < k; j++) r = times(r, a).map((s) => simplify(s).toString()) as [string, string]; return r; }
        return exp(times(walk(n.args[1]), ln(a)));
      }
      const b = walk(n.args[1]);
      if (n.fn === 'add') return [`${w(a[0])} + ${w(b[0])}`, `${w(a[1])} + ${w(b[1])}`];
      if (n.fn === 'subtract') return [`${w(a[0])} - ${w(b[0])}`, `${w(a[1])} - ${w(b[1])}`];
      if (n.fn === 'multiply') return times(a, b);
      if (n.fn === 'divide') return over(a, b);
    }
    if (n.type === 'FunctionNode') {
      const [a, b] = walk(n.args[0]);
      const name = n.fn.name;
      const sin: [string, string] = [`sin(${a})*cosh(${b})`, `cos(${a})*sinh(${b})`];
      const cos: [string, string] = [`cos(${a})*cosh(${b})`, `-sin(${a})*sinh(${b})`];
      const sinh: [string, string] = [`sinh(${a})*cos(${b})`, `cosh(${a})*sin(${b})`];
      const cosh: [string, string] = [`cosh(${a})*cos(${b})`, `sinh(${a})*sin(${b})`];
      if (name === 'exp') return exp([a, b]);
      if (name === 'sin') return sin;
      if (name === 'cos') return cos;
      if (name === 'sinh') return sinh;
      if (name === 'cosh') return cosh;
      if (name === 'tan') return over(sin, cos);
      if (name === 'tanh') return over(sinh, cosh);
      if (name === 'log' && n.args.length === 1) return ln([a, b]);
      if (name === 'sqrt') return exp(times(['0.5', '0'], ln([a, b])));
      if (name === 'conj') return [a, `-${w(b)}`];
      if (name === 're') return [a, '0'];
      if (name === 'im') return [b, '0'];
      if (name === 'abs') return [`sqrt(${w(a)}^2 + ${w(b)}^2)`, '0'];
    }
    throw new Error('unsupported');
  };
  try {
    return walk(node).map((s) => { try { return (s.length < 400 ? simplify(s).toString() : s).replace(/\blog\(/g, 'ln('); } catch { return s; } }) as [string, string];
  } catch { return null; }
}

export const CA_PARAMS = { order: ['function'], named: ['variable', 'at', 'contour_center', 'contour_radius', 'region', 'terms', 'export'] };

export function complexAnalysis(args: Args, ctx: TopicContext): MsReport {
  const raw = args.get('function');
  if (!raw) throw new Error('Syntax: complex_analysis(function=f, at=0, contour_center=0, contour_radius=2)');
  const variable = unquote(args.get('variable') ?? 'z');
  const source = unquote(ctx.sources.get(raw) ?? (typeof ctx.scope[raw] === 'string' ? String(ctx.scope[raw]) : raw)).replace(/\bln\s*\(/g, 'log(');
  let node: MathNode;
  try { node = parse(source); } catch (e) { throw new Error(`Cannot read f(${variable}) = ${source}: ${(e as Error).message}`); }
  const used = node.filter((n: Any, path: string, parent: Any) => n.isSymbolNode && !(parent?.isFunctionNode && path === 'fn')).map((n: Any) => n.name as string);
  const unknown = used.filter((n) => ![variable, 'i', 'e', 'pi'].includes(n));
  if (unknown.length) throw new Error(`f may only use ${variable}, i, e and pi (found ${[...new Set(unknown)].join(', ')}).`);
  if (!used.includes(variable)) throw new Error(`The function does not depend on ${variable}. Define it as text or before the call, e.g. f = 1/(${variable}^2 + 1)`);
  const f = compileComplex(source, variable);

  const constant = (text: string, what: string): C => {
    const v = compileComplex(unquote(text), '__none')(c(0));
    if (!finite(v)) throw new Error(`${what} must be a number such as 0, 1+i or pi/2.`);
    return v;
  };
  const center = constant(args.get('contour_center') ?? '0', 'contour_center');
  const radiusRaw = args.get('contour_radius');
  const radius = radiusRaw ? Number(ctx.evaluate(radiusRaw)) : 2;
  if (!(radius > 0 && radius <= 1000)) throw new Error('contour_radius must be a positive number up to 1000.');
  const span = Math.max(3, radius * 1.3);
  let region: [number, number, number, number] = [center.re - span, center.re + span, center.im - span, center.im + span];
  if (args.get('region')) {
    const list = (ctx.evaluate(args.get('region')!) as Any)?.valueOf?.() as number[];
    if (!Array.isArray(list) || list.length !== 4 || !(list[0] < list[1] && list[2] < list[3])) throw new Error('region must be [xmin, xmax, ymin, ymax].');
    region = list.map(Number) as typeof region;
  }
  const terms = args.get('terms') ? Number(ctx.evaluate(args.get('terms')!)) : 6;
  if (!Number.isInteger(terms) || terms < 1 || terms > 12) throw new Error('terms must be an integer from 1 to 12.');

  const warnings: string[] = [];
  const s = stepList();
  const fTex = ctx.toTex(source.replace(/\blog\(/g, 'ln('));
  const z = variable;

  // 1) real and imaginary parts
  const parts = splitParts(node, variable);
  s.add('Write the function of z = x + iy.', 'كتابة الدالة بدلالة z = x + iy.', `f(${z}) = ${fTex}`, parts ? `f = u(x,y) + i\\,v(x,y)` : tex('u and v are evaluated numerically'),
    parts ? [{ titleEn: 'Real part u(x, y)', titleAr: 'الجزء الحقيقي', latex: `u = ${ctx.toTex(parts[0])}` }, { titleEn: 'Imaginary part v(x, y)', titleAr: 'الجزء التخيلي', latex: `v = ${ctx.toTex(parts[1])}` }] : undefined);

  // 2) Cauchy–Riemann at sample points (numerical partial derivatives)
  const points = [[0.37, 0.53], [-0.71, 0.29], [1.13, -0.83], [-0.47, -1.21], [0.89, 1.07], [-1.31, 0.91]].map(([a, b]) => c(center.re + a * radius * 0.6, center.im + b * radius * 0.6));
  const h = 1e-6;
  let residual = 0, checked = 0;
  const crRows: Array<Array<string | number>> = [];
  for (const p of points) {
    const dx = div(sub(f(add(p, c(h))), f(sub(p, c(h)))), c(2 * h)), dy = div(sub(f(add(p, c(0, h))), f(sub(p, c(0, h)))), c(2 * h));
    if (!finite(dx) || !finite(dy)) continue;
    const r = Math.max(Math.abs(dx.re - dy.im), Math.abs(dy.re + dx.im)) / Math.max(1, abs(dx));
    residual = Math.max(residual, r); checked++;
    crRows.push([niceComplex(c(Number(p.re.toFixed(4)), Number(p.im.toFixed(4)))), Number(dx.re.toPrecision(6)), Number(dy.im.toPrecision(6)), Number(dy.re.toPrecision(6)), Number((-dx.im).toPrecision(6))]);
  }
  const analytic = checked > 0 && residual < 1e-5;
  s.add('Test the Cauchy-Riemann equations.', 'اختبار معادلتي كوشي-ريمان.', `\\frac{\\partial u}{\\partial x} = \\frac{\\partial v}{\\partial y},\\qquad \\frac{\\partial u}{\\partial y} = -\\frac{\\partial v}{\\partial x}`,
    tex(analytic ? `satisfied at ${checked} sample points: f is analytic there` : `not satisfied: f is NOT analytic`));

  // 3) derivative
  let derivativeText = '';
  let valueAt = '';
  const at = args.get('at') === undefined ? null : constant(args.get('at')!, 'at');
  if (analytic) {
    try {
      derivativeText = derivative(node, variable).toString().replace(/\blog\(/g, 'ln(');
      s.add('Differentiate.', 'الاشتقاق.', `f'(${z}) = \\frac{d}{d${z}}\\left(${fTex}\\right)`, `f'(${z}) = ${ctx.toTex(derivativeText)}`);
    } catch { warnings.push('No symbolic derivative is available for one of the functions used.'); }
  }
  if (at) {
    const v = f(at);
    if (finite(v)) {
      valueAt = niceComplex(v);
      const d = derivativeText ? compileComplex(derivativeText, variable)(at) : c(NaN, NaN);
      s.add(`Evaluate at z = ${niceComplex(at)}.`, `التعويض عند z = ${niceComplex(at)}.`, `f(${ctx.toTex(niceComplex(at))}) = ${ctx.toTex(valueAt)}`, finite(d) ? `f'(${ctx.toTex(niceComplex(at))}) = ${ctx.toTex(niceComplex(d))}` : tex('derivative not evaluated here'));
    } else s.add('Evaluate at the point.', 'التعويض عند النقطة.', `f(${ctx.toTex(niceComplex(at))})`, tex('not defined (singular point)'));
  }

  // 4) singularities
  const found: Array<{ z: C; branch: boolean }> = [];
  for (const src of singularSources(node)) {
    for (const root of findRoots(compileComplex(src.expr, variable), region)) {
      const same = found.find((q) => abs(sub(q.z, root)) < 1e-3);
      if (same) same.branch ||= src.branch; else found.push({ z: root, branch: src.branch });
    }
  }
  found.sort((a, b) => a.z.re - b.z.re || a.z.im - b.z.im);
  if (found.length > 24) warnings.push('Too many singularities in the region; only the first 24 are analysed. Narrow region=[...].');
  type Kind = 'pole' | 'essential' | 'branch' | 'removable';
  const singularities = found.slice(0, 24).map(({ z: a, branch }) => {
    const gap = Math.min(1, ...found.filter((q) => q.z !== a).map((q) => abs(sub(q.z, a))));
    const r = Math.min(0.25, gap * 0.45);
    if (branch) return { at: a, type: 'branch' as Kind, order: 0, residue: null as C | null };
    const L = laurent(f, a, r, -14, -1);
    let order = 0;
    for (let k = 1; k <= 14; k++) if (abs(L.coefficients.get(-k)!) * r ** -k > 1e-8 * Math.max(1, L.scale)) order = k;
    const type: Kind = order === 0 ? 'removable' : order > 11 ? 'essential' : 'pole';
    const res = L.coefficients.get(-1)!;
    return { at: a, type, order: type === 'pole' ? order : 0, residue: abs(res) < 1e-9 * Math.max(1, L.scale) ? c(0) : res };
  });
  const kindName = (q: { type: Kind; order: number }) => (q.type === 'pole' ? (q.order === 1 ? 'simple pole' : `pole of order ${q.order}`) : q.type === 'essential' ? 'essential singularity' : q.type === 'branch' ? 'branch point' : 'removable singularity');
  s.add('Locate and classify the singularities (Laurent coefficients on small circles).', 'إيجاد النقاط الشاذة وتصنيفها (معاملات لوران على دوائر صغيرة).',
    tex(`region [${region.map((v) => Number(v.toFixed(2))).join(', ')}]`), tex(singularities.length ? `${singularities.length} singular point(s)` : 'none in the region'),
    singularities.map((q) => ({ titleEn: `z = ${niceComplex(q.at)}: ${kindName(q)}`, titleAr: `z = ${niceComplex(q.at)}`, latex: q.residue ? `\\operatorname{Res}_{${z}=${ctx.toTex(niceComplex(q.at))}} f = ${ctx.toTex(niceComplex(q.residue))}` : tex('no residue at a branch point') })));

  // 5) zeros
  const zeros = findRoots(f, region).filter((q) => finite(f(q)) && abs(f(q)) < 1e-7 && !singularities.some((p) => abs(sub(p.at, q)) < 1e-2)).sort((a, b) => a.re - b.re || a.im - b.im).slice(0, 24);
  if (zeros.length) s.add('Zeros found by Newton iteration.', 'الأصفار بطريقة نيوتن.', `f(${z}) = 0`, `${z} \\in \\left\\{${zeros.map((q) => ctx.toTex(niceComplex(q))).join(',\\; ')}\\right\\}`);

  // 6) contour integral, checked against the residue theorem
  const where = `|${z} - (${niceComplex(center)})| = ${niceReal(radius)}`;
  const contourTex = `\\oint_{${`|${z}${abs(center) ? ` - (${ctx.toTex(niceComplex(center))})` : ''}| = ${ctx.toTex(niceReal(radius))}`}} f(${z})\\,d${z}`;
  const onContour = singularities.find((q) => Math.abs(abs(sub(q.at, center)) - radius) < 1e-4);
  if (onContour) throw new Error(`The singularity z = ${niceComplex(onContour.at)} lies on the contour ${where}. Change contour_radius.`);
  const inside = singularities.filter((q) => abs(sub(q.at, center)) < radius);
  const integral = contourIntegral(f, center, radius);
  const hasBranch = inside.some((q) => q.type === 'branch') || integral.jump;
  const integralText = niceComplex(integral.value);
  let theorem = '';
  if (!analytic) warnings.push('f is not analytic, so the residue theorem does not apply; the integral is the direct numerical value.');
  else if (hasBranch) warnings.push('A branch point or branch cut meets the contour; the integral is the direct numerical value along the principal branch.');
  else {
    const sum = inside.reduce((t, q) => add(t, q.residue ?? c(0)), c(0));
    const rhs = mul(c(0, 2 * Math.PI), sum);
    const agrees = abs(sub(rhs, integral.value)) < 1e-6 * Math.max(1, abs(rhs));
    theorem = niceComplex(rhs);
    if (!agrees) warnings.push('Direct integration and the residue theorem disagree: there may be a singularity that was not detected.');
    s.add(`Residue theorem (${inside.length} singularities inside).`, `مبرهنة البواقي (${inside.length} نقاط شاذة داخل المسار).`, `${contourTex} = 2\\pi i \\sum \\operatorname{Res}`, `= 2\\pi i \\left(${ctx.toTex(niceComplex(sum))}\\right) = ${ctx.toTex(theorem)}`);
  }
  s.add('Integrate directly along the contour (independent check).', 'التكامل المباشر على المسار (تحقق مستقل).', contourTex, `\\approx ${ctx.toTex(integralText)}`);
  if (analytic && !hasBranch && !inside.some((q) => q.type === 'essential')) {
    const count = Math.round(integral.winding);
    const zi = zeros.filter((q) => abs(sub(q, center)) < radius).length;
    s.add('Argument principle: the winding of f(C) around 0 counts zeros minus poles (with multiplicity).', 'مبدأ السعة: دوران صورة المسار حول الصفر = الأصفار ناقص الأقطاب.',
      `N - P = \\frac{1}{2\\pi}\\Delta_C \\arg f`, `N - P = ${count} \\quad ${tex(`(distinct zeros inside: ${zi})`)}`);
  }

  // 7) series about `at`
  const about = at ?? center;
  const others = singularities.map((q) => abs(sub(q.at, about))).filter((d) => d > 1e-6);
  const rho = Math.min(1, ...others) * 0.6;
  const series = laurent(f, about, rho, -terms, terms);
  const seriesRows: Array<Array<string | number>> = [];
  let seriesTex = '';
  if (series.finite) {
    const pieces: string[] = [];
    for (let n = -terms; n <= terms; n++) {
      const a = series.coefficients.get(n)!;
      if (abs(a) * rho ** n < 1e-9 * Math.max(1, series.scale)) continue;
      const text = niceComplex(a);
      seriesRows.push([n, text]);
      const base = abs(about) ? `\\left(${z} - (${ctx.toTex(niceComplex(about))})\\right)` : z;
      pieces.push(`\\left(${ctx.toTex(text)}\\right)${n === 0 ? '' : `${base}^{${n}}`}`);
    }
    seriesTex = `f(${z}) = ${pieces.slice(0, 8).join(' + ') || '0'} + \\cdots`;
    s.add(`Laurent/Taylor series about ${niceComplex(about)} (powers ${-terms} to ${terms}).`, `متسلسلة لوران/تايلور حول ${niceComplex(about)}.`, tex(`valid on the circle of radius ${niceReal(Number(rho.toPrecision(3)))}`), seriesTex);
  }
  warnings.forEach((w) => s.add('Warning.', 'تنبيه.', tex(w), tex(w)));

  // graphs
  const image: Array<[number, number] | null> = [];
  const circle: Array<[number, number] | null> = [];
  for (let k = 0; k <= 720; k++) {
    const p = add(center, polar(radius, (2 * Math.PI * k) / 720));
    const v = f(p);
    circle.push([p.re, p.im]); image.push(finite(v) && abs(v) < 1e6 ? [v.re, v.im] : null);
  }
  const grid = (map: (p: C) => C, horizontal: boolean): Array<[number, number] | null> => {
    const out: Array<[number, number] | null> = [];
    const [x0, x1, y0, y1] = region;
    const limit = 4 * span + 4;
    for (let i = 0; i <= 10; i++) {
      for (let k = 0; k <= 120; k++) {
        const p = horizontal ? c(x0 + ((x1 - x0) * k) / 120, y0 + ((y1 - y0) * (i + 0.013)) / 10) : c(x0 + ((x1 - x0) * (i + 0.013)) / 10, y0 + ((y1 - y0) * k) / 120);
        const v = map(p);
        out.push(finite(v) && abs(v) < limit ? [v.re, v.im] : null);
      }
      out.push(null);
    }
    return out;
  };
  const charts: ChartSpec[] = [
    { kind: 'domain', titleEn: 'Phase portrait: colour = arg f, rings = |f|', titleAr: 'الصورة الطورية: اللون = سعة f والحلقات = |f|', expression: source, variable, region,
      circle: { x: center.re, y: center.im, r: radius },
      markers: [...zeros.map((q) => ({ x: q.re, y: q.im, label: 'zero', type: 'zero' as const })), ...singularities.map((q) => ({ x: q.at.re, y: q.at.im, label: kindName(q), type: q.type }))] },
    { kind: 'xy', equal: true, titleEn: 'Image of the contour, w = f(C)', titleAr: 'صورة المسار تحت الدالة', xLabel: 'Re w', yLabel: 'Im w', series: [{ name: 'f(C)', mode: 'line', points: image }] },
    { kind: 'xy', equal: true, titleEn: 'Mapping of the grid: w = f(z)', titleAr: 'صورة شبكة الإحداثيات', xLabel: 'Re w', yLabel: 'Im w', series: [{ name: 'x lines', mode: 'line', points: grid(f, false) }, { name: 'y lines', mode: 'line', points: grid(f, true) }] },
  ];

  const headline = `${contourTex} = ${ctx.toTex(theorem || integralText)}`;
  return {
    schema_version: 1, type: 'ms.complex-analysis', titleEn: 'Complex analysis', titleAr: 'التحليل العقدي',
    headline, summary: `${analytic ? 'analytic' : 'not analytic'} · ${singularities.length} singularities · integral = ${theorem || integralText}`,
    function: source.replace(/\blog\(/g, 'ln('), variable, analytic,
    u: parts?.[0] ?? '', v: parts?.[1] ?? '', derivative: derivativeText, value_at: valueAt,
    zeros: zeros.map(niceComplex),
    singularities: singularities.map((q) => ({ z: niceComplex(q.at), type: q.type, order: q.order, residue: q.residue ? niceComplex(q.residue) : '' })),
    integral: theorem || integralText, integral_numeric: [integral.value.re, integral.value.im], residue_theorem: theorem, warnings,
    steps: s.steps,
    tables: [
      { titleEn: 'Singularities and residues', titleAr: 'النقاط الشاذة والبواقي', columns: ['z', 'type', 'order', 'residue', 'inside_contour'], rows: singularities.map((q) => [niceComplex(q.at), kindName(q), q.order || '-', q.residue ? niceComplex(q.residue) : '-', abs(sub(q.at, center)) < radius ? 'yes' : 'no']) },
      { titleEn: 'Cauchy-Riemann check', titleAr: 'فحص كوشي-ريمان', columns: ['z', 'u_x', 'v_y', 'u_y', '-v_x'], rows: crRows },
      { titleEn: 'Series coefficients', titleAr: 'معاملات المتسلسلة', columns: ['power', 'coefficient'], rows: seriesRows },
    ],
    charts,
    export: asBool(args.get('export'), 'export'),
  };
}
