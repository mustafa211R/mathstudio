/**
 * Topic 12 — Advanced statistics: description and normality, t-tests, ANOVA, chi-square,
 * linear and logistic regression, correlation, PCA and the Mann-Whitney test.
 */
import type { Args } from './args';
import { asBool, listItems, unquote } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { externalTable } from './table';
import { inverse, numberArg, plainValue, round, short, solve } from './common';
import { heatmap } from './linear';
import { jacobi } from './eigen';
import { chiUpper, fUpper, lnGamma, normalCdf, normalQuantile, tQuantile, tTwoSided } from './statsmath';

export const STATS_PARAMS = { order: ['test'], named: ['data', 'groups', 'x', 'y', 'mu', 'paired', 'expected', 'alpha', 'columns', 'target', 'file', 'fileURL', 'export'] };
const TESTS = ['describe', 'ttest', 'anova', 'chisquare', 'regression', 'logistic', 'correlation', 'pca', 'mann_whitney'];

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const mean = (v: number[]) => sum(v) / v.length;
const variance = (v: number[]) => { const m = mean(v); return sum(v.map((x) => (x - m) ** 2)) / (v.length - 1); };
const sortNumbers = (v: number[]) => v.slice().sort((a, b) => a - b);
const quantile = (sorted: number[], q: number) => { const at = q * (sorted.length - 1), i = Math.floor(at); return sorted[i] + (at - i) * ((sorted[i + 1] ?? sorted[i]) - sorted[i]); };
/** Average ranks for ties. */
function ranks(v: number[]) {
  const order = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(v.length);
  let ties = 0;
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j < order.length && order[j][0] === order[i][0]) j++;
    for (let k = i; k < j; k++) out[order[k][1]] = (i + j + 1) / 2;
    ties += (j - i) ** 3 - (j - i);
    i = j;
  }
  return { ranks: out, ties };
}
const pearson = (a: number[], b: number[]) => {
  const ma = mean(a), mb = mean(b);
  let ab = 0, aa = 0, bb = 0;
  a.forEach((x, i) => { ab += (x - ma) * (b[i] - mb); aa += (x - ma) ** 2; bb += (b[i] - mb) ** 2; });
  if (!aa || !bb) throw new Error('A column is constant, so correlation is undefined.');
  return ab / Math.sqrt(aa * bb);
};
const pText = (p: number) => (p < 1e-4 ? p.toExponential(2).replace(/e(-?\d+)/, '\\times 10^{$1}') : short(p));
const pRound = (p: number) => Number(p.toPrecision(8));

