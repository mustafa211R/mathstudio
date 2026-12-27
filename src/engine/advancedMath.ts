/**
 * Numerical tools for the MS language (no UI dependency). Results are floating-point approximations
 * unless a field says otherwise. Expression arguments are text and always use radians.
 */
import { parse, derivative, eigs, matrix, simplify } from 'mathjs';

const plain = (x: unknown): unknown => (x && typeof x === 'object' && typeof (x as { toArray?: unknown }).toArray === 'function' ? (x as { toArray: () => unknown }).toArray() : x);
const num = (x: unknown, what: string): number => {
  const v = Number(plain(x));
  if (!Number.isFinite(v)) throw new Error(`${what} must be a finite number.`);
  return v;
};
const txt = (x: unknown, what: string): string => {
  if (typeof x !== 'string' || !x.trim()) throw new Error(`${what} must be a text expression, e.g. "x^2".`);
  return x;
};
const vec = (x: unknown, what: string): number[] => {
  const v = plain(x);
  if (!Array.isArray(v) || !v.length) throw new Error(`${what} must be a non-empty list.`);
  return v.map((e) => num(e, what));
};
const mat = (x: unknown): number[][] => {
  const v = plain(x);
  if (!Array.isArray(v) || !v.length || !Array.isArray(plain(v[0]))) throw new Error('Expected a matrix such as [[1, 2], [3, 4]].');
  const rows = v.map((r) => vec(r, 'matrix row'));
  if (rows.some((r) => r.length !== rows[0].length)) throw new Error('All matrix rows must have the same length.');
  if (rows.length > 100 || rows[0].length > 100) throw new Error('Matrices are limited to 100 × 100.');
  return rows;
};
const fn = (expr: string) => {
  const c = parse(expr).compile();
  return (scope: Record<string, number>): number => {
    const v = Number(c.evaluate({ ...scope }));
    if (!Number.isFinite(v)) throw new Error(`"${expr}" is not a finite real number at ${JSON.stringify(scope)}.`);
    return v;
  };
};
const clean = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);
const norm = (v: number[]) => Math.hypot(...v);
const mulv = (A: number[][], v: number[]) => A.map((r) => r.reduce((s, a, j) => s + a * v[j], 0));

/**
 * MS spells the natural logarithm `ln(x)`, while MathJS exposes the same
 * operation as `log(x)`. Keep the language spelling at the boundary and
 * normalize only the expression sent to MathJS. This is intentionally local
 * to Advanced Mathematics so it does not change `log10`, `log2`, or other
 * worksheet functions.
 */
