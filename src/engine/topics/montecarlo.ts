/**
 * Topic 10 — Monte Carlo simulation: integrals over boxes and regions (plain, antithetic and
 * quasi-random sampling) and simulation of random variables, all with standard errors and seeds.
 */
import type { Args } from './args';
import { asBool, listItems, unquote } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { compileText, numberArg, plainValue, random, round, short, textOf, texts, type Fn } from './common';

const Z95 = 1.959963984540054;
const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
function halton(index: number, base: number) {
  let f = 1, r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); }
  return r;
}
/** Running mean and variance (Welford). */
function meter() {
  let n = 0, mean = 0, m2 = 0;
  return {
    add(v: number) { n++; const d = v - mean; mean += d / n; m2 += d * (v - mean); },
    get n() { return n; }, get mean() { return mean; },
    get sd() { return n > 1 ? Math.sqrt(m2 / (n - 1)) : 0; },
    get se() { return n > 1 ? Math.sqrt(m2 / (n - 1) / n) : Infinity; },
  };
}

type Sampler = (rand: () => number) => number;
const DISTRIBUTIONS: Record<string, { args: number; make: (p: number[]) => Sampler; check: (p: number[]) => boolean }> = {
  uniform: { args: 2, check: ([a, b]) => b > a, make: ([a, b]) => (r) => a + (b - a) * r() },
  normal: { args: 2, check: ([, s]) => s >= 0, make: ([m, s]) => (r) => m + s * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()) },
  lognormal: { args: 2, check: ([, s]) => s >= 0, make: ([m, s]) => (r) => Math.exp(m + s * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())) },
  exponential: { args: 1, check: ([l]) => l > 0, make: ([l]) => (r) => -Math.log(1 - r()) / l },
  triangular: { args: 3, check: ([a, c, b]) => a <= c && c <= b && a < b, make: ([a, c, b]) => (r) => { const u = r(), f = (c - a) / (b - a); return u < f ? a + Math.sqrt(u * (b - a) * (c - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - c)); } },
  bernoulli: { args: 1, check: ([p]) => p >= 0 && p <= 1, make: ([p]) => (r) => +(r() < p) },
  randint: { args: 2, check: ([a, b]) => Number.isInteger(a) && Number.isInteger(b) && b >= a, make: ([a, b]) => (r) => a + Math.floor(r() * (b - a + 1)) },
  binomial: { args: 2, check: ([n, p]) => Number.isInteger(n) && n >= 1 && n <= 1000 && p >= 0 && p <= 1, make: ([n, p]) => (r) => { let k = 0; for (let i = 0; i < n; i++) if (r() < p) k++; return k; } },
  poisson: { args: 1, check: ([l]) => l > 0 && l <= 500, make: ([l]) => { const limit = Math.exp(-l); return (r) => { let k = 0, p = r(); while (p > limit) { p *= r(); k++; } return k; }; } },
};

export const MC_PARAMS = { order: ['function'], named: ['variables', 'bounds', 'condition', 'distributions', 'samples', 'seed', 'method', 'exact', 'export'] };

export function monteCarlo(args: Args, ctx: TopicContext): MsReport {
  const samples = Math.round(numberArg(args, ctx, 'samples', 100000, 100, 2000000));
  const seed = Math.round(numberArg(args, ctx, 'seed', 12345));
  const exact = args.get('exact') === undefined ? null : numberArg(args, ctx, 'exact', 0);
  if (args.get('distributions')) return simulate(args, ctx, samples, seed, exact);
  return integrate(args, ctx, samples, seed, exact);
}