export function advancedStatistics(args: Args, ctx: TopicContext): MsReport {
  const test = unquote(args.get('test') ?? '').toLowerCase();
  if (!TESTS.includes(test)) throw new Error(`Syntax: advanced_statistics(test="describe", data=[...]). Tests: ${TESTS.join(', ')}.`);
  const alpha = numberArg(args, ctx, 'alpha', 0.05, 1e-6, 0.5);
  const external = externalTable(args, ctx);
  const value = (raw: string) => plainValue((ctx.evaluate(raw) as { valueOf: () => unknown }).valueOf());
  const vector = (v: unknown, what: string): number[] => {
    const p = plainValue(v);
    if (!Array.isArray(p) || !p.length) throw new Error(`${what} must be a list of numbers.`);
    const out = p.flat().map((x) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() ? Number(x) : NaN));
    if (out.some((x) => !Number.isFinite(x))) throw new Error(`${what} contains a value that is not a number.`);
    if (out.length > 100000) throw new Error('At most 100000 values.');
    return out;
  };
  const column = (name: string) => {
    const j = external!.columns.indexOf(name);
    if (j < 0) throw new Error(`No column "${name}". Columns: ${external!.columns.join(', ')}.`);
    return vector(external!.rows.map((r) => r[j]), name);
  };
  const numericColumns = () => external!.columns.filter((_, j) => external!.rows.every((r) => typeof r[j] === 'number'));
  const names = args.get('columns') ? listItems(args.get('columns')!).map((v) => unquote(v)) : null;
  /** data=[…] or one column of the file */
  const single = () => (external ? column(names?.[0] ?? numericColumns()[0]) : vector(value(args.get('data') ?? '[]'), 'data'));
  const groupList = (): { groups: number[][]; labels: string[] } => {
    if (external) { const cols = names ?? numericColumns(); return { groups: cols.map(column), labels: cols }; }
    if (!args.get('groups')) throw new Error('Give groups=[[...], [...]] (or file= with columns=).');
    // evaluate each group on its own: groups of different sizes do not form a matrix
    const raw = args.get('groups')!;
    const v = raw.startsWith('[') ? listItems(raw).map(value) : value(raw);
    if (!Array.isArray(v)) throw new Error('groups must be a list of lists.');
    return { groups: v.map((g, i) => vector(g, `group ${i + 1}`)), labels: v.map((_, i) => `group ${i + 1}`) };
  };
  /** columns for correlation / PCA / regression */
  const matrix = (): { cols: number[][]; labels: string[] } => {
    if (external) { const cols = names ?? numericColumns(); return { cols: cols.map(column), labels: cols }; }
    const v = value(args.get('data') ?? '[]');
    if (!Array.isArray(v) || !Array.isArray(plainValue(v[0]))) throw new Error('data must be a list of rows, e.g. [[1, 2], [3, 5], [4, 4]] (or use file=).');
    const rows = v.map((r, i) => vector(r, `row ${i + 1}`));
    if (rows.some((r) => r.length !== rows[0].length)) throw new Error('All rows must have the same length.');
    const cols = rows[0].map((_, j) => rows.map((r) => r[j]));
    return { cols, labels: names && names.length === cols.length ? names : cols.map((_, j) => `x${j + 1}`) };
  };

  const s = stepList();
  const tables: DataTable[] = [];
  const charts: ChartSpec[] = [];
  const warnings: string[] = [];
  const out: Record<string, unknown> = {};
  let headline = '', summary = '';
  const decide = (p: number) => {
    s.add(`Decision at level ${alpha}.`, `القرار عند مستوى ${alpha}.`, `p = ${pText(p)}`, tex(p < alpha ? 'reject the null hypothesis' : 'do not reject the null hypothesis'));
    out.p_value = pRound(p); out.significant = p < alpha;
  };
  const histogram = (v: number[], title: string): ChartSpec => {
    const sorted = sortNumbers(v), bins = Math.max(5, Math.min(30, Math.ceil(Math.log2(v.length) + 1)));
    const lo = sorted[0], width = (sorted[sorted.length - 1] - lo) / bins || 1;
    const counts = Array.from({ length: bins }, () => 0);
    v.forEach((x) => counts[Math.min(bins - 1, Math.floor((x - lo) / width))]++);
    return { kind: 'xy', titleEn: title, titleAr: 'المدرج التكراري', xLabel: 'value', yLabel: 'count', series: [{ name: 'count', mode: 'line', points: counts.flatMap((c, i) => [[lo + i * width, 0], [lo + i * width, c], [lo + (i + 1) * width, c], [lo + (i + 1) * width, 0]] as Array<[number, number]>) }] };
  };
  const groupTable = (groups: number[][], labels: string[]): DataTable => ({ titleEn: 'Groups', titleAr: 'المجموعات', columns: ['group', 'n', 'mean', 'sd', 'median'], rows: groups.map((g, i) => [labels[i], g.length, round(mean(g)), round(Math.sqrt(variance(g))), round(quantile(sortNumbers(g), 0.5))]) });

  if (test === 'describe') {
    const v = single();
    if (v.length < 3) throw new Error('Give at least 3 values.');
    const n = v.length, m = mean(v), sd = Math.sqrt(variance(v)), sorted = sortNumbers(v);
    const moment = (k: number) => sum(v.map((x) => (x - m) ** k)) / n;
    const skew = sd ? moment(3) / moment(2) ** 1.5 : 0, kurt = sd ? moment(4) / moment(2) ** 2 - 3 : 0;
    const q1 = quantile(sorted, 0.25), median = quantile(sorted, 0.5), q3 = quantile(sorted, 0.75), iqr = q3 - q1;
    const outliers = v.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr);
    const half = tQuantile(1 - alpha / 2, n - 1) * (sd / Math.sqrt(n));
    const jb = (n / 6) * (skew * skew + (kurt * kurt) / 4), jbP = chiUpper(jb, 2);
    Object.assign(out, { n, mean: m, sd, variance: sd * sd, median, q1, q3, min: sorted[0], max: sorted[n - 1], skewness: skew, excess_kurtosis: kurt, outliers, mean_ci: [m - half, m + half], jarque_bera: jb, normality_p: pRound(jbP) });
    s.add('Centre and spread.', 'المركز والتشتت.', `\\bar x = \\tfrac1n\\sum x_i,\\quad s^2 = \\tfrac{1}{n-1}\\sum (x_i-\\bar x)^2`, `\\bar x = ${short(m)},\\; s = ${short(sd)},\\; n = ${n}`);
    s.add('Quartiles and outliers (1.5 IQR rule).', 'الربيعيات والقيم المتطرفة.', `Q_1 = ${short(q1)},\\; \\tilde x = ${short(median)},\\; Q_3 = ${short(q3)}`, tex(outliers.length ? `outliers: ${outliers.slice(0, 10).join(', ')}` : 'no outliers'));
    s.add(`Confidence interval of the mean (${round(100 * (1 - alpha), 4)}%).`, 'فترة الثقة للمتوسط.', '\\bar x \\pm t_{n-1}\\, s/\\sqrt n', `[${short(m - half)},\\; ${short(m + half)}]`);
    s.add('Shape and normality (Jarque-Bera).', 'الشكل واختبار التوزيع الطبيعي.', `g_1 = ${short(skew)},\\; g_2 = ${short(kurt)}`, `JB = ${short(jb)},\\; p = ${pText(jbP)}`);
    tables.push({ titleEn: 'Descriptive statistics', titleAr: 'الإحصاء الوصفي', columns: ['statistic', 'value'], rows: Object.entries({ n, mean: m, sd, median, q1, q3, min: sorted[0], max: sorted[n - 1], skewness: skew, excess_kurtosis: kurt, ci_low: m - half, ci_high: m + half, jarque_bera_p: jbP }).map(([k, x]) => [k, round(x)]) });
    charts.push(histogram(v, 'Histogram'), { kind: 'xy', titleEn: 'Normal Q-Q plot', titleAr: 'مخطط Q-Q', xLabel: 'normal quantile', yLabel: 'data', series: [{ name: 'data', mode: 'points', points: sorted.map((x, i) => [normalQuantile((i + 0.625) / (n + 0.25)), x] as [number, number]).filter((_, i) => i % Math.ceil(n / 300) === 0) }, { name: 'normal', mode: 'line', points: [[-2.5, m - 2.5 * sd], [2.5, m + 2.5 * sd]] }] });
    headline = `\\bar x = ${short(m)},\\; s = ${short(sd)}`;
    summary = `n=${n}, mean=${round(m, 6)}, sd=${round(sd, 6)}, median=${round(median, 6)}`;
  } else if (test === 'ttest') {
    const paired = asBool(args.get('paired'), 'paired');
    let t: number, df: number, label: string, difference: number, se: number;
    if (args.get('data') !== undefined) {
      const v = single(), mu = numberArg(args, ctx, 'mu', 0);
      if (v.length < 2) throw new Error('Give at least 2 values.');
      difference = mean(v) - mu; se = Math.sqrt(variance(v) / v.length); df = v.length - 1; label = 'one-sample';
      s.add('Hypothesis.', 'الفرضية.', `H_0: \\mu = ${short(mu)}`, `\\bar x = ${short(mean(v))},\\; s = ${short(Math.sqrt(variance(v)))},\\; n = ${v.length}`);
      charts.push(histogram(v, 'Data'));
    } else {
      const { groups, labels } = groupList();
      if (groups.length !== 2 || groups.some((g) => g.length < 2)) throw new Error('A two-sample t-test needs exactly two groups of at least 2 values.');
      const [a, b] = groups;
      tables.push(groupTable(groups, labels));
      if (paired) {
        if (a.length !== b.length) throw new Error('paired=true needs groups of equal length.');
        const d = a.map((x, i) => x - b[i]);
        difference = mean(d); se = Math.sqrt(variance(d) / d.length); df = d.length - 1; label = 'paired';
        s.add('Hypothesis on the paired differences.', 'فرضية الفروق المزدوجة.', 'H_0: \\mu_d = 0', `\\bar d = ${short(difference)},\\; n = ${d.length}`);
      } else {
        const va = variance(a) / a.length, vb = variance(b) / b.length;
        difference = mean(a) - mean(b); se = Math.sqrt(va + vb); df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1)); label = 'Welch';
        const pooled = Math.sqrt(((a.length - 1) * variance(a) + (b.length - 1) * variance(b)) / (a.length + b.length - 2));
        out.cohen_d = difference / pooled;
        s.add('Hypothesis (unequal variances allowed: Welch).', 'الفرضية (اختبار ولش).', 'H_0: \\mu_1 = \\mu_2', `\\bar x_1 - \\bar x_2 = ${short(difference)},\\; d_{Cohen} = ${short(difference / pooled)}`);
      }
      charts.push(histogram(a, labels[0]), histogram(b, labels[1]));
    }
    if (!se) throw new Error('The data have no variation, so t is undefined.');
    t = difference / se;
    const half = tQuantile(1 - alpha / 2, df) * se;
    s.add('Test statistic.', 'إحصاءة الاختبار.', 't = \\frac{\\text{difference}}{SE}', `t = \\frac{${short(difference)}}{${short(se)}} = ${short(t)},\\; df = ${short(df)}`);
    s.add('Confidence interval of the difference.', 'فترة الثقة للفرق.', `${short(difference)} \\pm t^* SE`, `[${short(difference - half)},\\; ${short(difference + half)}]`);
    const p = tTwoSided(t, df);
    decide(p);
    Object.assign(out, { statistic: t, df, difference, ci: [difference - half, difference + half], variant: label });
    tables.unshift({ titleEn: `t-test (${label})`, titleAr: 'اختبار t', columns: ['t', 'df', 'p_value', 'difference', 'ci_low', 'ci_high'], rows: [[round(t), round(df), pRound(p), round(difference), round(difference - half), round(difference + half)]] });
    headline = `t = ${short(t)},\\; p = ${pText(p)}`;
    summary = `${label} t-test: t=${round(t, 6)}, df=${round(df, 6)}, p=${p.toPrecision(4)}`;
  } else if (test === 'anova') {
    const { groups, labels } = groupList();
    if (groups.length < 2 || groups.some((g) => g.length < 2)) throw new Error('ANOVA needs at least 2 groups of at least 2 values.');
    const all = groups.flat(), grand = mean(all), k = groups.length, n = all.length;
    const between = sum(groups.map((g) => g.length * (mean(g) - grand) ** 2)), within = sum(groups.map((g) => (g.length - 1) * variance(g)));
    const f = between / (k - 1) / (within / (n - k)), p = fUpper(f, k - 1, n - k);
    s.add('Hypothesis: all group means are equal.', 'الفرضية: متوسطات المجموعات متساوية.', 'H_0: \\mu_1 = \\dots = \\mu_k', tex(`${k} groups, ${n} observations`));
    s.add('Split the variation.', 'تجزئة التباين.', 'SS_{total} = SS_{between} + SS_{within}', `${short(between + within)} = ${short(between)} + ${short(within)}`);
    s.add('F statistic.', 'إحصاءة F.', 'F = \\frac{SS_b/(k-1)}{SS_w/(n-k)}', `F_{${k - 1},${n - k}} = ${short(f)},\\; \\eta^2 = ${short(between / (between + within))}`);
    decide(p);
    Object.assign(out, { statistic: f, df_between: k - 1, df_within: n - k, ss_between: between, ss_within: within, eta_squared: between / (between + within) });
    tables.push({ titleEn: 'ANOVA table', titleAr: 'جدول تحليل التباين', columns: ['source', 'SS', 'df', 'MS', 'F', 'p_value'], rows: [['between', round(between), k - 1, round(between / (k - 1)), round(f), pRound(p)], ['within', round(within), n - k, round(within / (n - k)), '', ''], ['total', round(between + within), n - 1, '', '', '']] }, groupTable(groups, labels));
    charts.push({ kind: 'xy', titleEn: 'Values and group means', titleAr: 'القيم ومتوسطات المجموعات', xLabel: 'group', yLabel: 'value', series: [{ name: 'values', mode: 'points', points: groups.flatMap((g, i) => g.map((x, j) => [i + 1 + ((j % 7) - 3) * 0.03, x] as [number, number])) }, { name: 'means', mode: 'line', points: groups.flatMap((g, i) => [[i + 0.75, mean(g)], [i + 1.25, mean(g)], null] as Array<[number, number] | null>) }] });
    headline = `F = ${short(f)},\\; p = ${pText(p)}`;
    summary = `one-way ANOVA: F=${round(f, 6)}, p=${p.toPrecision(4)}`;
  } else if (test === 'chisquare') {
    const raw = external ? external.rows.map((r) => r.filter((x) => typeof x === 'number')) : value(args.get('data') ?? '[]');
    if (!Array.isArray(raw) || !raw.length) throw new Error('Give data=[counts] or data=[[table rows]].');
    let chi: number, df: number, expected: number[], observed: number[];
    if (Array.isArray(plainValue(raw[0]))) {
      const t = raw.map((r, i) => vector(r, `row ${i + 1}`));
      if (t.length < 2 || t[0].length < 2 || t.some((r) => r.length !== t[0].length || r.some((x) => x < 0))) throw new Error('The contingency table needs at least 2×2 non-negative counts.');
      const rows = t.map(sum), cols = t[0].map((_, j) => sum(t.map((r) => r[j]))), total = sum(rows);
      if (rows.concat(cols).some((x) => !x)) throw new Error('Every row and column needs a positive total.');
      const e = t.map((r, i) => r.map((_, j) => (rows[i] * cols[j]) / total));
      observed = t.flat(); expected = e.flat(); df = (t.length - 1) * (t[0].length - 1);
      s.add('Hypothesis: rows and columns are independent.', 'الفرضية: الصفوف والأعمدة مستقلة.', 'E_{ij} = \\frac{R_i C_j}{N}', tex(`N = ${total}, table ${t.length} x ${t[0].length}`));
      tables.push({ titleEn: 'Expected counts', titleAr: 'التكرارات المتوقعة', columns: cols.map((_, j) => `c${j + 1}`), rows: e.map((r) => r.map((x) => round(x, 8))) });
      charts.push(heatmap('Standardised residuals', 'البواقي المعيارية', t.map((r, i) => r.map((x, j) => (x - e[i][j]) / Math.sqrt(e[i][j])))));
      chi = sum(observed.map((o, i) => (o - expected[i]) ** 2 / expected[i]));
      out.cramers_v = Math.sqrt(chi / (total * Math.min(t.length - 1, t[0].length - 1)));
    } else {
      observed = vector(raw, 'data');
      const total = sum(observed);
      const e = args.get('expected') ? vector(value(args.get('expected')!), 'expected') : observed.map(() => 1);
      if (e.length !== observed.length || e.some((x) => !(x > 0)) || observed.length < 2) throw new Error('expected needs one positive number for each observed count.');
      expected = e.map((x) => (x * total) / sum(e)); df = observed.length - 1;
      s.add('Goodness of fit: observed against expected counts.', 'جودة المطابقة.', 'H_0: \\text{the expected proportions hold}', tex(`N = ${total}`));
      chi = sum(observed.map((o, i) => (o - expected[i]) ** 2 / expected[i]));
      tables.push({ titleEn: 'Observed and expected', titleAr: 'المشاهد والمتوقع', columns: ['category', 'observed', 'expected'], rows: observed.map((o, i) => [i + 1, o, round(expected[i], 8)]) });
      charts.push({ kind: 'xy', titleEn: 'Observed and expected', titleAr: 'المشاهد والمتوقع', xLabel: 'category', yLabel: 'count', series: [{ name: 'observed', mode: 'points', points: observed.map((o, i) => [i + 1, o]) }, { name: 'expected', mode: 'line', points: expected.map((o, i) => [i + 1, o]) }] });
    }
    if (expected.some((x) => x < 5)) warnings.push('Some expected counts are below 5, so the chi-square approximation is weak.');
    const p = chiUpper(chi, df);
    s.add('Chi-square statistic.', 'إحصاءة مربع كاي.', '\\chi^2 = \\sum \\frac{(O-E)^2}{E}', `\\chi^2 = ${short(chi)},\\; df = ${df}`);
    decide(p);
    Object.assign(out, { statistic: chi, df });
    tables.unshift({ titleEn: 'Chi-square test', titleAr: 'اختبار مربع كاي', columns: ['chi_square', 'df', 'p_value'], rows: [[round(chi), df, pRound(p)]] });
    headline = `\\chi^2 = ${short(chi)},\\; p = ${pText(p)}`;
    summary = `chi-square=${round(chi, 6)}, df=${df}, p=${p.toPrecision(4)}`;
  } else if (test === 'regression' || test === 'logistic') {
    let X: number[][], y: number[], labels: string[];
    if (external) {
      const target = args.get('target') ? unquote(args.get('target')!) : numericColumns().at(-1)!;
      labels = names ?? numericColumns().filter((c) => c !== target);
      y = column(target);
      const cols = labels.map(column);
      X = y.map((_, i) => cols.map((c) => c[i]));
    } else {
      const raw = value(args.get('x') ?? '[]');
      if (!Array.isArray(raw) || !raw.length) throw new Error('Give x=[...] (or rows of several predictors) and y=[...].');
      X = Array.isArray(plainValue(raw[0])) ? raw.map((r, i) => vector(r, `x row ${i + 1}`)) : vector(raw, 'x').map((v) => [v]);
      y = vector(value(args.get('y') ?? '[]'), 'y');
      labels = X[0].map((_, j) => (X[0].length === 1 ? 'x' : `x${j + 1}`));
    }
    const n = y.length, k = labels.length;
    if (X.length !== n || X.some((r) => r.length !== k)) throw new Error('x and y must have the same number of observations.');
    if (n < k + 2) throw new Error(`Need at least ${k + 2} observations for ${k} predictor(s).`);
    const D = X.map((r) => [1, ...r]);
    const gram = (w: number[]) => Array.from({ length: k + 1 }, (_, i) => Array.from({ length: k + 1 }, (__, j) => sum(D.map((r, t) => w[t] * r[i] * r[j]))));
    const rhs = (v: number[]) => Array.from({ length: k + 1 }, (_, i) => sum(D.map((r, t) => r[i] * v[t])));
    let beta: number[], cov: number[][];
    const predict = (b: number[], r: number[]) => r.reduce((a, v, i) => a + v * b[i], 0);
    if (test === 'regression') {
      const solution = solve(gram(y.map(() => 1)), rhs(y));
      const inv = inverse(gram(y.map(() => 1)));
      if (!solution || !inv) throw new Error('The predictors are linearly dependent; remove one of them.');
      beta = solution;
      const residuals = y.map((v, i) => v - predict(beta, D[i]));
      const sse = sum(residuals.map((r) => r * r)), sst = sum(y.map((v) => (v - mean(y)) ** 2));
      const sigma2 = sse / (n - k - 1);
      cov = inv.map((r) => r.map((v) => v * sigma2));
      const r2 = 1 - sse / sst, adjusted = 1 - ((1 - r2) * (n - 1)) / (n - k - 1);
      const f = r2 >= 1 ? Infinity : (r2 / k) / ((1 - r2) / (n - k - 1));
      s.add('Ordinary least squares.', 'المربعات الصغرى.', `y = \\beta_0 + ${labels.map((_, j) => `\\beta_{${j + 1}} x_{${j + 1}}`).join(' + ')} + \\varepsilon`, '\\hat\\beta = (X^TX)^{-1}X^Ty');
      s.add('Fitted model.', 'النموذج المطابق.', `n = ${n}`, `\\hat y = ${short(beta[0])} ${labels.map((l, j) => `${beta[j + 1] < 0 ? '-' : '+'} ${short(Math.abs(beta[j + 1]))}\\, x_{${j + 1}}`).join(' ')}`);
      s.add('Quality of the fit.', 'جودة المطابقة.', `R^2 = ${short(r2)},\\; R^2_{adj} = ${short(adjusted)}`, `F = ${Number.isFinite(f) ? short(f) : '\\infty'},\\; p = ${pText(fUpper(f, k, n - k - 1))},\\; \\hat\\sigma = ${short(Math.sqrt(sigma2))}`);
      Object.assign(out, { r2, adjusted_r2: adjusted, f_statistic: f, p_value: pRound(fUpper(f, k, n - k - 1)), sigma: Math.sqrt(sigma2) });
      const fitted = D.map((r) => predict(beta, r));
      charts.push(k === 1
        ? { kind: 'xy', titleEn: 'Data and fitted line', titleAr: 'البيانات وخط الانحدار', xLabel: labels[0], yLabel: 'y', series: [{ name: 'data', mode: 'points', points: X.map((r, i) => [r[0], y[i]]) }, { name: 'fit', mode: 'line', points: sortNumbers(X.map((r) => r[0])).map((v) => [v, beta[0] + beta[1] * v]) }] }
        : { kind: 'xy', titleEn: 'Actual against fitted', titleAr: 'الفعلي مقابل المطابق', xLabel: 'fitted', yLabel: 'actual', series: [{ name: 'observations', mode: 'points', points: fitted.map((v, i) => [v, y[i]]) }, { name: 'ideal', mode: 'line', points: [[Math.min(...fitted), Math.min(...fitted)], [Math.max(...fitted), Math.max(...fitted)]] }] },
      { kind: 'xy', titleEn: 'Residuals against fitted', titleAr: 'البواقي', xLabel: 'fitted', yLabel: 'residual', series: [{ name: 'residuals', mode: 'points', points: fitted.map((v, i) => [v, residuals[i]]) }] });
      headline = `\\hat y = ${short(beta[0])} ${beta.slice(1).map((b, j) => `${b < 0 ? '-' : '+'} ${short(Math.abs(b))}\\, x${k > 1 ? `_{${j + 1}}` : ''}`).join(' ')}`;
      summary = `linear regression: R²=${round(r2, 6)}`;
    } else {
      if (y.some((v) => v !== 0 && v !== 1)) throw new Error('Logistic regression needs y values 0 or 1.');
      if (y.every((v) => v === y[0])) throw new Error('y must contain both 0 and 1.');
      beta = Array.from({ length: k + 1 }, () => 0);
      const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
      let iterations = 0, converged = false;
      for (; iterations < 100 && !converged; iterations++) {
        const p = D.map((r) => sigmoid(predict(beta, r)));
        const step = solve(gram(p.map((q) => q * (1 - q))), rhs(y.map((v, i) => v - p[i])));
        if (!step) break;
        beta = beta.map((b, i) => b + step[i]);
        converged = Math.hypot(...step) < 1e-10;
      }
      const p = D.map((r) => sigmoid(predict(beta, r)));
      const inv = inverse(gram(p.map((q) => q * (1 - q))));
      if (!converged || !inv || Math.max(...beta.map(Math.abs)) > 1e4) throw new Error('No finite estimate: the two classes are perfectly separated (or predictors are dependent).');
      cov = inv;
      const logLik = sum(y.map((v, i) => (v ? Math.log(p[i]) : Math.log(1 - p[i]))));
      const base = mean(y), nullLik = n * (base * Math.log(base) + (1 - base) * Math.log(1 - base));
      const accuracy = y.filter((v, i) => (p[i] >= 0.5 ? 1 : 0) === v).length / n;
      s.add('Logistic model, fitted by maximum likelihood (Newton / IRLS).', 'النموذج اللوجستي بأعظم أرجحية.', `P(y=1) = \\frac{1}{1+e^{-(\\beta_0 + \\beta^T x)}}`, tex(`converged in ${iterations} iterations`));
      s.add('Fit measures.', 'مقاييس المطابقة.', `\\ln L = ${short(logLik)}`, `R^2_{McFadden} = ${short(1 - logLik / nullLik)},\\; ${tex('accuracy')} = ${short(accuracy)}`);
      Object.assign(out, { log_likelihood: logLik, mcfadden_r2: 1 - logLik / nullLik, accuracy, probabilities: p.map((q) => round(q, 6)) });
      charts.push({ kind: 'xy', titleEn: 'Predicted probability', titleAr: 'الاحتمال المتوقع', xLabel: k === 1 ? labels[0] : 'linear score', yLabel: 'P(y=1)', series: [{ name: 'observed', mode: 'points', points: D.map((r, i) => [k === 1 ? r[1] : predict(beta, r), y[i]]) }, { name: 'model', mode: 'line', points: sortNumbers(D.map((r) => (k === 1 ? r[1] : predict(beta, r)))).map((v) => [v, sigmoid(k === 1 ? beta[0] + beta[1] * v : v)]) }] });
      headline = `P = \\sigma(${short(beta[0])} ${beta.slice(1).map((b, j) => `${b < 0 ? '-' : '+'} ${short(Math.abs(b))}\\, x${k > 1 ? `_{${j + 1}}` : ''}`).join(' ')})`;
      summary = `logistic regression: accuracy ${round(accuracy, 4)}`;
    }
    const se = beta.map((_, i) => Math.sqrt(Math.max(0, cov[i][i])));
    const rows = beta.map((b, i) => { const stat = se[i] ? b / se[i] : Infinity; const p = test === 'regression' ? tTwoSided(stat, n - k - 1) : 2 * (1 - normalCdf(Math.abs(stat))); return [i ? labels[i - 1] : 'intercept', round(b), round(se[i]), Number.isFinite(stat) ? round(stat) : 'inf', pRound(p)]; });
    s.add('Coefficient tests.', 'اختبار المعاملات.', 'H_0: \\beta_j = 0', tex(`see the coefficient table (${rows.length} rows)`), rows.map((r) => ({ titleEn: String(r[0]), titleAr: String(r[0]), latex: `\\beta = ${short(Number(r[1]))},\\; SE = ${short(Number(r[2]))},\\; p = ${pText(Number(r[4]))}` })));
    tables.unshift({ titleEn: 'Coefficients', titleAr: 'المعاملات', columns: ['term', 'estimate', 'std_error', test === 'regression' ? 't' : 'z', 'p_value'], rows });
    if (test === 'regression' && k > 1) {
      const vif = labels.map((_, j) => { const others = X.map((r) => [1, ...r.filter((__, t) => t !== j)]); const target = X.map((r) => r[j]); const M = others[0].map((__, a) => others[0].map((___, b) => sum(others.map((r) => r[a] * r[b])))); const c = solve(M, others[0].map((__, a) => sum(others.map((r, t) => r[a] * target[t])))); if (!c) return Infinity; const sse = sum(target.map((v, t) => (v - others[t].reduce((q, x, a) => q + x * c[a], 0)) ** 2)); return sum(target.map((v) => (v - mean(target)) ** 2)) / sse; });
      out.vif = vif;
      if (vif.some((v) => v > 10)) warnings.push('Strong multicollinearity (VIF above 10): individual coefficients are unreliable.');
    }
    Object.assign(out, { coefficients: beta, std_errors: se });
  } else if (test === 'correlation') {
    const { cols, labels } = matrix();
    const n = cols[0]?.length ?? 0;
    if (cols.length < 2 || n < 3) throw new Error('Need at least 2 columns and 3 rows.');
    const R = cols.map((a) => cols.map((b) => pearson(a, b)));
    const rank = cols.map((c) => ranks(c).ranks);
    const rho = rank.map((a) => rank.map((b) => pearson(a, b)));
    const rows: Array<Array<string | number>> = [];
    const pv = (r: number) => tTwoSided(Math.abs(r) >= 1 ? Infinity : r * Math.sqrt((n - 2) / (1 - r * r)), n - 2);
    for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) rows.push([`${labels[i]} ~ ${labels[j]}`, round(R[i][j]), pRound(pv(R[i][j])), round(rho[i][j]), pRound(pv(rho[i][j]))]);
    s.add("Pearson's r measures linear association; Spearman uses the ranks.", 'معامل بيرسون للخطية وسبيرمان للرتب.', 'r = \\frac{\\sum (x-\\bar x)(y-\\bar y)}{\\sqrt{\\sum(x-\\bar x)^2\\sum(y-\\bar y)^2}}', tex(`${cols.length} variables, ${n} observations`), rows.slice(0, 12).map((r) => ({ titleEn: String(r[0]), titleAr: String(r[0]), latex: `r = ${short(Number(r[1]))},\\; \\rho = ${short(Number(r[3]))}` })));
    Object.assign(out, { pearson: R, spearman: rho });
    tables.push({ titleEn: 'Correlations', titleAr: 'الارتباطات', columns: ['pair', 'pearson_r', 'p_value', 'spearman_rho', 'p_spearman'], rows });
    charts.push(heatmap('Correlation matrix (Pearson)', 'مصفوفة الارتباط', R));
    if (cols.length === 2) charts.push({ kind: 'xy', titleEn: 'Scatter', titleAr: 'الانتشار', xLabel: labels[0], yLabel: labels[1], series: [{ name: 'data', mode: 'points', points: cols[0].map((v, i) => [v, cols[1][i]]) }] });
    headline = `r = ${short(R[0][1])},\\; \\rho = ${short(rho[0][1])}`;
    summary = `correlation: r=${round(R[0][1], 6)} (${labels[0]} ~ ${labels[1]})`;
  } else if (test === 'pca') {
    const { cols, labels } = matrix();
    const n = cols[0]?.length ?? 0, k = cols.length;
    if (k < 2 || k > 30 || n < 3) throw new Error('PCA needs 2 to 30 columns and at least 3 rows.');
    const sds = cols.map((c) => Math.sqrt(variance(c)));
    if (sds.some((v) => !v)) throw new Error('A column is constant; remove it before PCA.');
    const Z = cols.map((c, j) => { const m = mean(c); return c.map((v) => (v - m) / sds[j]); });
    const R = Z.map((a) => Z.map((b) => sum(a.map((v, i) => v * b[i])) / (n - 1)));
    const { values, vectors } = jacobi(R);
    const order = values.map((_, i) => i).sort((a, b) => values[b] - values[a]);
    const eig = order.map((i) => values[i]);
    const loadings = order.map((i) => { const v = vectors[i]; const top = v.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0); return v.map((x) => (top < 0 ? -x : x)); });
    const share = eig.map((v) => v / k);
    const scores = cols[0].map((_, t) => loadings.slice(0, 2).map((l) => l.reduce((a, x, j) => a + x * Z[j][t], 0)));
    s.add('Standardise the variables and form the correlation matrix.', 'توحيد المتغيرات وتكوين مصفوفة الارتباط.', 'z = (x-\\bar x)/s', `R = \\tfrac{1}{n-1}Z^TZ,\\quad ${k}\\times ${k}`);
    s.add('Eigen-decomposition: each eigenvalue is the variance of one component.', 'القيم الذاتية هي تباين المركبات.', 'R v = \\lambda v', `\\lambda = (${eig.slice(0, 8).map(short).join(', ')})`);
    s.add('Explained variance.', 'التباين المفسر.', `\\lambda_j / ${k}`, tex(share.slice(0, 6).map((v, i) => `PC${i + 1} ${(100 * v).toFixed(1)}%`).join(', ')));
    let cumulative = 0;
    tables.push({ titleEn: 'Components', titleAr: 'المركبات', columns: ['component', 'eigenvalue', 'explained_%', 'cumulative_%'], rows: eig.map((v, i) => { cumulative += share[i]; return [`PC${i + 1}`, round(v), round(100 * share[i], 6), round(100 * cumulative, 6)]; }) },
      { titleEn: 'Loadings', titleAr: 'الأوزان', columns: ['variable', ...eig.map((_, i) => `PC${i + 1}`)], rows: labels.map((l, j) => [l, ...loadings.map((v) => round(v[j], 8))]) });
    charts.push({ kind: 'xy', titleEn: 'Scree plot', titleAr: 'مخطط القيم الذاتية', xLabel: 'component', yLabel: 'eigenvalue', series: [{ name: 'eigenvalue', mode: 'line', points: eig.map((v, i) => [i + 1, v]) }] },
      { kind: 'xy', titleEn: 'Scores on PC1 and PC2', titleAr: 'النتائج على المركبتين', xLabel: 'PC1', yLabel: 'PC2', series: [{ name: 'observations', mode: 'points', points: scores.map((v) => [v[0], v[1]]) }] });
    Object.assign(out, { eigenvalues: eig, explained: share, loadings, scores: scores.map((r) => r.map((v) => round(v, 8))) });
    headline = `PC_1 = ${(100 * share[0]).toFixed(1)}\\%,\\; PC_2 = ${(100 * share[1]).toFixed(1)}\\%`;
    summary = `PCA: PC1 ${(100 * share[0]).toFixed(1)}%, PC2 ${(100 * share[1]).toFixed(1)}%`;
  } else {
    const { groups, labels } = groupList();
    if (groups.length !== 2 || groups.some((g) => !g.length)) throw new Error('Mann-Whitney needs exactly two groups.');
    const [a, b] = groups, all = ranks([...a, ...b]);
    const n1 = a.length, n2 = b.length, N = n1 + n2;
    const u1 = sum(all.ranks.slice(0, n1)) - (n1 * (n1 + 1)) / 2;
    const mu = (n1 * n2) / 2, sd = Math.sqrt(((n1 * n2) / 12) * (N + 1 - all.ties / (N * (N - 1))));
    if (!sd) throw new Error('All values are equal.');
    // exact distribution for small samples without ties
    const exact = !all.ties && N <= 30;
    let p: number, z = (u1 - mu - 0.5 * Math.sign(u1 - mu)) / sd;
    if (exact) {
      const max = n1 * n2;
      const count: number[][][] = Array.from({ length: n1 + 1 }, () => Array.from({ length: n2 + 1 }, () => new Array<number>(max + 1).fill(0)));
      for (let i = 0; i <= n1; i++) for (let j = 0; j <= n2; j++) for (let u = 0; u <= max; u++) count[i][j][u] = !i || !j ? +(u === 0) : (u >= j ? count[i - 1][j][u - j] : 0) + count[i][j - 1][u];
      const total = Math.exp(lnGamma(N + 1) - lnGamma(n1 + 1) - lnGamma(n2 + 1));
      p = Math.min(1, (2 * sum(count[n1][n2].slice(0, Math.min(u1, max - u1) + 1))) / total);
    } else p = Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
    s.add('Rank all observations together.', 'ترتيب كل المشاهدات معاً.', 'U_1 = R_1 - \\frac{n_1(n_1+1)}{2}', `U_1 = ${short(u1)},\\; U_2 = ${short(n1 * n2 - u1)}`);
    s.add(exact ? 'Exact distribution of U.' : 'Normal approximation with tie correction.', exact ? 'التوزيع الدقيق لـ U.' : 'التقريب الطبيعي.', `E[U] = ${short(mu)}`, exact ? tex('exact two-sided p') : `z = ${short(z)}`);
    decide(p);
    Object.assign(out, { statistic: u1, z, exact });
    tables.push({ titleEn: 'Mann-Whitney U', titleAr: 'اختبار مان-ويتني', columns: ['U1', 'U2', 'p_value', 'exact'], rows: [[u1, n1 * n2 - u1, pRound(p), exact ? 'yes' : 'no']] }, groupTable(groups, labels));
    charts.push(histogram(a, labels[0]), histogram(b, labels[1]));
    headline = `U = ${short(u1)},\\; p = ${pText(p)}`;
    summary = `Mann-Whitney: U=${u1}, p=${p.toPrecision(4)}`;
  }
  warnings.forEach((w) => s.add('Warning.', 'تنبيه.', tex(w), tex(w)));
  return {
    schema_version: 1, type: 'ms.statistics', titleEn: 'Advanced statistics', titleAr: 'الإحصاء المتقدم', headline, summary,
    test, alpha, ...out, warnings, steps: s.steps, tables, charts, export: asBool(args.get('export'), 'export'),
  };
}
