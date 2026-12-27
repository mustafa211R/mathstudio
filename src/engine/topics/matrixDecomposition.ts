/**
 * Topic 4 — SVD and matrix decompositions: SVD (one-sided Jacobi), PA = LU, QR (Householder),
 * Cholesky, pseudo-inverse, rank-k approximation and least squares. Every factorisation is multiplied
 * back and its error is reported.
 */
import type { Args } from './args';
import { asBool, unquote } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { clean, difference, frobenius, heatmap, identity, isSymmetric, matrixTable, matrixTex, multiply, num, readMatrix, sci, shortNumber, show, transpose, type Matrix } from './linear';

/** Thin SVD by one-sided Jacobi rotations; U and V always have orthonormal columns. */
export function svd(A: Matrix): { U: Matrix; S: number[]; V: Matrix } {
  if (A.length < A[0].length) { const t = svd(transpose(A)); return { U: t.V, S: t.S, V: t.U }; }
  const m = A.length, n = A[0].length;
  const cols = transpose(A), v = identity(n);
  for (let sweep = 0; sweep < 80; sweep++) {
    let rotated = false;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      let a = 0, b = 0, g = 0;
      for (let i = 0; i < m; i++) { a += cols[p][i] ** 2; b += cols[q][i] ** 2; g += cols[p][i] * cols[q][i]; }
      if (g === 0 || Math.abs(g) <= 1e-15 * Math.sqrt(a * b)) continue;
      rotated = true;
      const z = (b - a) / (2 * g), t = Math.sign(z || 1) / (Math.abs(z) + Math.sqrt(1 + z * z));
      const c = 1 / Math.sqrt(1 + t * t), s = c * t;
      for (const pair of [[cols[p], cols[q]], [v[p], v[q]]]) for (let i = 0; i < pair[0].length; i++) {
        const x = pair[0][i], y = pair[1][i];
        pair[0][i] = c * x - s * y; pair[1][i] = s * x + c * y;
      }
    }
    if (!rotated) break;
  }
  const sigma = cols.map((col) => Math.hypot(...col));
  const order = sigma.map((_, i) => i).sort((i, j) => sigma[j] - sigma[i]);
  const tiny = m * Number.EPSILON * sigma[order[0]];
  const u: number[][] = [];
  for (const j of order) {
    if (sigma[j] > tiny) { u.push(cols[j].map((x) => x / sigma[j])); continue; }
    // zero singular value: complete U with any unit vector orthogonal to the previous ones
    for (let e = 0; e < m; e++) {
      const w: number[] = Array.from({ length: m }, (_, i) => (i === e ? 1 : 0));
      for (let pass = 0; pass < 2; pass++) for (const x of u) { const d = w.reduce((s, y, i) => s + y * x[i], 0); w.forEach((_, i) => (w[i] -= d * x[i])); }
      const size = Math.hypot(...w);
      if (size > 0.5) { u.push(w.map((y) => y / size)); break; }
    }
  }
  return { U: transpose(u), S: order.map((j) => (sigma[j] > tiny ? sigma[j] : 0)), V: transpose(order.map((j) => v[j])) };
}