function integrate(args: Args, ctx: TopicContext, samples: number, seed: number, exact: number | null): MsReport {
  if (!args.get('bounds')) throw new Error('Syntax: monte_carlo_simulation(function="exp(-x^2)", variables=[x], bounds=[[0, 1]])  or  monte_carlo_simulation(function="x*y", distributions=["x = normal(0,1)", "y = uniform(0,1)"])');
  const names = args.get('variables') ? listItems(args.get('variables')!).map((v) => unquote(v)) : ['x'];
  const d = names.length;
  if (d < 1 || d > 12) throw new Error('Give 1 to 12 variables.');
  let box = (plainValue(ctx.evaluate(args.get('bounds')!)) as unknown[]).map((r) => plainValue(r));
  if (d === 1 && box.length === 2 && !Array.isArray(box[0])) box = [box];
  const bounds = box.map((r) => (r as unknown[]).map(Number));
  if (bounds.length !== d || bounds.some((b) => b.length !== 2 || !(b[0] < b[1]) || !b.every(Number.isFinite))) throw new Error(`bounds must be [[min, max], …] with one pair for each of ${d} variable(s).`);
  const source = args.get('function') ? textOf(args.get('function')!, ctx) : '1';
  const condition = args.get('condition') ? textOf(args.get('condition')!, ctx) : null;
  const f = compileText(source, names, ctx.scope, 'function');
  const inside: Fn = condition ? compileText(condition, names, ctx.scope, 'condition') : () => 1;
  const method = unquote(args.get('method') ?? 'plain').toLowerCase();
  if (!['plain', 'antithetic', 'quasi'].includes(method)) throw new Error('method must be plain, antithetic or quasi.');
  const volume = bounds.reduce((v, [a, b]) => v * (b - a), 1);
  const x = Array.from({ length: d }, () => 0);
  const value = (u: number[]) => {
    for (let i = 0; i < d; i++) x[i] = bounds[i][0] + (bounds[i][1] - bounds[i][0]) * u[i];
    if (!inside(x)) return 0;
    const v = f(x);
    if (!Number.isFinite(v)) throw new Error(`The function is not finite at (${x.map((q) => round(q, 5)).join(', ')}).`);
    return v * volume;
  };
  const run = (kind: string, count: number) => {
    const rand = random(seed), m = meter(), u = Array.from({ length: d }, () => 0);
    const history: Array<[number, number, number]> = [];
    const calls = kind === 'antithetic' ? Math.floor(count / 2) : count;
    const mark = Math.max(1, Math.floor(calls / 120));
    const shift = u.map(() => rand());
    for (let k = 1; k <= calls; k++) {
      for (let i = 0; i < d; i++) u[i] = kind === 'quasi' ? (halton(k, PRIMES[i]) + shift[i]) % 1 : rand();
      if (kind === 'antithetic') { const a = value(u); for (let i = 0; i < d; i++) u[i] = 1 - u[i]; m.add((a + value(u)) / 2); } else m.add(value(u));
      if (k % mark === 0 && m.n > 1) history.push([kind === 'antithetic' ? 2 * k : k, m.mean, m.se]);
    }
    return { m, history };
  };
  const main = run(method, samples);
  let estimate = main.m.mean, error = main.m.se;
  // quasi-random points are not independent: estimate the error from randomised replicas
  if (method === 'quasi') {
    const replicas = meter();
    for (let r = 0; r < 8; r++) { const u = Array.from({ length: d }, () => 0), shift = u.map(random(seed + 101 * (r + 1))), m = meter(); for (let k = 1; k <= Math.floor(samples / 8); k++) { for (let i = 0; i < d; i++) u[i] = (halton(k, PRIMES[i]) + shift[i]) % 1; m.add(value(u)); } replicas.add(m.mean); }
    estimate = replicas.mean; error = replicas.se;
  }
  const s = stepList();
  s.add('The integral.', 'التكامل.', `I = \\int_{${tex('box')}} ${ctx.toTex(source)}${condition ? `\\,[\\,${ctx.toTex(condition)}\\,]` : ''}`, names.map((n, i) => `${n}\\in[${short(bounds[i][0])}, ${short(bounds[i][1])}]`).join(',\\; '));
  s.add('Monte Carlo estimator.', 'مقدّر مونت كارلو.', `I \\approx \\frac{V}{N}\\sum_{k=1}^{N} f(x_k),\\quad SE = \\frac{V s}{\\sqrt N}`, `V = ${short(volume)},\\; N = ${samples},\\; ${tex(`method ${method}, seed ${seed}`)}`);
  s.add('Estimate and 95% confidence interval.', 'التقدير وفترة الثقة 95%.', `I \\approx ${short(estimate)}`, `SE = ${short(error)},\\quad CI_{95} = [${short(estimate - Z95 * error)},\\; ${short(estimate + Z95 * error)}]`);
  if (exact !== null) s.add('Compare with the exact value.', 'المقارنة بالقيمة الدقيقة.', `I_{exact} = ${short(exact)}`, `\\lvert error\\rvert = ${short(Math.abs(estimate - exact))} = ${short(error ? Math.abs(estimate - exact) / error : 0)}\\, SE`);
  const small = Math.min(samples, 20000);
  const compare = ['plain', 'antithetic', 'quasi'].map((kind) => { const r = run(kind, small); return [kind, small, round(r.m.mean, 8), kind === 'quasi' ? '-' : Number(r.m.se.toPrecision(3)), exact === null ? '-' : Number(Math.abs(r.m.mean - exact).toPrecision(3))] as Array<string | number>; });
  const charts: ChartSpec[] = [{ kind: 'xy', titleEn: 'Convergence with 95% band', titleAr: 'التقارب مع حزمة 95%', xLabel: 'samples', yLabel: 'estimate', series: [
    { name: 'estimate', mode: 'line', points: main.history.map(([k, m]) => [k, m]) },
    { name: 'upper', mode: 'line', points: main.history.map(([k, m, se]) => [k, m + Z95 * se]) },
    { name: 'lower', mode: 'line', points: main.history.map(([k, m, se]) => [k, m - Z95 * se]) },
  ] }];
  if (d === 2) {
    const rand = random(seed), yes: Array<[number, number]> = [], no: Array<[number, number]> = [];
    for (let k = 0; k < 2500; k++) { const p = bounds.map(([a, b]) => a + (b - a) * rand()) as [number, number]; const hit = condition ? Boolean(inside(p)) : f(p) >= 0; (hit ? yes : no).push(p); }
    charts.push({ kind: 'xy', equal: true, titleEn: condition ? 'Points inside and outside the region' : 'Sample points', titleAr: 'نقاط العينة', xLabel: names[0], yLabel: names[1], series: [{ name: 'inside', mode: 'points', points: yes }, { name: 'outside', mode: 'points', points: no }] });
  }
  const tables: DataTable[] = [
    { titleEn: 'Estimate', titleAr: 'التقدير', columns: ['estimate', 'std_error', 'ci_low', 'ci_high', 'samples', 'seed'], rows: [[round(estimate), Number(error.toPrecision(4)), round(estimate - Z95 * error), round(estimate + Z95 * error), samples, seed]] },
    { titleEn: 'Sampling methods compared', titleAr: 'مقارنة طرق أخذ العينات', columns: ['method', 'samples', 'estimate', 'std_error', 'abs_error'], rows: compare },
  ];
  return {
    schema_version: 1, type: 'ms.monte-carlo', titleEn: 'Monte Carlo integration', titleAr: 'تكامل مونت كارلو',
    headline: `I \\approx ${short(estimate)} \\pm ${short(Z95 * error)}`,
    summary: `I ≈ ${round(estimate, 8)} ± ${Number((Z95 * error).toPrecision(3))} (95%), ${samples} samples, ${method}`,
    mode: 'integral', function: source, condition, estimate: round(estimate, 12), std_error: error, ci95: [estimate - Z95 * error, estimate + Z95 * error], samples, seed, method, exact,
    warnings: [], steps: s.steps, tables, charts, export: asBool(args.get('export'), 'export'),
  };
}

