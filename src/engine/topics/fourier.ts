/**
 * Topic 6 — Fourier analysis: Fourier series of a periodic function, the continuous Fourier transform
 * F(ω) = ∫ f(t) e^{−iωt} dt, and the discrete transform of measured data (list or file).
 */
import { parse } from 'mathjs';
import type { Args } from './args';
import { asBool, unquote } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { externalTable } from './table';
import { niceNumber, niceTex } from './nice';
import { expand, transformTerms, combine, rationalText } from './laplace';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const step = (x: number) => (x > 0 ? 1 : x < 0 ? 0 : 0.5);
const HELPERS = { u: step, heaviside: step, step, rect: (x: number) => (Math.abs(x) < 0.5 ? 1 : Math.abs(x) > 0.5 ? 0 : 0.5), tri: (x: number) => Math.max(0, 1 - Math.abs(x)) };

function compile(source: string, variable: string): (t: number) => number {
  let code: Any;
  try { code = parse(source.replace(/\bln\s*\(/g, 'log(')).compile(); } catch (e) { throw new Error(`Cannot read f(${variable}) = ${source}: ${(e as Error).message}`); }
  const scope: Record<string, unknown> = { ...HELPERS };
  const f = (t: number) => { scope[variable] = t; const v = code.evaluate(scope); return typeof v === 'number' ? v : NaN; };
  try { f(0.3217); } catch (e) { throw new Error(`Cannot evaluate f(${variable}) = ${source}: ${(e as Error).message}`); }
  return f;
}

const NODES = [-0.9602898564975363, -0.7966664774136267, -0.525532409916329, -0.1834346424956498, 0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
const WEIGHTS = [0.10122853629037626, 0.22238103445337448, 0.31370664587788727, 0.362683783378362, 0.362683783378362, 0.31370664587788727, 0.22238103445337448, 0.10122853629037626];
/** Composite 8-point Gauss quadrature; returns the sample points so one set serves many integrals. */
function quadrature(a: number, b: number, panels: number) {
  const x = new Float64Array(panels * 8), w = new Float64Array(panels * 8), h = (b - a) / panels;
  for (let p = 0; p < panels; p++) for (let k = 0; k < 8; k++) { x[p * 8 + k] = a + h * (p + 0.5 + NODES[k] / 2); w[p * 8 + k] = (WEIGHTS[k] * h) / 2; }
  return { x, w };
}
const values = (f: (t: number) => number, x: Float64Array) => {
  const out = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    out[i] = f(x[i]);
    if (!Number.isFinite(out[i])) throw new Error(`f is not a finite real number at t = ${Number(x[i].toPrecision(6))}.`);
  }
  return out;
};
const line = (name: string, a: number, b: number, f: (t: number) => number, n = 800) => ({ name, mode: 'line' as const, points: Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; const v = f(t); return Number.isFinite(v) ? [t, v] as [number, number] : null; }) });
const stems = (name: string, pts: Array<[number, number]>) => ({ name, mode: 'line' as const, points: pts.flatMap(([x, y]) => [[x, 0], [x, y], null] as Array<[number, number] | null>) });

export const FOURIER_PARAMS = { order: ['function'], named: ['variable', 'period', 'interval', 'terms', 'signal', 'sample_rate', 'column', 'file', 'fileURL', 'export'] };

export function fourierTransform(args: Args, ctx: TopicContext): MsReport {
  const hasData = args.get('signal') !== undefined || args.get('file') !== undefined || args.get('fileURL') !== undefined;
  if (hasData && args.get('function') !== undefined) throw new Error('Use either function= or data (signal=, file=, fileURL=), not both.');
  if (hasData) return discrete(args, ctx);
  const raw = args.get('function');
  if (!raw) throw new Error('Syntax: fourier_transform(function="exp(-t^2)")  |  fourier_transform(function="t", period=2*pi)  |  fourier_transform(signal=x, sample_rate=100)');
  const variable = unquote(args.get('variable') ?? 't');
  const source = unquote(ctx.sources.get(raw) ?? (typeof ctx.scope[raw] === 'string' ? String(ctx.scope[raw]) : raw));
  const f = compile(source, variable);
  return args.get('period') !== undefined || args.get('interval') !== undefined ? series(args, ctx, source, variable, f) : transform(args, ctx, source, variable, f);
}

