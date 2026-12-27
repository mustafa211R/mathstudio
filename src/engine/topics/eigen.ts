/**
 * Topic 5 — Eigenvalues and eigenvectors: characteristic polynomial, shifted QR (Jacobi rotations for
 * symmetric matrices), algebraic and geometric multiplicities, diagonalisation and Gershgorin discs.
 */
import type { Args } from './args';
import { asBool } from './args';
import { stepList, tex, type ChartSpec, type DataTable, type MsReport, type TopicContext } from './report';
import { clean, heatmap, identity, isSymmetric, matrixTex, multiply, num, readMatrix, sci, show, transpose, type Matrix } from './linear';
import { C, c, add, sub, mul, div, abs, conj, csqrt, cShow, cShort } from './cplx';

type CMatrix = C[][];
const toComplex = (A: Matrix): CMatrix => A.map((r) => r.map((v) => c(v)));
const cmul = (A: CMatrix, B: CMatrix): CMatrix => A.map((r) => B[0].map((_, j) => r.reduce((s, a, k) => add(s, mul(a, B[k][j])), c(0))));
const maxAbs = (A: CMatrix) => Math.max(0, ...A.map((r) => Math.max(...r.map(abs))));

/** Basis of the null space by Gauss-Jordan elimination with full pivoting. */
export function nullSpace(M: CMatrix, tol: number): C[][] {
  const A = M.map((r) => r.slice()), n = A[0].length, m = A.length;
  const columns = Array.from({ length: n }, (_, i) => i);
  let rank = 0;
  for (; rank < Math.min(m, n); rank++) {
    let pi = rank, pj = rank, best = 0;
    for (let i = rank; i < m; i++) for (let j = rank; j < n; j++) if (abs(A[i][j]) > best) { best = abs(A[i][j]); pi = i; pj = j; }
    if (best <= tol) break;
    [A[rank], A[pi]] = [A[pi], A[rank]];
    A.forEach((r) => ([r[rank], r[pj]] = [r[pj], r[rank]]));
    [columns[rank], columns[pj]] = [columns[pj], columns[rank]];
    const pivot = A[rank][rank];
    A[rank] = A[rank].map((v) => div(v, pivot));
    for (let i = 0; i < m; i++) if (i !== rank) { const f = A[i][rank]; A[i] = A[i].map((v, j) => sub(v, mul(f, A[rank][j]))); }
  }
  return Array.from({ length: n - rank }, (_, k) => {
    const v = Array.from({ length: n }, () => c(0));
    v[columns[rank + k]] = c(1);
    for (let i = 0; i < rank; i++) v[columns[i]] = mul(c(-1), A[i][rank + k]);
    return v;
  });
}