function simulate(args: Args, ctx: TopicContext, samples: number, seed: number, exact: number | null): MsReport {
  const definitions = texts(args.get('distributions')!, ctx);
  const names: string[] = [];
  const makers = definitions.map((def) => {
    const m = def.match(/^\s*([A-Za-z_]\w*)\s*=\s*([a-z]+)\s*\(([\s\S]*)\)\s*$/);
    const dist = m && DISTRIBUTIONS[m[2]];
    if (!m || !dist) throw new Error(`Write each variable like "x = normal(0, 1)". Distributions: ${Object.keys(DISTRIBUTIONS).join(', ')}. Got: ${def}`);
    const p = m[3].split(',').map((q) => compileText(q, [], ctx.scope, 'parameter')([]));
    if (p.length !== dist.args || p.some((v) => !Number.isFinite(v)) || !dist.check(p)) throw new Error(`Invalid parameters in "${def}".`);
    names.push(m[1]);
    return dist.make(p);
  });
  const source = args.get('function') ? textOf(args.get('function')!, ctx) : null;
  const condition = args.get('condition') ? textOf(args.get('condition')!, ctx) : null;
  if (!source && !condition) throw new Error('Give function= (a quantity) and/or condition= (an event).');
  const f = source ? compileText(source, names, ctx.scope, 'function') : null;
  const event = condition ? compileText(condition, names, ctx.scope, 'condition') : null;
  if (samples * names.length > 8e6) throw new Error('Too much work: reduce samples.');
  const rand = random(seed), x = names.map(() => 0);
  const stats = meter(), hits = meter();
  const values = new Float64Array(samples);
  const history: Array<[number, number, number]> = [];
  const mark = Math.max(1, Math.floor(samples / 120));
  for (let k = 0; k < samples; k++) {
    for (let i = 0; i < names.length; i++) x[i] = makers[i](rand);
    const v = f ? f(x) : (event!(x) ? 1 : 0);
    if (!Number.isFinite(v)) throw new Error('The function produced a non-finite value for some sample.');
    values[k] = v; stats.add(v);
    if (event) hits.add(event(x) ? 1 : 0);
    if ((k + 1) % mark === 0 && k > 0) history.push([k + 1, stats.mean, stats.se]);
  }
  const sorted = values.slice().sort();
  const quantile = (q: number) => sorted[Math.min(samples - 1, Math.max(0, Math.round(q * (samples - 1))))];
  const bins = 40, lo = quantile(0.001), hi = quantile(0.999);
  const width = (hi - lo) / bins || 1;
  const counts = Array.from({ length: bins }, () => 0);
  for (const v of values) { const i = Math.floor((v - lo) / width); if (i >= 0 && i <= bins) counts[Math.min(i, bins - 1)]++; }
  const estimate = f ? stats.mean : hits.mean, error = f ? stats.se : hits.se;
  const probability = event ? hits.mean : null;
  const s = stepList();
  s.add('The random variables.', 'المتغيرات العشوائية.', tex(definitions.join(' ; ')), tex(`${samples} samples, seed ${seed}`));
  if (f) s.add('Expected value and spread of the quantity.', 'القيمة المتوقعة والتشتت.', `Y = ${ctx.toTex(source!)}`, `E[Y] \\approx ${short(stats.mean)},\\quad \\sigma_Y \\approx ${short(stats.sd)},\\quad SE = ${short(stats.se)}`,
    [{ titleEn: '95% confidence interval of E[Y]', titleAr: 'فترة الثقة', latex: `[${short(stats.mean - Z95 * stats.se)},\\; ${short(stats.mean + Z95 * stats.se)}]` }]);
  if (event) s.add('Probability of the event.', 'احتمال الحدث.', `P(${ctx.toTex(condition!)})`, `\\approx ${short(hits.mean)} \\pm ${short(Z95 * hits.se)}`);
  if (exact !== null) s.add('Compare with the exact value.', 'المقارنة بالقيمة الدقيقة.', `exact = ${short(exact)}`, `\\lvert error\\rvert = ${short(Math.abs(estimate - exact))} = ${short(error ? Math.abs(estimate - exact) / error : 0)}\\, SE`);
  const charts: ChartSpec[] = [
    { kind: 'xy', titleEn: f ? 'Distribution of the quantity' : 'Outcomes', titleAr: 'التوزيع', xLabel: 'value', yLabel: 'density', series: [{ name: 'density', mode: 'line', points: counts.flatMap((c, i) => { const h = c / (samples * width); return [[lo + i * width, 0], [lo + i * width, h], [lo + (i + 1) * width, h], [lo + (i + 1) * width, 0]] as Array<[number, number]>; }) }] },
    { kind: 'xy', titleEn: 'Running mean with 95% band', titleAr: 'المتوسط الجاري', xLabel: 'samples', yLabel: 'mean', series: [{ name: 'mean', mode: 'line', points: history.map(([k, m]) => [k, m]) }, { name: 'upper', mode: 'line', points: history.map(([k, m, se]) => [k, m + Z95 * se]) }, { name: 'lower', mode: 'line', points: history.map(([k, m, se]) => [k, m - Z95 * se]) }] },
  ];
  const summaryRows: Array<Array<string | number>> = [['mean', round(stats.mean)], ['std_dev', round(stats.sd)], ['std_error', Number(stats.se.toPrecision(4))], ['min', round(sorted[0])], ['q05', round(quantile(0.05))], ['median', round(quantile(0.5))], ['q95', round(quantile(0.95))], ['q99', round(quantile(0.99))], ['max', round(sorted[samples - 1])]];
  if (event) summaryRows.push(['probability', round(hits.mean)]);
  return {
    schema_version: 1, type: 'ms.monte-carlo', titleEn: 'Monte Carlo simulation', titleAr: 'محاكاة مونت كارلو',
    headline: f ? `E \\approx ${short(stats.mean)} \\pm ${short(Z95 * stats.se)}` : `P \\approx ${short(hits.mean)} \\pm ${short(Z95 * hits.se)}`,
    summary: `${f ? `mean ${round(stats.mean, 6)}, sd ${round(stats.sd, 6)}` : ''}${f && event ? ', ' : ''}${event ? `probability ${round(hits.mean, 6)}` : ''} · ${samples} samples`,
    mode: 'simulation', distributions: definitions, estimate: round(estimate, 12), std_error: error, mean: f ? stats.mean : null, std_dev: f ? stats.sd : null, probability, samples, seed, exact,
    quantiles: { q05: quantile(0.05), median: quantile(0.5), q95: quantile(0.95), q99: quantile(0.99) },
    warnings: [], steps: s.steps, tables: [{ titleEn: 'Summary', titleAr: 'الملخص', columns: ['statistic', 'value'], rows: summaryRows }], charts, export: asBool(args.get('export'), 'export'),
  };
}