function series(args: Args, ctx: TopicContext, source: string, variable: string, f: (t: number) => number): MsReport {
  let a: number, b: number;
  if (args.get('interval')) {
    const list = (ctx.evaluate(args.get('interval')!) as Any)?.valueOf?.();
    if (!Array.isArray(list) || list.length !== 2 || !(Number(list[0]) < Number(list[1]))) throw new Error('interval must be [a, b] with a < b.');
    [a, b] = list.map(Number);
  } else {
    const T = Number(ctx.evaluate(args.get('period')!));
    if (!(T > 0)) throw new Error('period must be a positive number.');
    [a, b] = [-T / 2, T / 2];
  }
  const N = args.get('terms') ? Number(ctx.evaluate(args.get('terms')!)) : 15;
  if (!Number.isInteger(N) || N < 1 || N > 100) throw new Error('terms must be an integer from 1 to 100.');
  const T = b - a, w0 = (2 * Math.PI) / T;
  const { x, w } = quadrature(a, b, 1440);
  const y = values(f, x);
  const scaleY = Math.max(1, ...y.map(Math.abs));
  const coefficient = (n: number) => {
    let re = 0, im = 0;
    for (let i = 0; i < x.length; i++) { re += w[i] * y[i] * Math.cos(n * w0 * x[i]); im += w[i] * y[i] * Math.sin(n * w0 * x[i]); }
    const tidy = (v: number) => (Math.abs(v) < 1e-9 * scaleY ? 0 : v);
    return [tidy((2 * re) / T), tidy((2 * im) / T)];
  };
  const a0 = coefficient(0)[0];
  const list = Array.from({ length: N }, (_, i) => { const [an, bn] = coefficient(i + 1); return { n: i + 1, a: an, b: bn }; });
  const partial = (t: number) => list.reduce((s, q) => s + q.a * Math.cos(q.n * w0 * t) + q.b * Math.sin(q.n * w0 * t), a0 / 2);
  const energy = y.reduce((s, v, i) => s + w[i] * v * v, 0) / T;
  const captured = (a0 * a0) / 4 + list.reduce((s, q) => s + (q.a * q.a + q.b * q.b) / 2, 0);
  const even = list.every((q) => q.b === 0), odd = Math.abs(a0) < 1e-12 && list.every((q) => q.a === 0);

  const omega = niceNumber(w0);
  const angle = (n: number) => `${niceNumber(n * w0) === '1' ? '' : `${niceTex(n * w0)} `}${variable}`;
  const pieces: string[] = [];
  if (a0) pieces.push(niceTex(a0 / 2));
  for (const q of list) for (const [v, name] of [[q.a, '\\cos'], [q.b, '\\sin']] as Array<[number, string]>) {
    if (v && pieces.length < 7) { const k = niceTex(Math.abs(v)); pieces.push(`${v < 0 ? '-' : pieces.length ? '+' : ''} ${k === '1' ? '' : k}${name}(${angle(q.n)})`); }
  }
  const headline = `f(${variable}) \\sim ${pieces.join(' ') || '0'} + \\cdots`;
  const s = stepList();
  s.add(`Periodic function on [${niceNumber(a)}, ${niceNumber(b)}].`, `دالة دورية على الفترة [${niceNumber(a)}, ${niceNumber(b)}].`, `f(${variable}) = ${ctx.toTex(source)}`, `T = ${niceTex(T)},\\quad \\omega_0 = \\frac{2\\pi}{T} = ${niceTex(w0)}`);
  s.add('Coefficient formulas.', 'صيغ المعاملات.', `a_n = \\frac{2}{T}\\int_T f\\cos(n\\omega_0 t)\\,dt`, `b_n = \\frac{2}{T}\\int_T f\\sin(n\\omega_0 t)\\,dt`,
    list.slice(0, 8).map((q) => ({ titleEn: `n = ${q.n}`, titleAr: `n = ${q.n}`, latex: `a_{${q.n}} = ${niceTex(q.a)},\\quad b_{${q.n}} = ${niceTex(q.b)}` })));
  if (even || odd) s.add(even ? 'f is even: only cosines appear.' : 'f is odd: only sines appear.', even ? 'الدالة زوجية: جيوب تمام فقط.' : 'الدالة فردية: جيوب فقط.', even ? 'b_n = 0' : 'a_n = 0', tex(even ? 'even symmetry' : 'odd symmetry'));
  s.add('The series.', 'المتسلسلة.', `f(${variable}) \\sim \\frac{a_0}{2} + \\sum_{n\\ge1}\\left(a_n\\cos n\\omega_0 ${variable} + b_n\\sin n\\omega_0 ${variable}\\right)`, headline);
  const share = energy > 0 ? (100 * captured) / energy : 100;
  s.add("Parseval's identity: how much of the signal energy the first terms carry.", 'متطابقة بارسفال: نسبة طاقة الإشارة في الحدود الأولى.', `\\frac1T\\int_T |f|^2 = ${niceTex(Number(energy.toPrecision(12)))}`, `\\frac{a_0^2}{4}+\\frac12\\sum_{n\\le ${N}}(a_n^2+b_n^2) = ${captured.toPrecision(8)}\\;(${share.toFixed(3)}\\%)`);
  const periodic = (t: number) => f(a + ((((t - a) % T) + T) % T));
  const charts: ChartSpec[] = [
    { kind: 'xy', titleEn: `f and its partial sum (${N} terms)`, titleAr: `الدالة ومجموعها الجزئي (${N} حداً)`, xLabel: variable, yLabel: 'value', series: [line('f', a - T / 2, b + T / 2, periodic), line('partial sum', a - T / 2, b + T / 2, partial)] },
    { kind: 'xy', titleEn: 'Amplitude spectrum', titleAr: 'طيف السعات', xLabel: 'n', yLabel: 'amplitude', series: [stems('amplitude', [[0, Math.abs(a0 / 2)], ...list.map((q) => [q.n, Math.hypot(q.a, q.b)] as [number, number])])] },
  ];
  const tables: DataTable[] = [{ titleEn: 'Fourier coefficients', titleAr: 'معاملات فورييه', columns: ['n', 'a_n', 'b_n', 'amplitude', 'exact_a', 'exact_b'], rows: [[0, a0, 0, Math.abs(a0 / 2), niceNumber(a0), '0'], ...list.map((q) => [q.n, Number(q.a.toPrecision(10)), Number(q.b.toPrecision(10)), Number(Math.hypot(q.a, q.b).toPrecision(10)), niceNumber(q.a), niceNumber(q.b)])] }];
  return {
    schema_version: 1, type: 'ms.fourier', titleEn: 'Fourier series', titleAr: 'متسلسلة فورييه', headline,
    summary: `Fourier series of ${source}: ω0 = ${omega}, ${N} terms carry ${share.toFixed(2)}% of the energy`,
    mode: 'series', function: source, variable, interval: [a, b], a0, a: list.map((q) => q.a), b: list.map((q) => q.b), energy, captured_energy: captured,
    symmetry: even ? 'even' : odd ? 'odd' : 'none', warnings: [], steps: s.steps, tables, charts, export: asBool(args.get('export'), 'export'),
  };
}