const normalizeAdvancedExpression = (expression: string): string =>
  expression.replace(/\bln\s*(?=\()/gi, 'log');

const parseAdvancedExpression = (expression: string) =>
  parse(normalizeAdvancedExpression(expression));

const advancedExpressionToTex = (expression: string): string =>
  parseAdvancedExpression(expression).toTex().replace(/\\log(?=\\left)/g, '\\ln');

/* A1 — eigenvalues, characteristic polynomial (Faddeev–LeVerrier) and residual check */
function eigen_analysis(input: unknown) {
  const A = mat(input), n = A.length;
  if (A[0].length !== n) throw new Error('eigen_analysis needs a square matrix.');
  const poly = [1];
  let M = A.map((r) => r.map(() => 0));
  for (let k = 1; k <= n; k++) {
    const B = M.map((r, i) => r.map((v, j) => v + (i === j ? poly[k - 1] : 0)));
    M = A.map((r) => B[0].map((_, j) => r.reduce((s, a, t) => s + a * B[t][j], 0)));
    poly.push(-M.reduce((s, r, i) => s + r[i], 0) / k);
  }
  const result = eigs(matrix(A)) as unknown as { values: unknown; eigenvectors: { value: unknown; vector: unknown }[] };
  const values = plain(result.values) as unknown[];
  const pairs = result.eigenvectors.map((p) => ({ value: p.value, vector: plain(p.vector) as unknown[] }));
  const complex = values.some((v) => typeof v !== 'number');
  // residual ‖Av − λv‖ with complex arithmetic when needed
  const re = (z: unknown) => (typeof z === 'number' ? z : (z as { re: number }).re);
  const im = (z: unknown) => (typeof z === 'number' ? 0 : (z as { im: number }).im);
  const residuals = pairs.map(({ value, vector }) => {
    const a = mulv(A, vector.map(re)), b = mulv(A, vector.map(im));
    return Math.hypot(...a.map((x, i) => x - (re(value) * re(vector[i]) - im(value) * im(vector[i]))), ...b.map((x, i) => x - (re(value) * im(vector[i]) + im(value) * re(vector[i]))));
  });
  const warnings: string[] = [];
  if (complex) warnings.push('complex eigenvalues');
  if (pairs.length < n) warnings.push('fewer eigenvectors than n: the matrix may be defective');
  if (residuals.some((r) => r > 1e-6 * Math.max(1, ...A.flat().map(Math.abs)))) warnings.push('large residual: ill-conditioned or defective');
  return { characteristic_polynomial: poly.map(clean), eigenvalues: values, eigenvectors: pairs.map((p) => p.vector), vector_values: pairs.map((p) => p.value), residuals, warnings };
}

/* A3 — SVD by one-sided Jacobi rotations (real matrices) */
function svdCore(A: number[][]): { U: number[][]; S: number[]; V: number[][] } {
  if (A.length < A[0].length) {
    const t = svdCore(A[0].map((_, j) => A.map((r) => r[j])));
    return { U: t.V, S: t.S, V: t.U };
  }
  const m = A.length, n = A[0].length;
  const cols = A[0].map((_, j) => A.map((r) => r[j]));
  const V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let rotated = false;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      let a = 0, b = 0, g = 0;
      for (let i = 0; i < m; i++) { a += cols[p][i] ** 2; b += cols[q][i] ** 2; g += cols[p][i] * cols[q][i]; }
      if (Math.abs(g) <= 1e-15 * Math.sqrt(a * b) || g === 0) continue;
      rotated = true;
      const z = (b - a) / (2 * g), t = Math.sign(z || 1) / (Math.abs(z) + Math.sqrt(1 + z * z));
      const c = 1 / Math.sqrt(1 + t * t), s = c * t;
      for (const col of [cols, V]) for (let i = 0; i < col[p].length; i++) {
        const x = col[p][i], y = col[q][i];
        col[p][i] = c * x - s * y;
        col[q][i] = s * x + c * y;
      }
    }
    if (!rotated) break;
  }
  const sig = cols.map(norm), order = sig.map((_, i) => i).sort((i, j) => sig[j] - sig[i]);
  return {
    S: order.map((j) => sig[j]),
    U: Array.from({ length: m }, (_, i) => order.map((j) => (sig[j] ? cols[j][i] / sig[j] : 0))),
    V: Array.from({ length: n }, (_, i) => order.map((j) => V[j][i])),
  };
}
const rebuild = (U: number[][], S: number[], V: number[][], k: number) => U.map((u) => V.map((v) => { let s = 0; for (let t = 0; t < k; t++) s += u[t] * S[t] * v[t]; return clean(s); }));
const residual = (A: number[][], B: number[][]) => norm(A.flatMap((r, i) => r.map((v, j) => v - B[i][j])));
function svd_analysis(input: unknown) {
  const A = mat(input), { U, S, V } = svdCore(A);
  const tolerance = Math.max(A.length, A[0].length) * Number.EPSILON * (S[0] || 0);
  const rank = S.filter((s) => s > tolerance).length;
  return {
    U: U.map((r) => r.map(clean)), singular_values: S.map(clean), V: V.map((r) => r.map(clean)), rank, tolerance,
    condition_number: rank < S.length ? 'infinite (rank deficient)' : S[0] / S[S.length - 1],
    norm_2: S[0], norm_frobenius: norm(S), residual: residual(A, rebuild(U, S, V, S.length)),
  };
}
function low_rank(input: unknown, k: unknown) {
  const A = mat(input), { U, S, V } = svdCore(A), r = num(k, 'k');
  if (!Number.isInteger(r) || r < 1 || r > S.length) throw new Error(`k must be an integer from 1 to ${S.length}.`);
  const B = rebuild(U, S, V, r);
  return { matrix: B, error_frobenius: residual(A, B) };
}