/** PA = LU with partial pivoting, for any m × n. */
export function lu(A: Matrix) {
  const m = A.length, n = A[0].length, k = Math.min(m, n);
  const U = A.map((r) => r.slice()), L = identity(m), perm = A.map((_, i) => i);
  let swaps = 0, row = 0;
  const tiny = 1e-12 * Math.max(...A.flat().map(Math.abs));
  for (let col = 0; col < n && row < m; col++) {
    let p = row;
    for (let i = row + 1; i < m; i++) if (Math.abs(U[i][col]) > Math.abs(U[p][col])) p = i;
    if (Math.abs(U[p][col]) <= tiny) continue;
    if (p !== row) {
      [U[p], U[row]] = [U[row], U[p]]; [perm[p], perm[row]] = [perm[row], perm[p]];
      for (let j = 0; j < row; j++) [L[p][j], L[row][j]] = [L[row][j], L[p][j]];
      swaps++;
    }
    for (let i = row + 1; i < m; i++) {
      const factor = U[i][col] / U[row][col];
      L[i][row] = factor;
      for (let j = col; j < n; j++) U[i][j] -= factor * U[row][j];
    }
    row++;
  }
  const P = perm.map((from) => Array.from({ length: m }, (_, j) => (j === from ? 1 : 0)));
  const det = m === n ? (row < n ? 0 : U.reduce<number>((d, r, i) => d * r[i], swaps % 2 ? -1 : 1)) : null;
  return { P, L: L.map((r) => r.slice(0, k)), U: clean(U.slice(0, k), tiny * 1e12), det, swaps };
}

/** Thin QR by Householder reflections, with a non-negative diagonal of R. */
export function qr(A: Matrix) {
  const m = A.length, n = A[0].length, k = Math.min(m, n);
  const R = A.map((r) => r.slice()), Q = identity(m);
  for (let j = 0; j < k; j++) {
    const x = R.slice(j).map((r) => r[j]), size = Math.hypot(...x);
    if (size === 0) continue;
    x[0] += (x[0] >= 0 ? 1 : -1) * size;
    const nv = Math.hypot(...x), w = x.map((y) => y / nv);
    for (let col = 0; col < n; col++) { const d = 2 * w.reduce((s, y, i) => s + y * R[j + i][col], 0); w.forEach((y, i) => (R[j + i][col] -= d * y)); }
    for (let row = 0; row < m; row++) { const d = 2 * w.reduce((s, y, i) => s + y * Q[row][j + i], 0); w.forEach((y, i) => (Q[row][j + i] -= d * y)); }
  }
  for (let j = 0; j < k; j++) if (R[j][j] < 0) { R[j] = R[j].map((v) => -v); Q.forEach((r) => (r[j] = -r[j])); }
  return { Q: Q.map((r) => r.slice(0, k)), R: clean(R.slice(0, k), Math.max(1, frobenius(A))) };
}

export function cholesky(A: Matrix): { L: Matrix } | { reason: string } {
  if (A.length !== A[0].length) return { reason: 'the matrix is not square' };
  if (!isSymmetric(A)) return { reason: 'the matrix is not symmetric' };
  const n = A.length, L = A.map((r) => r.map(() => 0)), tiny = 1e-12 * Math.max(1, ...A.map((r, i) => Math.abs(r[i])));
  for (let j = 0; j < n; j++) {
    const d = A[j][j] - L[j].slice(0, j).reduce((s, v) => s + v * v, 0);
    if (!(d > tiny)) return { reason: `the matrix is not positive definite (pivot ${j + 1} is not positive)` };
    L[j][j] = Math.sqrt(d);
    for (let i = j + 1; i < n; i++) L[i][j] = (A[i][j] - L[i].slice(0, j).reduce((s, v, t) => s + v * L[j][t], 0)) / L[j][j];
  }
  return { L };
}

export const MD_PARAMS = { order: ['matrix'], named: ['method', 'rank', 'b', 'file', 'fileURL', 'export'] };
const METHODS = ['all', 'svd', 'lu', 'qr', 'cholesky'];