/** Recognise the standard two-sided pairs by testing the shape of f. */
function knownPair(f: (t: number) => number): { re: (w: number) => number; latex: string; name: string } | null {
  const k = f(0);
  if (!Number.isFinite(k) || k === 0) return null;
  const points = [-7.3, -3.1, -1.7, -0.93, -0.41, -0.13, 0.27, 0.61, 1.19, 2.3, 4.7, 9.1];
  const fits = (g: (t: number) => number) => points.every((t) => Math.abs(f(t) - g(t)) <= 1e-9 * Math.abs(k));
  const gauss = -Math.log(f(1) / k);
  if (gauss > 0 && fits((t) => k * Math.exp(-gauss * t * t))) return { name: 'Gaussian', re: (w) => k * Math.sqrt(Math.PI / gauss) * Math.exp((-w * w) / (4 * gauss)), latex: `F(\\omega) = ${niceTex(k * Math.sqrt(Math.PI / gauss))}\\, e^{-\\omega^2/${niceTex(4 * gauss)}}` };
  if (gauss > 0 && fits((t) => k * Math.exp(-gauss * Math.abs(t)))) return { name: 'two-sided exponential', re: (w) => (2 * gauss * k) / (gauss * gauss + w * w), latex: `F(\\omega) = \\frac{${niceTex(2 * gauss * k)}}{${niceTex(gauss * gauss)} + \\omega^2}` };
  const a2 = 1 / (k / f(1) - 1);
  if (a2 > 0 && fits((t) => (k * a2) / (a2 + t * t))) { const a = Math.sqrt(a2); return { name: 'Lorentzian', re: (w) => k * a * Math.PI * Math.exp(-a * Math.abs(w)), latex: `F(\\omega) = ${niceTex(k * a * Math.PI)}\\, e^{-${niceTex(a)}|\\omega|}` }; }
  // rectangle and triangle: find the half-width of the support
  let lo = 0, hi = 1000;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (Math.abs(f(mid)) > 1e-12 * Math.abs(k)) lo = mid; else hi = mid; }
  const half = Number(((lo + hi) / 2).toPrecision(10));
  if (half > 0 && half < 999) {
    const inside = [0.11, 0.37, 0.63, 0.89].flatMap((q) => [q * half, -q * half]);
    const outside = [1.07, 1.9, 3.4].flatMap((q) => [q * half, -q * half]);
    const test = (g: (t: number) => number) => [...inside, ...outside].every((t) => Math.abs(f(t) - g(t)) <= 1e-9 * Math.abs(k));
    if (test((t) => (Math.abs(t) < half ? k : 0))) return { name: 'rectangular pulse', re: (w) => (Math.abs(w) < 1e-12 ? 2 * half * k : (2 * k * Math.sin(w * half)) / w), latex: `F(\\omega) = \\frac{${niceTex(2 * k)}\\sin(${niceTex(half)}\\,\\omega)}{\\omega}` };
    if (test((t) => k * Math.max(0, 1 - Math.abs(t) / half))) return { name: 'triangular pulse', re: (w) => (Math.abs(w) < 1e-12 ? half * k : (2 * k * (1 - Math.cos(w * half))) / (half * w * w)), latex: `F(\\omega) = \\frac{${niceTex((2 * k) / half)}\\,(1-\\cos(${niceTex(half)}\\,\\omega))}{\\omega^2}` };
  }
  return null;
}