/* A2 — symbolic total differentiation through the chain rule.
 * The report is deliberately plain JSON data: the MS editor decides how to
 * present it, while scripts and other functions can still inspect its fields.
 */
export interface TotalDerivativeDependency {
  name: string;
  expression: string;
}

export interface TotalDerivativeTraceNode {
  id: string;
  label: string;
  expression?: string;
  children?: TotalDerivativeTraceNode[];
}

export interface TotalDerivativeSubStep {
  titleEn: string;
  titleAr: string;
  detailEn?: string;
  detailAr?: string;
  latex?: string;
  children?: TotalDerivativeSubStep[];
}

export interface TotalDerivativeReport {
  schema_version: 1;
  type: 'ms.total-derivative';
  expression: string;
  independent_variable: string;
  dependencies: Array<{
    variable: string;
    expression: string;
    expanded_expression: string;
    partial_derivative: string;
    derivative: string;
    product: string;
    value?: number;
  }>;
  direct_partial_derivative: string;
  chain_rule: string;
  evaluation_point?: number;
  substituted_values?: Record<string, number>;
  value?: number;
  trace_tree: TotalDerivativeTraceNode[];
  steps: Array<{
    index: number;
    level: 'major' | 'minor';
    ruleId: string;
    descriptionEn: string;
    descriptionAr: string;
    beforeLatex: string;
    afterLatex: string;
    subSteps?: TotalDerivativeSubStep[];
  }>;
}

const expressionText = (value: unknown, label: string): string => {
  if (typeof value === 'string' && value.trim()) return value.trim();
  throw new Error(`${label} must be a mathematical expression.`);
};

function expandDependencyExpression(
  source: string,
  definitions: Map<string, string>,
  independent: string,
  visiting = new Set<string>(),
): string {
  const node = parseAdvancedExpression(source);
  const expanded = node.transform((candidate) => {
    if (!(candidate as { isSymbolNode?: boolean }).isSymbolNode) return candidate;
    const name = (candidate as unknown as { name: string }).name;
    if (name === independent || !definitions.has(name)) return candidate;
    if (visiting.has(name)) throw new Error(`Circular dependency detected while expanding '${name}'.`);
    const nextVisiting = new Set(visiting);
    nextVisiting.add(name);
    return parseAdvancedExpression(`(${expandDependencyExpression(definitions.get(name)!, definitions, independent, nextVisiting)})`);
  });
  return simplify(expanded).toString();
}

const evaluateRealExpression = (expression: string, scope: Record<string, unknown>): number => {
  const result = Number(parseAdvancedExpression(expression).compile().evaluate(scope));
  if (!Number.isFinite(result)) throw new Error(`Expression '${expression}' did not produce a finite real number.`);
  return clean(result);
};