/** All eigenvalues of a general real matrix: Hessenberg form, then complex shifted QR with deflation. */
function qrEigenvalues(A: Matrix): C[] {
  const n = A.length;
  const H = toComplex(A);
  for (let k = 0; k < n - 2; k++) {
    let p = k + 1;
    for (let i = k + 2; i < n; i++) if (abs(H[i][k]) > abs(H[p][k])) p = i;
    if (abs(H[p][k]) === 0) continue;
    [H[p], H[k + 1]] = [H[k + 1], H[p]];
    H.forEach((r) => ([r[p], r[k + 1]] = [r[k + 1], r[p]]));
    for (let i = k + 2; i < n; i++) {
      const f = div(H[i][k], H[k + 1][k]);
      H[i] = H[i].map((v, j) => sub(v, mul(f, H[k + 1][j])));
      H.forEach((r) => (r[k + 1] = add(r[k + 1], mul(f, r[i]))));
    }
  }
  const values: C[] = [];
  const size = maxAbs(H) || 1;
  let hi = n - 1, iterations = 0;
  while (hi >= 0) {
    if (hi === 0) { values.push(H[0][0]); break; }
    let lo = hi;
    while (lo > 0 && abs(H[lo][lo - 1]) > 1e-15 * (abs(H[lo][lo]) + abs(H[lo - 1][lo - 1]) || size)) lo--;
    if (lo === hi) { values.push(H[hi][hi]); hi--; iterations = 0; continue; }
    if (++iterations > 600) throw new Error('The eigenvalue iteration did not converge for this matrix.');
    // Wilkinson shift, with an occasional exceptional shift to break symmetric cycles
    const a = H[hi - 1][hi - 1], b = H[hi - 1][hi], d = H[hi][hi], e = H[hi][hi - 1];
    const half = mul(sub(a, d), c(0.5));
    const root = csqrt(add(mul(half, half), mul(b, e)));
    const mid = add(d, half);
    const one = add(mid, root), two = sub(mid, root);
    let shift = abs(sub(one, d)) < abs(sub(two, d)) ? one : two;
    if (iterations % 17 === 0) shift = add(d, c(abs(e) * 0.75, abs(e) * 0.43));
    // QR step on the active block by Givens rotations
    for (let i = lo; i <= hi; i++) H[i][i] = sub(H[i][i], shift);
    const rotations: Array<[C, C]> = [];
    for (let i = lo; i < hi; i++) {
      const x = H[i][i], y = H[i + 1][i], r = Math.hypot(abs(x), abs(y));
      const cs: C = r ? c(x.re / r, x.im / r) : c(1), sn: C = r ? c(y.re / r, y.im / r) : c(0);
      rotations.push([cs, sn]);
      for (let j = i; j <= hi; j++) {
        const u = H[i][j], v = H[i + 1][j];
        H[i][j] = add(mul(conj(cs), u), mul(conj(sn), v));
        H[i + 1][j] = sub(mul(cs, v), mul(sn, u));
      }
    }
    rotations.forEach(([cs, sn], k) => {
      const i = lo + k;
      for (let row = lo; row <= Math.min(hi, i + 1); row++) {
        const u = H[row][i], v = H[row][i + 1];
        H[row][i] = add(mul(u, cs), mul(v, sn));
        H[row][i + 1] = sub(mul(v, conj(cs)), mul(u, conj(sn)));
      }
    });
    for (let i = lo; i <= hi; i++) H[i][i] = add(H[i][i], shift);
  }
  return values;
}

/** Jacobi rotations: accurate eigenvalues and orthonormal eigenvectors of a symmetric matrix. */
export function jacobi(A: Matrix): { values: number[]; vectors: number[][] } {
  const n = A.length, D = A.map((r) => r.slice()), V = identity(n);
  const size = Math.max(1e-300, ...A.flat().map(Math.abs));
  for (let sweep = 0; sweep < 60; sweep++) {
    let rotated = false;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(D[p][q]) <= 1e-15 * size) continue;
      rotated = true;
      const z = (D[q][q] - D[p][p]) / (2 * D[p][q]), t = Math.sign(z || 1) / (Math.abs(z) + Math.sqrt(1 + z * z));
      const cs = 1 / Math.sqrt(1 + t * t), sn = cs * t;
      for (let i = 0; i < n; i++) { const x = D[i][p], y = D[i][q]; D[i][p] = cs * x - sn * y; D[i][q] = sn * x + cs * y; }
      for (let i = 0; i < n; i++) { const x = D[p][i], y = D[q][i]; D[p][i] = cs * x - sn * y; D[q][i] = sn * x + cs * y; }
      for (let i = 0; i < n; i++) { const x = V[i][p], y = V[i][q]; V[i][p] = cs * x - sn * y; V[i][q] = sn * x + cs * y; }
    }
    if (!rotated) break;
  }
  return { values: D.map((r, i) => r[i]), vectors: transpose(V) };
}

export interface EigenGroup { value: C; algebraic: number; vectors: C[][] }

/**
 * Merge numerically split repeated eigenvalues. A repeated (defective) eigenvalue of multiplicity k is
 * perturbed like eps^(1/k), so a cluster is accepted only if (A - mean I)^k really has a k-dimensional null space.
 */