function transform(args: Args, ctx: TopicContext, source: string, variable: string, f: (t: number) => number): MsReport {
  const pair = knownPair(f);
  // effective support
  let peak = 0;
  for (let t = -300; t <= 300; t += 0.0625) { const v = Math.abs(f(t)); if (!Number.isFinite(v)) throw new Error(`f is not finite at t = ${t}.`); peak = Math.max(peak, v); }
  if (peak === 0) throw new Error('f is zero everywhere.');
  let left = 0, right = 0;
  for (let t = -300; t <= 300; t += 0.0625) if (Math.abs(f(t)) > 1e-11 * peak) { left = Math.min(left, t); right = Math.max(right, t); }
  const truncated = left <= -299 || right >= 299;
  if (truncated && !pair) throw new Error('f does not decay fast enough for a numerical Fourier integral. For a periodic function give period=; otherwise multiply by a decaying factor.');
  const L = Math.max(1, Math.ceil(Math.max(-left, right)));

  // causal exponential functions have an exact transform: F(ω) = Laplace transform at s = iω
  let causal = '';
  if (!pair && [-1e-3, -0.7, -3, -40].every((t) => f(t) === 0)) {
    try {
      const terms = expand(parse(source), variable);
      if (terms.every((t) => t.delta !== null || t.a.re < -1e-9 || terms.length > 1)) causal = rationalText(combine(transformTerms(terms)));
    } catch { causal = ''; }
  }

  let numeric: (w: number) => [number, number];
  if (truncated) numeric = (w) => [pair!.re(w), 0];
  else {
    const { x, w } = quadrature(-L, L, Math.min(12000, L * 200));
    const y = values(f, x);
    numeric = (om) => {
      let re = 0, im = 0;
      for (let i = 0; i < x.length; i++) { const v = w[i] * y[i]; if (v === 0) continue; re += v * Math.cos(om * x[i]); im -= v * Math.sin(om * x[i]); }
      return [re, im];
    };
  }
  const F0 = Math.hypot(...numeric(0));
  let wMax = 4;
  while (wMax < 64 && [wMax * 0.55, wMax * 0.73, wMax * 0.91].some((om) => Math.hypot(...numeric(om)) > 0.04 * Math.max(F0, 1e-12))) wMax *= 2;
  const grid = Array.from({ length: 161 }, (_, i) => -wMax + (2 * wMax * i) / 160);
  const spectrum = grid.map((om) => { const [re, im] = numeric(om); return { om, re, im }; });
  let maxError: number | null = null;
  if (pair && !truncated) maxError = Math.max(...spectrum.map((q) => Math.hypot(q.re - pair.re(q.om), q.im)));
  const warnings: string[] = [];
  if (maxError !== null && maxError > 1e-6 * Math.max(1, F0)) warnings.push(`Numerical and closed forms differ by up to ${maxError.toExponential(2)}.`);

  const rows = [0, 0.5, 1, 2, 3, 5, 10].map((om) => { const [re, im] = numeric(om); const r = (v: number) => (Math.abs(v) < 1e-9 ? 0 : Number(v.toPrecision(9))); return [om, r(re), r(im), r(Math.hypot(re, im))]; });
  const headline = pair ? pair.latex : causal ? `F(\\omega) = ${ctx.toTex(causal.replace(/\bs\b/g, '(i*w)'))}`.replace(/\bw\b/g, '\\omega') : `F(0) = ${niceTex(numeric(0)[0])}`;
  const s = stepList();
  s.add('Definition of the transform.', 'تعريف التحويل.', `f(${variable}) = ${ctx.toTex(source)}`, `F(\\omega) = \\int_{-\\infty}^{\\infty} f(${variable})\\,e^{-i\\omega ${variable}}\\,d${variable}`);
  const sym = [0.3, 1.1, 2.7].every((t) => Math.abs(f(t) - f(-t)) < 1e-12) ? 'even' : [0.3, 1.1, 2.7].every((t) => Math.abs(f(t) + f(-t)) < 1e-12) ? 'odd' : 'none';
  if (sym !== 'none') s.add(sym === 'even' ? 'f is even, so F is real and even.' : 'f is odd, so F is imaginary and odd.', sym === 'even' ? 'الدالة زوجية: التحويل حقيقي وزوجي.' : 'الدالة فردية: التحويل تخيلي وفردي.', tex(`${sym} symmetry`), sym === 'even' ? 'F(\\omega) = 2\\int_0^\\infty f\\cos(\\omega t)\\,dt' : 'F(\\omega) = -2i\\int_0^\\infty f\\sin(\\omega t)\\,dt');
  if (pair) s.add(`Standard pair: ${pair.name}.`, 'زوج تحويل معروف.', tex(pair.name), pair.latex);
  else if (causal) s.add('f vanishes for t < 0 and decays: F(ω) is the Laplace transform at s = iω.', 'الدالة سببية ومتناقصة: التحويل هو لابلاس عند s = iω.', `\\mathcal{L}\\{f\\}(s) = ${ctx.toTex(causal)}`, headline);
  if (!truncated) s.add('Evaluate the integral numerically (Gauss quadrature).', 'حساب التكامل عددياً (تربيع غاوس).', `${variable} \\in [-${L}, ${L}]`, maxError !== null ? tex(`largest difference from the closed form ${maxError.toExponential(2)}`) : `F(0) = ${niceTex(numeric(0)[0])}`);
  warnings.forEach((w) => s.add('Warning.', 'تنبيه.', tex(w), tex(w)));
  const charts: ChartSpec[] = [
    { kind: 'xy', titleEn: 'f(t)', titleAr: 'الدالة f(t)', xLabel: variable, yLabel: 'f', series: [line('f', -Math.min(L, 12), Math.min(L, 12), f)] },
    { kind: 'xy', titleEn: 'Spectrum F(ω)', titleAr: 'الطيف F(ω)', xLabel: 'omega', yLabel: 'F', series: [
      { name: '|F|', mode: 'line', points: spectrum.map((q) => [q.om, Math.hypot(q.re, q.im)]) },
      { name: 'Re F', mode: 'line', points: spectrum.map((q) => [q.om, q.re]) },
      { name: 'Im F', mode: 'line', points: spectrum.map((q) => [q.om, q.im]) },
    ] },
  ];
  return {
    schema_version: 1, type: 'ms.fourier', titleEn: 'Fourier transform', titleAr: 'تحويل فورييه', headline,
    summary: pair ? `Fourier transform of ${source} (${pair.name})` : `Fourier transform of ${source}: F(0) = ${niceNumber(numeric(0)[0])}`,
    mode: 'transform', function: source, variable, closed_form: pair ? pair.latex : causal, max_error: maxError, samples: rows, warnings, steps: s.steps,
    tables: [{ titleEn: 'F(ω) values', titleAr: 'قيم F(ω)', columns: ['omega', 're', 'im', 'magnitude'], rows }], charts, export: asBool(args.get('export'), 'export'),
  };
}