/** Build a serializable symbolic derivation report from explicit dependencies. */
export function buildTotalDerivativeReport(
  f: unknown,
  dependenciesInput: TotalDerivativeDependency[],
  independentInput: unknown,
  at?: unknown,
  environment: Record<string, unknown> = {},
): TotalDerivativeReport {
  const expression = expressionText(f, 'f');
  const independent = expressionText(independentInput, 'with_respect_to');
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(independent)) {
    throw new Error('The differentiation variable must be a valid MS variable name.');
  }
  if (!Array.isArray(dependenciesInput) || dependenciesInput.length === 0) throw new Error('variables must be a non-empty list such as [x, y, z].');

  const definitions = new Map<string, string>();
  for (const dependency of dependenciesInput) {
    if (!dependency || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(dependency.name)) {
      throw new Error('Each dependent variable must have a valid name.');
    }
    if (dependency.name === independent) throw new Error(`'${independent}' is the independent variable, not a dependent variable.`);
    if (definitions.has(dependency.name)) throw new Error(`Dependent variable '${dependency.name}' was listed more than once.`);
    definitions.set(dependency.name, expressionText(dependency.expression, `definition of ${dependency.name}`));
  }

  const expanded = dependenciesInput.map((dependency) => ({
    ...dependency,
    expanded: expandDependencyExpression(dependency.expression, definitions, independent),
  }));
  const usesNaturalLog = /\bln\s*\(/i.test(expression) || dependenciesInput.some((dependency) => /\bln\s*\(/i.test(dependency.expression));
  const toMSExpression = (value: string) => usesNaturalLog ? value.replace(/\blog\s*(?=\()/gi, 'ln') : value;
  const partials = expanded.map((dependency) => toMSExpression(simplify(derivative(parseAdvancedExpression(expression), dependency.name)).toString()));
  const rates = expanded.map((dependency) => toMSExpression(simplify(derivative(parseAdvancedExpression(dependency.expanded), independent)).toString()));
  const direct = toMSExpression(simplify(derivative(parseAdvancedExpression(expression), independent)).toString());
  const products = expanded.map((dependency, index) => `(${partials[index]}) * (${rates[index]})`);
  if (direct !== '0') products.unshift(`(${direct})`);
  const chainRule = toMSExpression(simplify(parseAdvancedExpression(products.length ? products.join(' + ') : '0')).toString());

  const reportDependencies = expanded.map((dependency, index) => ({
    variable: dependency.name,
    expression: dependency.expression,
    expanded_expression: toMSExpression(dependency.expanded),
    partial_derivative: partials[index],
    derivative: rates[index],
    product: products[index + (direct !== '0' ? 1 : 0)],
  }));

  const traceTree: TotalDerivativeReport['trace_tree'] = [{
    id: 'total',
    label: `d(${expression}) / d${independent}`,
    expression: chainRule,
    children: [
      ...(direct !== '0' ? [{ id: 'direct', label: 'Explicit partial derivative', expression: direct }] : []),
      ...reportDependencies.map((dependency) => ({
        id: dependency.variable,
        label: `Chain-rule contribution for ${dependency.variable}`,
        expression: dependency.product,
        children: [
          { id: `${dependency.variable}-partial`, label: `Partial derivative ∂f/∂${dependency.variable}`, expression: dependency.partial_derivative },
          { id: `${dependency.variable}-rate`, label: `Dependency derivative d${dependency.variable}/d${independent}`, expression: dependency.derivative },
        ],
      })),
    ],
  }];

  const steps: TotalDerivativeReport['steps'] = [
    {
      index: 1, level: 'major', ruleId: 'total-derivative-identify',
      descriptionEn: 'Identify the outer expression, the dependent variables, and the independent variable.',
      descriptionAr: 'نحدد الدالة الأصلية والمتغيرات التابعة والمتغير المستقل.',
      beforeLatex: advancedExpressionToTex(expression),
      afterLatex: `\\frac{d}{d${independent}}\\left(${advancedExpressionToTex(expression)}\\right)`,
      subSteps: [
        { titleEn: 'Independent variable', titleAr: 'المتغير المستقل', detailEn: independent, detailAr: independent },
        ...expanded.map((dependency) => ({ titleEn: `Dependency ${dependency.name}`, titleAr: `علاقة المتغير ${dependency.name}`, detailEn: `${dependency.name} = ${dependency.expression}`, detailAr: `${dependency.name} = ${dependency.expression}` })),
      ],
    },
    {
      index: 2, level: 'major', ruleId: 'total-derivative-partials',
      descriptionEn: 'Differentiate the outer function partially with respect to every dependent variable.',
      descriptionAr: 'نشتق الدالة الأصلية جزئياً بالنسبة إلى كل متغير تابع.',
      beforeLatex: advancedExpressionToTex(expression),
      afterLatex: reportDependencies.map((dependency) => `\\frac{\\partial f}{\\partial ${dependency.variable}}=${advancedExpressionToTex(dependency.partial_derivative)}`).join(',\\quad '),
      subSteps: reportDependencies.map((dependency) => ({
        titleEn: `Partial derivative with respect to ${dependency.variable}`,
        titleAr: `المشتقة الجزئية بالنسبة إلى ${dependency.variable}`,
        detailEn: `∂f/∂${dependency.variable} = ${dependency.partial_derivative}`,
        detailAr: `∂f/∂${dependency.variable} = ${dependency.partial_derivative}`,
        latex: `\\frac{\\partial f}{\\partial ${dependency.variable}}=${advancedExpressionToTex(dependency.partial_derivative)}`,
      })),
    },
    {
      index: 3, level: 'major', ruleId: 'total-derivative-rates',
      descriptionEn: 'Differentiate each dependency with respect to the independent variable.',
      descriptionAr: 'نشتق كل علاقة تابعة بالنسبة إلى المتغير المستقل.',
      beforeLatex: expanded.map((dependency) => `${dependency.name}=${advancedExpressionToTex(dependency.expression)}`).join(',\\quad '),
      afterLatex: reportDependencies.map((dependency) => `\\frac{d${dependency.variable}}{d${independent}}=${advancedExpressionToTex(dependency.derivative)}`).join(',\\quad '),
      subSteps: reportDependencies.map((dependency) => ({
        titleEn: `Rate of ${dependency.variable}`,
        titleAr: `معدل تغير ${dependency.variable}`,
        detailEn: `${dependency.variable} = ${dependency.expression} ⇒ d${dependency.variable}/d${independent} = ${dependency.derivative}`,
        detailAr: `${dependency.variable} = ${dependency.expression} ⇒ d${dependency.variable}/d${independent} = ${dependency.derivative}`,
        latex: `\\frac{d${dependency.variable}}{d${independent}}=${advancedExpressionToTex(dependency.derivative)}`,
      })),
    },
    {
      index: 4, level: 'major', ruleId: 'total-derivative-chain-rule',
      descriptionEn: 'Combine the partial derivatives and dependency rates using the multivariable chain rule.',
      descriptionAr: 'نجمع المشتقات الجزئية مضروبة في معدلات تغير المتغيرات وفق قاعدة السلسلة متعددة المتغيرات.',
      beforeLatex: `\\frac{df}{d${independent}}=\\sum_i \\frac{\\partial f}{\\partial ${'x_i'}}\\frac{d${'x_i'}}{d${independent}}`,
      afterLatex: `\\frac{df}{d${independent}}=${advancedExpressionToTex(chainRule)}`,
      subSteps: reportDependencies.map((dependency) => ({
        titleEn: `${dependency.variable} contribution`,
        titleAr: `مساهمة ${dependency.variable}`,
        detailEn: `${dependency.partial_derivative} × ${dependency.derivative} = ${dependency.product}`,
        detailAr: `${dependency.partial_derivative} × ${dependency.derivative} = ${dependency.product}`,
        latex: `\\left(${advancedExpressionToTex(dependency.partial_derivative)}\\right)\\left(${advancedExpressionToTex(dependency.derivative)}\\right)`,
        children: [
          { titleEn: `Partial derivative ∂f/∂${dependency.variable}`, titleAr: `المشتقة الجزئية ∂f/∂${dependency.variable}`, detailEn: dependency.partial_derivative, detailAr: dependency.partial_derivative, latex: `\\frac{\\partial f}{\\partial ${dependency.variable}}=${advancedExpressionToTex(dependency.partial_derivative)}` },
          { titleEn: `Dependency rate d${dependency.variable}/d${independent}`, titleAr: `معدل تغير ${dependency.variable}`, detailEn: dependency.derivative, detailAr: dependency.derivative, latex: `\\frac{d${dependency.variable}}{d${independent}}=${advancedExpressionToTex(dependency.derivative)}` },
        ],
      })),
    },
  ];

  const report: TotalDerivativeReport = {
    schema_version: 1,
    type: 'ms.total-derivative',
    expression,
    independent_variable: independent,
    dependencies: reportDependencies,
    direct_partial_derivative: direct,
    chain_rule: chainRule,
    trace_tree: traceTree,
    steps,
  };

  const point = at === undefined || at === null ? environment[independent] : at;
  if (point !== undefined && point !== null) {
    const pointValue = num(point, 'evaluation point');
    const numericScope: Record<string, unknown> = { ...environment, [independent]: pointValue };
    const substitutedValues: Record<string, number> = {};
    for (const dependency of expanded) {
      const value = evaluateRealExpression(dependency.expanded, numericScope);
      numericScope[dependency.name] = value;
      substitutedValues[dependency.name] = value;
    }
    report.evaluation_point = pointValue;
    report.substituted_values = substitutedValues;
    report.dependencies.forEach((dependency) => { dependency.value = substitutedValues[dependency.variable]; });
    report.value = evaluateRealExpression(chainRule, numericScope);
    report.steps.push({
      index: 5, level: 'major', ruleId: 'total-derivative-substitution',
      descriptionEn: `Substitute ${independent} = ${pointValue} and evaluate the final derivative.`,
      descriptionAr: `نعوض ${independent} = ${pointValue} ثم نحسب قيمة المشتقة النهائية.`,
      beforeLatex: `\\frac{df}{d${independent}}=${advancedExpressionToTex(chainRule)}`,
      afterLatex: `\\left.\\frac{df}{d${independent}}\\right|_{${independent}=${pointValue}}=${report.value}`,
      subSteps: Object.entries(substitutedValues).map(([name, value]) => ({
        titleEn: `Substitute ${name}`,
        titleAr: `تعويض ${name}`,
        detailEn: `${name} = ${value}`,
        detailAr: `${name} = ${value}`,
      })),
    });
  }
  return report;
}

/* Public function overloads: the new MS form uses a variable list; the older
 * explicit-definition form remains accepted for existing worksheets. */
function total_derivative(f: unknown, variablesOrIndependent: unknown, independentOrDependencies: unknown, at?: unknown) {
  if (typeof variablesOrIndependent === 'string' && typeof independentOrDependencies === 'string' && independentOrDependencies.includes('=')) {
    const dependencies = independentOrDependencies.split(';').filter(Boolean).map((entry) => {
      const match = entry.match(/^\s*([A-Za-z_]\w*)\s*=(.+)$/);
      if (!match) throw new Error('Write dependencies as "x = cos(t); y = sin(t)".');
      return { name: match[1], expression: match[2].trim() };
    });
    return buildTotalDerivativeReport(f, dependencies, variablesOrIndependent, at);
  }
  if (!Array.isArray(variablesOrIndependent)) throw new Error('Usage: total_derivative(f, [x, y, z], t).');
  const dependencies = variablesOrIndependent.map((item) => {
    if (typeof item === 'string') {
      const match = item.match(/^\s*([A-Za-z_]\w*)\s*=\s*(.+)$/);
      if (!match) throw new Error('A direct call must pass dependencies as {name, expression} entries or "name = expression" strings.');
      return { name: match[1], expression: match[2] };
    }
    if (item && typeof item === 'object' && 'name' in item && 'expression' in item) {
      return { name: String((item as { name: unknown }).name), expression: String((item as { expression: unknown }).expression) };
    }
    throw new Error('Invalid dependent variable definition.');
  });
  return buildTotalDerivativeReport(f, dependencies, independentOrDependencies, at);
}

/* A5 — initial value problems y' = f(x, y) */
function ode_solve(f: unknown, x0: unknown, y0: unknown, xEnd: unknown, step: unknown, method: unknown = 'rk4', tolerance: unknown = 1e-6) {
  const F = fn(txt(f, 'f')), g = (x: number, y: number) => F({ x, y });
  let x = num(x0, 'x0'), y = num(y0, 'y0');
  const end = num(xEnd, 'x_end'), tol = num(tolerance, 'tolerance');
  let h = num(step, 'h');
  if (!(h > 0) || !(end > x)) throw new Error('Need h > 0 and x_end > x0.');
  const name = String(method).toLowerCase();
  if (!['euler', 'heun', 'rk4', 'rk45'].includes(name)) throw new Error('method must be "euler", "heun", "rk4" or "rk45".');
  if (name !== 'rk45' && (end - x) / h > 10000) throw new Error('Too many steps (limit 10000); increase h.');
  const X = [x], Y = [y], errors: number[] = [];
  let rejected = 0;
  while (end - x > 1e-12 * Math.max(1, Math.abs(end))) {
    const d = Math.min(h, end - x);
    let next: number;
    if (name === 'euler') next = y + d * g(x, y);
    else if (name === 'heun') { const k = g(x, y); next = y + (d / 2) * (k + g(x + d, y + d * k)); }
    else if (name === 'rk4') { const a = g(x, y), b = g(x + d / 2, y + (d * a) / 2), c = g(x + d / 2, y + (d * b) / 2), e = g(x + d, y + d * c); next = y + (d / 6) * (a + 2 * b + 2 * c + e); }
    else { // Dormand–Prince 5(4)
      const k1 = g(x, y), k2 = g(x + d / 5, y + d * k1 / 5), k3 = g(x + 3 * d / 10, y + d * (3 * k1 + 9 * k2) / 40);
      const k4 = g(x + 4 * d / 5, y + d * (44 * k1 / 45 - 56 * k2 / 15 + 32 * k3 / 9));
      const k5 = g(x + 8 * d / 9, y + d * (19372 * k1 / 6561 - 25360 * k2 / 2187 + 64448 * k3 / 6561 - 212 * k4 / 729));
      const k6 = g(x + d, y + d * (9017 * k1 / 3168 - 355 * k2 / 33 + 46732 * k3 / 5247 + 49 * k4 / 176 - 5103 * k5 / 18656));
      next = y + d * (35 * k1 / 384 + 500 * k3 / 1113 + 125 * k4 / 192 - 2187 * k5 / 6784 + 11 * k6 / 84);
      const k7 = g(x + d, next);
      const err = Math.abs(d * (71 * k1 / 57600 - 71 * k3 / 16695 + 71 * k4 / 1920 - 17253 * k5 / 339200 + 22 * k6 / 525 - k7 / 40));
      const factor = Math.min(5, Math.max(0.2, 0.9 * (tol / (err || tol * 1e-6)) ** 0.2));
      if (err > tol) { h = d * factor; if (++rejected > 1000 || h < 1e-10) throw new Error('rk45 could not reach the tolerance (stiff or singular problem).'); continue; }
      errors.push(err); h = d * factor;
    }
    if (!Number.isFinite(next) || Math.abs(next) > 1e150) throw new Error(`The solution blew up near x = ${x}; reduce h or check the equation.`);
    x += d; y = next; X.push(x); Y.push(y);
    if (X.length > 10001) throw new Error('Too many steps (limit 10000).');
  }
  return { method: name, x: X, y: Y, final: y, steps: X.length - 1, ...(name === 'rk45' ? { local_error_estimates: errors, rejected_steps: rejected } : {}) };
}

/* A6 — unconstrained minimisation by gradient descent with backtracking */
function minimize(f: unknown, variables: unknown, start: unknown, maxIterations: unknown = 500, tolerance: unknown = 1e-6) {
  const expr = txt(f, 'f');
  const names = txt(variables, 'variables').split(',').map((s) => s.trim());
  let p = vec(start, 'start');
  if (p.length !== names.length) throw new Error('One start value is needed for each variable.');
  const F = fn(expr), at = (v: number[]) => F(Object.fromEntries(names.map((n, i) => [n, v[i]])));
  const G = names.map((n) => fn(derivative(expr, n).toString()));
  const limit = Math.min(10000, num(maxIterations, 'max_iterations')), tol = num(tolerance, 'tolerance');
  const history = [at(p)];
  let g: number[] = [], i = 0, converged = false;
  for (; i <= limit; i++) {
    const scope = Object.fromEntries(names.map((n, k) => [n, p[k]]));
    g = G.map((d) => d(scope));
    if (norm(g) < tol) { converged = true; break; }
    if (i === limit) break;
    let a = 1, q = p, value = history[history.length - 1], found = false;
    for (let t = 0; t < 60; t++, a /= 2) {
      q = p.map((v, k) => v - a * g[k]);
      try { value = at(q); } catch { continue; }
      if (value <= history[history.length - 1] - 1e-4 * a * norm(g) ** 2) { found = true; break; }
    }
    if (!found) break;
    p = q; history.push(value);
  }
  return { point: p, value: history[history.length - 1], gradient_norm: norm(g), iterations: Math.min(i, limit), converged, history: history.slice(0, 200), note: 'local minimum only; maximise by minimising -f' };
}

/* A8 — reproducible Monte Carlo over a box of uniform variables */
function monte_carlo(f: unknown, variables: unknown, lows: unknown, highs: unknown, trials: unknown = 10000, seed: unknown = 1) {
  const F = fn(txt(f, 'f')), names = txt(variables, 'variables').split(',').map((s) => s.trim());
  const lo = vec(lows, 'lows'), hi = vec(highs, 'highs'), n = num(trials, 'trials');
  if (lo.length !== names.length || hi.length !== names.length) throw new Error('lows and highs need one value per variable.');
  if (!Number.isInteger(n) || n < 2 || n > 200000) throw new Error('trials must be an integer from 2 to 200000.');
  let s = num(seed, 'seed') >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let mean = 0, m2 = 0;
  const convergence: number[] = [], every = Math.max(1, Math.floor(n / 20));
  for (let i = 1; i <= n; i++) {
    const v = F(Object.fromEntries(names.map((name, k) => [name, lo[k] + (hi[k] - lo[k]) * rnd()])));
    const d = v - mean; mean += d / i; m2 += d * (v - mean);
    if (i % every === 0) convergence.push(mean);
  }
  const se = Math.sqrt(m2 / (n - 1) / n), volume = lo.reduce((p, a, i) => p * (hi[i] - a), 1);
  return { mean, standard_error: se, ci95: [mean - 1.96 * se, mean + 1.96 * se], integral_estimate: mean * volume, trials: n, seed: num(seed, 'seed'), convergence };
}

/* A12 — error measures */
function error_analysis(approx: unknown, exact: unknown) {
  const a = num(approx, 'approx'), e = num(exact, 'exact'), absolute = Math.abs(a - e);
  if (Math.abs(e) < 1e-12) return { absolute, relative: 'undefined (reference value is zero)', percent: 'undefined' };
  return { absolute, relative: absolute / Math.abs(e), percent: (100 * absolute) / Math.abs(e) };
}

/* A4 (numerical part only) */
function dft(signal: unknown) {
  const x = vec(signal, 'signal'), N = x.length;
  if (N > 4096) throw new Error('dft is limited to 4096 samples.');
  const re: number[] = [], im: number[] = [];
  for (let k = 0; k < N; k++) {
    let a = 0, b = 0;
    for (let n = 0; n < N; n++) { const t = (2 * Math.PI * k * n) / N; a += x[n] * Math.cos(t); b -= x[n] * Math.sin(t); }
    re.push(clean(a)); im.push(clean(b));
  }
  return { re, im, magnitude: re.map((v, i) => Math.hypot(v, im[i])) };
}
function idft(real: unknown, imag: unknown) {
  const re = vec(real, 're'), im = vec(imag, 'im'), N = re.length;
  if (im.length !== N || N > 4096) throw new Error('re and im need the same length (at most 4096).');
  return re.map((_, n) => clean(re.reduce((s, v, k) => { const t = (2 * Math.PI * k * n) / N; return s + v * Math.cos(t) - im[k] * Math.sin(t); }, 0) / N));
}
function laplace_numeric(f: unknown, s: unknown, upper?: unknown) {
  const F = fn(txt(f, 'f(t)')), p = num(s, 's');
  if (!(p > 0)) throw new Error('This numerical version needs real s > 0 inside the region of convergence.');
  const T = upper === undefined ? 40 / p : num(upper, 'upper'), N = 20000, h = T / N;
  const g = (t: number) => F({ t }) * Math.exp(-p * t);
  let sum = g(0) + g(T);
  for (let i = 1; i < N; i++) sum += (i % 2 ? 4 : 2) * g(i * h);
  return (sum * h) / 3;
}

export const ADVANCED_MATH_FUNCTIONS = { eigen_analysis, svd_analysis, low_rank, total_derivative, ode_solve, minimize, monte_carlo, error_analysis, dft, idft, laplace_numeric };