export function groupEigenvalues(A: Matrix, raw: C[]): EigenGroup[] {
  const n = A.length, scale = Math.max(1, ...A.flat().map(Math.abs));
  const shifted = (z: C): CMatrix => A.map((r, i) => r.map((v, j) => (i === j ? sub(c(v), z) : c(v))));
  const power = (M: CMatrix, k: number) => { let P = M; for (let i = 1; i < k; i++) P = cmul(P, M); return P; };
  const left = raw.slice();
  const groups: EigenGroup[] = [];
  while (left.length) {
    const seed = left[0];
    let chosen: number[] = [0], mean = seed;
    for (const radius of [8e-2, 2e-2, 4e-3, 8e-4, 1e-4, 1e-6]) {
      const near = left.map((z, i) => ({ z, i })).filter(({ z }) => abs(sub(z, seed)) <= radius * scale);
      if (near.length < 2) continue;
      let m = near.reduce((s, q) => add(s, q.z), c(0));
      m = c(m.re / near.length, Math.abs(m.im / near.length) < 1e-7 * scale ? 0 : m.im / near.length);
      const B = shifted(m), P = power(B, near.length);
      if (nullSpace(P, 1e-8 * Math.max(1, maxAbs(B)) ** near.length).length >= near.length) { chosen = near.map((q) => q.i); mean = m; break; }
    }
    if (Math.abs(mean.im) < 1e-9 * scale) mean = c(mean.re);
    const k = chosen.length;
    for (const i of chosen.sort((a, b) => b - a)) left.splice(i, 1);
    let vectors: C[][] = [];
    for (const tol of [1e-9, 1e-7, 1e-5, 1e-3]) { vectors = nullSpace(shifted(mean), tol * scale); if (vectors.length) break; }
    groups.push({ value: mean, algebraic: k, vectors: vectors.slice(0, k) });
  }
  return groups.sort((a, b) => b.value.re - a.value.re || b.value.im - a.value.im);
}

/** Scale an eigenvector so that its first largest entry is 1. */
function tidy(v: C[]): C[] {
  const top = Math.max(...v.map(abs));
  const pivot = v.find((z) => abs(z) > top * (1 - 1e-8))!;
  return v.map((z) => { const q = div(z, pivot); return c(Math.abs(q.re) < 1e-9 ? 0 : q.re, Math.abs(q.im) < 1e-9 ? 0 : q.im); });
}

export const EIG_PARAMS = { order: ['matrix'], named: ['file', 'fileURL', 'export'] };

