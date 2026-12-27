/** A8 Monte Carlo and A11 statistics for the Advanced Math workspace. */
import { parse } from 'mathjs';

export type Dist = 'uniform' | 'normal' | 'exponential' | 'bernoulli' | 'poisson';
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function histogram(data: number[], bins = 20): number[] {
  const lo = data.reduce((a, b) => Math.min(a, b)), span = data.reduce((a, b) => Math.max(a, b)) - lo || 1;
  const h = new Array(bins).fill(0);
  data.forEach((v) => { h[Math.min(bins - 1, Math.floor(((v - lo) / span) * bins))]++; });
  return h;
}
/** Estimates E[g(X)]. Parameters: uniform a,b · normal mean,sd · exponential rate · bernoulli p · poisson mean. */
export function simulate(expr: string, dist: Dist, a: number, b: number, trials: number, seed: number) {
  if (!Number.isInteger(trials) || trials < 2 || trials > 200000) throw new Error('Trials must be an integer from 2 to 200000.');
  if (dist === 'uniform' && !(b > a)) throw new Error('uniform needs b > a.');
  if (dist === 'normal' && !(b > 0)) throw new Error('normal needs sd > 0.');
  if (dist === 'exponential' && !(a > 0)) throw new Error('exponential needs rate > 0.');
  if (dist === 'bernoulli' && !(a >= 0 && a <= 1)) throw new Error('bernoulli needs 0 ≤ p ≤ 1.');
  if (dist === 'poisson' && !(a > 0 && a <= 50)) throw new Error('poisson needs 0 < mean ≤ 50.');
  const u = rng(seed), code = parse(expr).compile();
  const draw: Record<Dist, () => number> = {
    uniform: () => a + (b - a) * u(),
    normal: () => a + b * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()),
    exponential: () => -Math.log(1 - u()) / a,
    bernoulli: () => (u() < a ? 1 : 0),
    poisson: () => { const limit = Math.exp(-a); let k = 0, p = u(); while (p > limit) { k++; p *= u(); } return k; },
  };
  const values: number[] = [], convergence: number[] = [];
  let mean = 0, m2 = 0;
  for (let i = 1; i <= trials; i++) {
    const y = Number(code.evaluate({ x: draw[dist]() }));
    if (!Number.isFinite(y)) throw new Error('The expression is not finite for a sampled x.');
    values.push(y);
    const d = y - mean; mean += d / i; m2 += d * (y - mean);
    if (i % Math.ceil(trials / 200) === 0) convergence.push(mean);
  }
  const se = Math.sqrt(m2 / (trials - 1) / trials);
  return { estimate: mean, standard_error: se, ci95: [mean - 1.96 * se, mean + 1.96 * se], trials, seed, histogram: histogram(values), convergence };
}

function lnGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953];
  let y = x, s = 1.000000000190015;
  c.forEach((v) => { s += v / ++y; });
  return Math.log((2.5066282746310005 * s) / x) - (x + 5.5 - (x + 0.5) * Math.log(x + 5.5));
}
/** Regularised incomplete beta I_x(a,b), Lentz continued fraction. */
function ibeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - ibeta(1 - x, b, a);
  const fix = (v: number) => (Math.abs(v) < 1e-300 ? 1e-300 : v);
  let c = 1, d = 1 / fix(1 - ((a + b) * x) / (a + 1)), h = d;
  for (let m = 1; m <= 300; m++) {
    for (const n of [(m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)), (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))]) {
      d = 1 / fix(1 + n * d); c = fix(1 + n / c); h *= d * c;
    }
    if (Math.abs(d * c - 1) < 1e-14) break;
  }
  return (Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x)) * h) / a;
}
export const pTwoSided = (t: number, df: number) => ibeta(df / (df + t * t), df / 2, 0.5);
export function tCritical(df: number, alpha = 0.05) {
  let lo = 0, hi = 1000;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (pTwoSided(m, df) > alpha) lo = m; else hi = m; }
  return lo;
}

const numbers = (text: string) => {
  const v = text.split(/[\s,;]+/).filter(Boolean).map(Number);
  if (v.some((x) => !Number.isFinite(x))) throw new Error('Data must contain numbers only.');
  return v;
};
export function describe(data: number[]) {
  if (data.length < 2) throw new Error('Each sample needs at least two values.');
  const s = [...data].sort((a, b) => a - b), n = s.length;
  const q = (p: number) => { const i = (n - 1) * p, f = Math.floor(i); return s[f] + (i - f) * ((s[f + 1] ?? s[f]) - s[f]); };
  const mean = s.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(s.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1));
  const half = (tCritical(n - 1) * sd) / Math.sqrt(n);
  return { n, mean, sd, min: s[0], q1: q(0.25), median: q(0.5), q3: q(0.75), max: s[n - 1], ci95: [mean - half, mean + half] };
}
export function analyze(xText: string, yText: string, mu0: number) {
  const x = numbers(xText), y = numbers(yText), a = describe(x);
  if (a.sd === 0) throw new Error('The sample is constant; a t test is undefined.');
  const t = (a.mean - mu0) / (a.sd / Math.sqrt(a.n));
  const one = { t, df: a.n - 1, p: pTwoSided(t, a.n - 1), cohen_d: (a.mean - mu0) / a.sd };
  const out = { x, y, summaryX: a, oneSample: one, histogram: histogram(x, 10), summaryY: null as ReturnType<typeof describe> | null, welch: null as null | { t: number; df: number; p: number; cohen_d: number }, regression: null as null | { r: number; slope: number; intercept: number; residuals: number[] } };
  if (!y.length) return out;
  const b = describe(y);
  out.summaryY = b;
  const va = a.sd ** 2 / a.n, vb = b.sd ** 2 / b.n;
  if (va + vb > 0) {
    const tw = (a.mean - b.mean) / Math.sqrt(va + vb), df = (va + vb) ** 2 / (va ** 2 / (a.n - 1) + vb ** 2 / (b.n - 1));
    out.welch = { t: tw, df, p: pTwoSided(tw, df), cohen_d: (a.mean - b.mean) / Math.sqrt(((a.n - 1) * a.sd ** 2 + (b.n - 1) * b.sd ** 2) / (a.n + b.n - 2)) };
  }
  if (x.length === y.length && b.sd > 0) {
    const r = x.reduce((s, v, i) => s + (v - a.mean) * (y[i] - b.mean), 0) / ((a.n - 1) * a.sd * b.sd);
    const slope = (r * b.sd) / a.sd, intercept = b.mean - slope * a.mean;
    out.regression = { r, slope, intercept, residuals: y.map((v, i) => v - (slope * x[i] + intercept)) };
  }
  return out;
}