function discrete(args: Args, ctx: TopicContext): MsReport {
  const external = externalTable(args, ctx);
  let signal: number[];
  let label = 'signal';
  let fileRate: number | null = null;
  if (external) {
    if (args.get('signal')) throw new Error('Use either signal= or file=/fileURL=, not both.');
    const wanted = args.get('column') ? unquote(args.get('column')!) : null;
    const numeric = external.columns.map((_, j) => j).filter((j) => external.rows.every((r) => typeof r[j] === 'number'));
    const timeColumn = numeric.find((j) => /^(t|time)$/i.test(external.columns[j]));
    const j = wanted ? external.columns.indexOf(wanted) : numeric.filter((k) => k !== timeColumn).at(-1) ?? numeric.at(-1);
    if (j === undefined || j < 0) throw new Error(`Choose column= from: ${external.columns.join(', ')}.`);
    label = external.columns[j];
    signal = external.rows.map((r) => Number(r[j]));
    if (timeColumn !== undefined && timeColumn !== j && external.rows.length > 1) {
      const dt = (Number(external.rows.at(-1)![timeColumn]) - Number(external.rows[0][timeColumn])) / (external.rows.length - 1);
      if (dt > 0) fileRate = 1 / dt;
    }
  } else {
    const value = (ctx.evaluate(args.get('signal')!) as Any)?.valueOf?.();
    if (!Array.isArray(value)) throw new Error('signal must be a list of numbers.');
    signal = value.flat().map(Number);
  }
  const N = signal.length;
  if (N < 4 || N > 8192) throw new Error('The signal needs between 4 and 8192 samples.');
  if (signal.some((v) => !Number.isFinite(v))) throw new Error('Every sample must be a finite number.');
  const fs = args.get('sample_rate') ? Number(ctx.evaluate(args.get('sample_rate')!)) : fileRate ?? 1;
  if (!(fs > 0)) throw new Error('sample_rate must be positive.');
  const cos = Float64Array.from({ length: N }, (_, i) => Math.cos((2 * Math.PI * i) / N));
  const sin = Float64Array.from({ length: N }, (_, i) => Math.sin((2 * Math.PI * i) / N));
  const half = Math.floor(N / 2);
  const bins = Array.from({ length: half + 1 }, (_, k) => {
    let re = 0, im = 0, idx = 0;
    for (let n = 0; n < N; n++) { re += signal[n] * cos[idx]; im -= signal[n] * sin[idx]; idx += k; if (idx >= N) idx -= N; }
    const single = k === 0 || (N % 2 === 0 && k === half);
    const amplitude = (Math.hypot(re, im) * (single ? 1 : 2)) / N;
    return { k, frequency: (k * fs) / N, re, im, amplitude, phase: Math.atan2(im, re), power: (single ? 1 : 2) * (re * re + im * im) / N };
  });
  const top = Math.max(...bins.map((b) => b.amplitude), 1e-300);
  const peaks = bins.filter((b, i) => b.amplitude > 0.05 * top && b.amplitude >= (bins[i - 1]?.amplitude ?? 0) && b.amplitude >= (bins[i + 1]?.amplitude ?? 0)).sort((a, b) => b.amplitude - a.amplitude).slice(0, 10);
  const energy = signal.reduce((s, v) => s + v * v, 0);
  const parseval = Math.abs(bins.reduce((s, b) => s + b.power, 0) - energy) / Math.max(1e-300, energy);
  const r = (v: number) => (Math.abs(v) < 1e-9 * Math.max(1, top) ? 0 : Number(v.toPrecision(8)));
  const s = stepList();
  s.add(`${N} samples at ${niceNumber(fs)} samples per unit time.`, `${N} عينة بمعدل ${niceNumber(fs)}.`, `X_k = \\sum_{n=0}^{N-1} x_n e^{-2\\pi i kn/N}`, `f_k = \\frac{k f_s}{N},\\quad \\Delta f = ${niceTex(fs / N)},\\quad f_{Nyquist} = ${niceTex(fs / 2)}`);
  s.add('Dominant components (peaks of the one-sided amplitude spectrum).', 'المركبات المسيطرة (قمم طيف السعات).', 'A_k = \\tfrac{2}{N}|X_k|', tex(`${peaks.length} peak(s)`),
    peaks.map((p) => ({ titleEn: `f = ${r(p.frequency)}`, titleAr: `f = ${r(p.frequency)}`, latex: `A = ${niceTex(r(p.amplitude))},\\quad \\varphi = ${niceTex(r(p.phase))}\\ \\mathrm{rad}` })));
  s.add("Check: Parseval's identity.", 'تحقق: متطابقة بارسفال.', '\\sum_n |x_n|^2 = \\frac1N\\sum_k |X_k|^2', tex(`relative difference ${parseval.toExponential(2)}`));
  const headline = `f_{peak} = ${peaks.length ? peaks.slice(0, 4).map((p) => niceTex(r(p.frequency))).join(',\\; ') : '0'}`;
  return {
    schema_version: 1, type: 'ms.fourier', titleEn: 'Discrete Fourier transform', titleAr: 'تحويل فورييه المتقطع', headline,
    summary: `${N} samples of ${label}: peaks at ${peaks.map((p) => `${r(p.frequency)} (A=${r(p.amplitude)})`).join(', ') || 'none'}`,
    mode: 'discrete', samples: N, sample_rate: fs, resolution: fs / N, peaks: peaks.map((p) => ({ frequency: r(p.frequency), amplitude: r(p.amplitude), phase: r(p.phase) })),
    parseval_error: parseval, warnings: [], steps: s.steps,
    tables: [
      { titleEn: 'Peaks', titleAr: 'القمم', columns: ['frequency', 'amplitude', 'phase'], rows: peaks.map((p) => [r(p.frequency), r(p.amplitude), r(p.phase)]) },
      { titleEn: 'Spectrum', titleAr: 'الطيف', columns: ['frequency', 're', 'im', 'amplitude'], rows: bins.map((b) => [r(b.frequency), r(b.re), r(b.im), r(b.amplitude)]) },
    ],
    charts: [
      { kind: 'xy', titleEn: `Signal (${label})`, titleAr: `الإشارة (${label})`, xLabel: 't', yLabel: 'x', series: [{ name: 'x', mode: 'line', points: signal.map((v, i) => [i / fs, v]) }] },
      { kind: 'xy', titleEn: 'Amplitude spectrum', titleAr: 'طيف السعات', xLabel: 'frequency', yLabel: 'amplitude', series: [stems('amplitude', bins.map((b) => [b.frequency, b.amplitude]))] },
    ],
    export: asBool(args.get('export'), 'export'),
  };
}