export function matrixDecomposition(args: Args, ctx: TopicContext): MsReport {
  const A = readMatrix('matrix_decomposition', args, ctx);
  const m = A.length, n = A[0].length;
  const method = unquote(args.get('method') ?? 'all').toLowerCase();
  if (!METHODS.includes(method)) throw new Error(`method must be one of: ${METHODS.join(', ')}.`);
  const wants = (name: string) => method === 'all' || method === name;
  const s = stepList();
  const tables: DataTable[] = [], charts: ChartSpec[] = [], warnings: string[] = [];
  const out: Record<string, unknown> = {};
  const errorOf = (B: Matrix) => frobenius(difference(A, B)) / Math.max(1, frobenius(A));
  s.add('The matrix.', 'المصفوفة.', `A \\in \\mathbb{R}^{${m}\\times ${n}}`, `A = ${matrixTex(A)}`);

  const { U, S, V } = svd(A);
  const rank = S.filter((x) => x > 0 && x > Math.max(m, n) * Number.EPSILON * S[0]).length;
  const condition = rank < Math.min(m, n) ? Infinity : S[0] / S[S.length - 1];
  const sigmaMatrix = S.map((x, i) => S.map((_, j) => (i === j ? x : 0)));
  const rebuild = (k: number) => A.map((_, i) => A[0].map((_, j) => { let v = 0; for (let t = 0; t < k; t++) v += U[i][t] * S[t] * V[j][t]; return v; }));
  Object.assign(out, { rank, condition_number: Number.isFinite(condition) ? condition : 'infinite', singular_values: S.map(num), norm_2: S[0], norm_frobenius: frobenius(A), nullity: n - rank });

  if (wants('svd')) {
    const gram = S.length <= 8 ? multiply(transpose(A), A) : null;
    s.add('Singular values are the square roots of the eigenvalues of AᵀA.', 'القيم المفردة هي الجذور التربيعية للقيم الذاتية لـ AᵀA.',
      gram ? `A^{T}A = ${matrixTex(gram)}` : `\\sigma_i = \\sqrt{\\lambda_i(A^{T}A)}`, `\\sigma = \\left(${S.slice(0, 10).map(show).join(',\\; ')}${S.length > 10 ? ', \\ldots' : ''}\\right)`,
      [{ titleEn: 'Computed by one-sided Jacobi rotations (no AᵀA is formed, so accuracy is kept)', titleAr: 'تُحسب بدورانات جاكوبي دون تكوين AᵀA حفاظاً على الدقة', latex: `\\operatorname{rank} A = ${rank},\\quad \\kappa_2 = ${Number.isFinite(condition) ? shortNumber(condition).replace(/e\+?(-?\d+)/, '\\times10^{$1}') : '\\infty'}` }]);
    const error = errorOf(multiply(multiply(U, sigmaMatrix), transpose(V)));
    s.add('Singular value decomposition.', 'تحليل القيم المفردة.', 'A = U\\,\\Sigma\\,V^{T}', `U=${matrixTex(clean(U))},\\; \\Sigma=${matrixTex(sigmaMatrix)},\\; V=${matrixTex(clean(V))}`,
      [{ titleEn: 'Check', titleAr: 'تحقق', latex: `\\frac{\\lVert A - U\\Sigma V^{T}\\rVert_F}{\\max(1,\\lVert A\\rVert_F)} = ${sci(error)}` }]);
    Object.assign(out, { U: clean(U), V: clean(V), Sigma: clean(sigmaMatrix), svd_error: error });
    tables.push(matrixTable('U (left singular vectors)', 'المتجهات المفردة اليسرى U', U), matrixTable('V (right singular vectors)', 'المتجهات المفردة اليمنى V', V));
  }

  if (wants('lu')) {
    const f = lu(A);
    const error = frobenius(difference(multiply(f.P, A), multiply(f.L, f.U))) / Math.max(1, frobenius(A));
    s.add('LU factorisation with partial pivoting.', 'تحليل LU مع التمحور الجزئي.', 'P A = L U', `P=${matrixTex(f.P)},\\; L=${matrixTex(f.L)},\\; U=${matrixTex(f.U)}`,
      [{ titleEn: `Check (${f.swaps} row swaps)`, titleAr: `تحقق (${f.swaps} تبديل صفوف)`, latex: `\\lVert PA - LU\\rVert = ${sci(error)}${f.det === null ? '' : `,\\quad \\det A = (-1)^{${f.swaps}}\\prod u_{ii} = ${show(f.det)}`}` }]);
    Object.assign(out, { P: f.P, L: f.L, U_lu: f.U, det: f.det, lu_error: error });
    tables.push(matrixTable('L (from PA = LU)', 'المصفوفة L', f.L), matrixTable('U (from PA = LU)', 'المصفوفة U من تحليل LU', f.U));
  }

  if (wants('qr')) {
    const f = qr(A);
    const error = errorOf(multiply(f.Q, f.R));
    const orthogonality = frobenius(difference(multiply(transpose(f.Q), f.Q), identity(f.Q[0].length)));
    s.add('QR factorisation (Householder reflections).', 'تحليل QR (انعكاسات هاوسهولدر).', 'A = Q R', `Q=${matrixTex(f.Q)},\\; R=${matrixTex(f.R)}`,
      [{ titleEn: 'Check', titleAr: 'تحقق', latex: `\\lVert A-QR\\rVert = ${sci(error)},\\quad \\lVert Q^{T}Q-I\\rVert = ${sci(orthogonality)}` }]);
    Object.assign(out, { Q: f.Q, R: f.R, qr_error: error });
    tables.push(matrixTable('Q', 'المصفوفة Q', f.Q), matrixTable('R', 'المصفوفة R', f.R));
  }

  if (wants('cholesky')) {
    const f = cholesky(A);
    if ('L' in f) {
      const error = errorOf(multiply(f.L, transpose(f.L)));
      s.add('Cholesky factorisation (A is symmetric positive definite).', 'تحليل تشوليسكي (المصفوفة متماثلة موجبة التعريف).', 'A = L L^{T}', `L = ${matrixTex(f.L)}`, [{ titleEn: 'Check', titleAr: 'تحقق', latex: `\\lVert A - LL^{T}\\rVert = ${sci(error)}` }]);
      Object.assign(out, { cholesky: f.L, cholesky_error: error });
      tables.push(matrixTable('Cholesky factor L', 'عامل تشوليسكي L', f.L));
    } else {
      s.add('Cholesky factorisation is not possible.', 'تحليل تشوليسكي غير ممكن.', 'A = L L^{T}', tex(f.reason));
      out.cholesky = f.reason;
    }
  }

  // pseudo-inverse and least squares come from the SVD
  const pinv = transpose(A).map((_, i) => A.map((_, j) => { let v = 0; for (let t = 0; t < rank; t++) v += (V[i][t] * U[j][t]) / S[t]; return v; }));
  out.pseudo_inverse = clean(pinv);
  if (wants('svd')) {
    s.add(rank === m && m === n ? 'Inverse from the SVD.' : 'Moore-Penrose pseudo-inverse.', rank === m && m === n ? 'المعكوس من تحليل SVD.' : 'المعكوس الزائف (مور-بنروز).', 'A^{+} = V\\,\\Sigma^{+}U^{T}', `A^{+} = ${matrixTex(clean(pinv))}`);
    tables.push(matrixTable('Pseudo-inverse', 'المعكوس الزائف', pinv));
  }
  if (args.get('b')) {
    const raw = (ctx.evaluate(args.get('b')!) as { valueOf: () => unknown }).valueOf();
    const b = Array.isArray(raw) ? raw.flat().map(Number) : [];
    if (b.length !== m || b.some((v) => !Number.isFinite(v))) throw new Error(`b must be a list of ${m} numbers (one per row of A).`);
    const x = pinv.map((r) => r.reduce((t, v, j) => t + v * b[j], 0));
    const residual = Math.hypot(...A.map((r, i) => r.reduce((t, v, j) => t + v * x[j], 0) - b[i]));
    s.add(residual < 1e-8 * Math.max(1, Math.hypot(...b)) ? (rank === n ? 'Solve A x = b.' : 'Solve A x = b (minimum-norm solution).') : 'Least-squares solution of A x = b.', 'حل النظام A x = b (بالمربعات الصغرى إن لم يوجد حل تام).',
      'x = A^{+} b', `x = \\left(${x.map(show).join(',\\; ')}\\right),\\quad \\lVert Ax-b\\rVert = ${residual < 1e-9 ? '0' : shortNumber(residual)}`);
    Object.assign(out, { solution: x.map(num), residual_norm: residual });
    tables.push({ titleEn: 'Solution x', titleAr: 'الحل x', columns: ['i', 'x'], rows: x.map((v, i) => [i + 1, num(v)]) });
  }

  // Eckart–Young: error of every rank-k truncation
  const total = S.reduce((t, x) => t + x * x, 0) || 1;
  const energy = S.map((_, k) => S.slice(0, k + 1).reduce((t, x) => t + x * x, 0) / total);
  tables.unshift({ titleEn: 'Singular values', titleAr: 'القيم المفردة', columns: ['k', 'sigma', 'energy_%', 'rank_k_error'], rows: S.map((x, k) => [k + 1, num(x), Number((100 * energy[k]).toFixed(4)), num(Math.sqrt(S.slice(k + 1).reduce((t, v) => t + v * v, 0)))]) });
  charts.push({ kind: 'xy', titleEn: 'Singular value spectrum', titleAr: 'طيف القيم المفردة', xLabel: 'k', yLabel: 'sigma', series: [{ name: 'sigma', mode: 'line', points: S.map((x, i) => [i + 1, x]) }] });
  charts.push(heatmap('A', 'المصفوفة A', A));
  if (args.get('rank')) {
    const k = Number(ctx.evaluate(args.get('rank')!));
    if (!Number.isInteger(k) || k < 1 || k > S.length) throw new Error(`rank must be an integer from 1 to ${S.length}.`);
    const Ak = rebuild(k);
    const measured = frobenius(difference(A, Ak)), predicted = Math.sqrt(S.slice(k).reduce((t, v) => t + v * v, 0));
    s.add(`Best rank-${k} approximation (Eckart-Young).`, `أفضل تقريب برتبة ${k} (إيكارت-يونغ).`, `A_{${k}} = \\sum_{i=1}^{${k}} \\sigma_i u_i v_i^{T}`, `A_{${k}} = ${matrixTex(clean(Ak))}`,
      [{ titleEn: 'Measured and predicted error agree', titleAr: 'الخطأ المقاس يطابق المتوقع', latex: `\\lVert A-A_{${k}}\\rVert_F = ${shortNumber(measured)} = \\sqrt{\\textstyle\\sum_{i>${k}}\\sigma_i^2} = ${shortNumber(predicted)}` }]);
    Object.assign(out, { approximation: clean(Ak), approximation_error: measured, energy_kept: energy[k - 1] });
    tables.push(matrixTable(`Rank-${k} approximation`, `التقريب برتبة ${k}`, Ak));
    charts.push(heatmap(`Rank-${k} approximation`, `التقريب برتبة ${k}`, Ak));
  }
  if (Number.isFinite(condition) && condition > 1e10) warnings.push('The matrix is ill-conditioned: small changes in the data change solutions a lot.');
  warnings.forEach((w) => s.add('Warning.', 'تنبيه.', tex(w), tex(w)));

  const list = S.slice(0, 6).map(shortNumber).join(', ');
  return {
    schema_version: 1, type: 'ms.matrix-decomposition', titleEn: 'SVD and matrix decomposition', titleAr: 'تحليل المصفوفات',
    headline: `\\sigma = \\left(${S.slice(0, 6).map(show).join(',\\; ')}${S.length > 6 ? ', \\ldots' : ''}\\right),\\; \\operatorname{rank} = ${rank}`,
    summary: `${m}×${n} · rank ${rank} · singular values ${list}`,
    matrix: A, method, ...out, warnings, steps: s.steps, tables, charts, export: asBool(args.get('export'), 'export'),
  };
}