export function eigenDecomposition(args: Args, ctx: TopicContext): MsReport {
  const A = readMatrix('eigen_decomposition', args, ctx);
  const n = A.length;
  if (A[0].length !== n) throw new Error(`eigen_decomposition needs a square matrix (this one is ${n}×${A[0].length}). Use matrix_decomposition for rectangular matrices.`);
  const symmetric = isSymmetric(A);
  const scale = Math.max(1, ...A.flat().map(Math.abs));
  const s = stepList();
  const warnings: string[] = [];
  s.add('The matrix.', 'المصفوفة.', `A \\in \\mathbb{R}^{${n}\\times ${n}}`, `A = ${matrixTex(A)}`);

  // Faddeev-LeVerrier (exact in exact arithmetic; reported for small matrices)
  const poly = [1];
  if (n <= 8) {
    let M = A.map((r) => r.map(() => 0));
    for (let k = 1; k <= n; k++) {
      M = multiply(A, M.map((r, i) => r.map((v, j) => v + (i === j ? poly[k - 1] : 0))));
      poly.push(-M.reduce((t, r, i) => t + r[i], 0) / k);
    }
    const terms = poly.map((a, k) => ({ a: Math.abs(a - Math.round(a)) < 1e-7 * Math.max(1, Math.abs(a)) ? Math.round(a) : a, p: n - k }))
      .filter((t) => t.a !== 0)
      .map((t, i) => `${t.a < 0 ? '-' : i ? '+' : ''}${Math.abs(t.a) === 1 && t.p ? '' : show(Math.abs(t.a))}${t.p ? `\\lambda${t.p > 1 ? `^{${t.p}}` : ''}` : ''}`);
    s.add('Characteristic polynomial (Faddeev-LeVerrier).', 'كثيرة الحدود المميزة.', 'p(\\lambda) = \\det(\\lambda I - A)', `p(\\lambda) = ${terms.join(' ')}`);
  }

  let groups: EigenGroup[];
  if (symmetric) {
    const { values, vectors } = jacobi(A);
    const order = values.map((_, i) => i).sort((a, b) => values[b] - values[a]);
    groups = [];
    for (const i of order) {
      const last = groups.at(-1);
      if (last && Math.abs(last.value.re - values[i]) < 1e-9 * scale) { last.algebraic++; last.vectors.push(vectors[i].map((v) => c(v))); }
      else groups.push({ value: c(values[i]), algebraic: 1, vectors: [vectors[i].map((v) => c(v))] });
    }
  } else groups = groupEigenvalues(A, qrEigenvalues(A));

  const list = groups.flatMap((g) => Array.from({ length: g.algebraic }, () => g.value));
  s.add(symmetric ? 'A is symmetric: Jacobi rotations give real eigenvalues and orthogonal eigenvectors.' : 'Roots of p: shifted QR iteration.', symmetric ? 'المصفوفة متماثلة: دورانات جاكوبي تعطي قيماً حقيقية ومتجهات متعامدة.' : 'جذور كثيرة الحدود بطريقة QR ذات الإزاحة.',
    'p(\\lambda) = 0', `\\lambda \\in \\left\\{${groups.map((g) => `${ctx.toTex(cShow(g.value))}${g.algebraic > 1 ? `\\;(\\times ${g.algebraic})` : ''}`).join(',\\; ')}\\right\\}`);

  const rows: Array<Array<string | number>> = [];
  const pairs: Array<{ value: C; vector: C[] }> = [];
  const vectorSteps = groups.map((g) => {
    const vectors = g.vectors.map(tidy);
    vectors.forEach((v) => {
      const residual = Math.hypot(...A.map((r, i) => abs(sub(r.reduce((t, a, j) => add(t, mul(c(a), v[j])), c(0)), mul(g.value, v[i])))));
      pairs.push({ value: g.value, vector: v });
      rows.push([cShow(g.value), `[${v.map(cShow).join(', ')}]`, g.algebraic, g.vectors.length, Number(residual.toExponential(2))]);
      if (residual > 1e-6 * scale * Math.hypot(...v.map(abs))) warnings.push(`Large residual for λ = ${cShow(g.value)}: the matrix is ill-conditioned there.`);
    });
    return {
      titleEn: `λ = ${cShow(g.value)}: algebraic ${g.algebraic}, geometric ${g.vectors.length}`, titleAr: `λ = ${cShow(g.value)}: جبري ${g.algebraic}، هندسي ${g.vectors.length}`,
      latex: `(A - ${ctx.toTex(`(${cShow(g.value)})`)} I)v = 0 \\Rightarrow ${vectors.map((v, i) => `v_{${i + 1}} = \\left(${v.map((z) => ctx.toTex(cShort(z))).join(',\\; ')}\\right)`).join(',\\quad ')}`,
    };
  });
  s.add('Solve (A − λI)v = 0 for each eigenvalue.', 'حل (A − λI)v = 0 لكل قيمة ذاتية.', '(A-\\lambda I)\\,v = 0', tex(`${pairs.length} independent eigenvector(s)`), vectorSteps);

  const diagonalizable = pairs.length === n;
  if (diagonalizable) {
    const P: CMatrix = Array.from({ length: n }, (_, i) => pairs.map((p) => p.vector[i]));
    const D: CMatrix = pairs.map((p, i) => pairs.map((_, j) => (i === j ? p.value : c(0))));
    const error = maxAbs(cmul(toComplex(A), P).map((r, i) => r.map((v, j) => sub(v, cmul([P[i]], D)[0][j]))));
    const mt = (M: CMatrix) => (n <= 6 ? `\\begin{bmatrix}${M.map((r) => r.map((z) => ctx.toTex(cShort(z))).join(' & ')).join(' \\\\ ')}\\end{bmatrix}` : tex('see the eigenvector table'));
    s.add('A is diagonalisable.', 'المصفوفة قابلة للتقطير.', 'A = P D P^{-1}', `P = ${mt(P)},\\; D = ${mt(D)}`, [{ titleEn: 'Check', titleAr: 'تحقق', latex: `\\max\\lvert AP - PD\\rvert = ${sci(error)}` }]);
  } else s.add('A is defective: it is NOT diagonalisable (a Jordan form is needed).', 'المصفوفة معيبة: غير قابلة للتقطير (تحتاج صيغة جوردان).', `\\sum \\dim\\ker(A-\\lambda I) = ${pairs.length} < ${n}`,
    groups.map((g) => `${g.vectors.length}\\ ${tex(`Jordan block(s) for`)}\\ \\lambda = ${ctx.toTex(cShow(g.value))}`).join(',\\; '));

  const trace = A.reduce((t, r, i) => t + r[i], 0);
  const sum = list.reduce(add, c(0)), product = list.reduce(mul, c(1));
  const radius = Math.max(...list.map(abs));
  s.add('Checks: sum and product of the eigenvalues.', 'تحقق: مجموع وحاصل ضرب القيم الذاتية.', `\\sum\\lambda_i = \\operatorname{tr}A = ${show(trace)},\\quad \\prod\\lambda_i = \\det A`,
    `\\sum\\lambda_i = ${ctx.toTex(cShow(sum))},\\quad \\det A = ${ctx.toTex(cShow(product))},\\quad \\rho(A) = ${show(radius)}`);
  const real = list.every((z) => z.im === 0);
  const definiteness = !symmetric ? 'not symmetric' : list.every((z) => z.re > 1e-10 * scale) ? 'positive definite' : list.every((z) => z.re >= -1e-10 * scale) ? 'positive semidefinite' : list.every((z) => z.re < -1e-10 * scale) ? 'negative definite' : list.every((z) => z.re <= 1e-10 * scale) ? 'negative semidefinite' : 'indefinite';

  // eigenvalues and Gershgorin discs in the complex plane
  const discs: Array<[number, number] | null> = [];
  A.forEach((r, i) => {
    const rad = r.reduce((t, v, j) => (i === j ? t : t + Math.abs(v)), 0);
    for (let k = 0; k <= 90; k++) discs.push([r[i] + rad * Math.cos((2 * Math.PI * k) / 90), rad * Math.sin((2 * Math.PI * k) / 90)]);
    discs.push(null);
  });
  const charts: ChartSpec[] = [
    { kind: 'xy', equal: true, titleEn: 'Eigenvalues inside the Gershgorin discs', titleAr: 'القيم الذاتية داخل أقراص غيرشغورين', xLabel: 'Re', yLabel: 'Im', series: [{ name: 'discs', mode: 'line', points: discs }, { name: 'eigenvalues', mode: 'points', points: list.map((z) => [z.re, z.im]) }] },
    heatmap('A', 'المصفوفة A', A),
  ];
  warnings.forEach((w) => s.add('Warning.', 'تنبيه.', tex(w), tex(w)));
  const tables: DataTable[] = [
    { titleEn: 'Eigenvalues and eigenvectors', titleAr: 'القيم والمتجهات الذاتية', columns: ['eigenvalue', 'eigenvector', 'algebraic', 'geometric', 'residual'], rows },
  ];

  return {
    schema_version: 1, type: 'ms.eigen', titleEn: 'Eigenvalues and eigenvectors', titleAr: 'القيم والمتجهات الذاتية',
    headline: `\\lambda = \\left(${groups.slice(0, 6).flatMap((g) => Array.from({ length: Math.min(g.algebraic, 6) }, () => ctx.toTex(cShow(g.value)))).join(',\\; ')}\\right)`,
    summary: `λ = ${list.slice(0, 8).map(cShow).join(', ')} · ${diagonalizable ? 'diagonalisable' : 'defective'}`,
    matrix: A, symmetric, diagonalizable, definiteness, real_spectrum: real,
    eigenvalues: list.map(cShow), eigenvalues_numeric: list.map((z) => [num(z.re), num(z.im)]),
    eigenvectors: pairs.map((p) => p.vector.map(cShow)),
    multiplicities: groups.map((g) => ({ value: cShow(g.value), algebraic: g.algebraic, geometric: g.vectors.length })),
    characteristic_polynomial: n <= 8 ? clean([poly])[0] : [], trace, determinant: cShow(product), spectral_radius: radius,
    warnings, steps: s.steps, tables, charts, export: asBool(args.get('export'), 'export'),
  };
}
