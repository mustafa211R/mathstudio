/** Shared helpers for the linear-algebra topics: reading matrices and writing them as LaTeX. */
import type { Args } from './args';
import type { ChartSpec, DataTable, TopicContext } from './report';
import { externalTable } from './table';
import { niceReal } from './complexAnalysis';

export type Matrix = number[][];
export const MAX_SIZE = 60;

export function readMatrix(fn: string, args: Args, ctx: TopicContext): Matrix {
  const external = externalTable(args, ctx);
  const raw = args.get('matrix');
  if (external && raw) throw new Error(`Use either matrix= or file=/fileURL= in ${fn}(), not both.`);
  let value: unknown;
  if (external) {
    // Columns that are entirely text (row labels) are skipped.
    const keep = external.columns.map((_, j) => j).filter((j) => external.rows.some((r) => typeof r[j] === 'number'));
    value = external.rows.map((r) => keep.map((j) => r[j]));
  } else {
    if (!raw) throw new Error(`Syntax: ${fn}(matrix=[[2, 1], [1, 2]])  or  ${fn}(file="matrix.csv")`);
    try { value = ctx.evaluate(raw); } catch (e) {
      const message = (e as Error).message;
      throw new Error(/dimension/i.test(message) ? 'All matrix rows must have the same length.' : message);
    }
  }
  const plain = (v: unknown): unknown => (v && typeof (v as { toArray?: unknown }).toArray === 'function' ? (v as { toArray: () => unknown }).toArray() : v);
  const outer = plain(value);
  if (!Array.isArray(outer) || !outer.length) throw new Error('matrix must be a list of rows such as [[1, 2], [3, 4]].');
  const rows = outer.map((row) => {
    const r = plain(row);
    if (!Array.isArray(r) || !r.length) throw new Error('matrix must be a list of rows such as [[1, 2], [3, 4]].');
    return r.map((cell) => {
      const n = typeof cell === 'number' ? cell : typeof cell === 'string' && cell.trim() ? Number(cell) : NaN;
      if (!Number.isFinite(n)) throw new Error(`Every matrix entry must be a finite real number (found "${String(cell)}").`);
      return n;
    });
  });
  if (rows.some((r) => r.length !== rows[0].length)) throw new Error('All matrix rows must have the same length.');
  if (rows.length > MAX_SIZE || rows[0].length > MAX_SIZE) throw new Error(`Matrices are limited to ${MAX_SIZE} × ${MAX_SIZE}.`);
  return rows;
}

export const transpose = (A: Matrix): Matrix => A[0].map((_, j) => A.map((r) => r[j]));
export const multiply = (A: Matrix, B: Matrix): Matrix => A.map((r) => B[0].map((_, j) => r.reduce((s, a, k) => s + a * B[k][j], 0)));
export const identity = (n: number): Matrix => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
export const frobenius = (A: Matrix) => Math.hypot(...A.map((r) => Math.hypot(...r)));
export const difference = (A: Matrix, B: Matrix): Matrix => A.map((r, i) => r.map((v, j) => v - B[i][j]));
export const clean = (A: Matrix, scale = 1): Matrix => A.map((r) => r.map((v) => (Math.abs(v) <= 1e-12 * scale ? 0 : v)));
export const isSymmetric = (A: Matrix) => A.length === A[0].length && A.every((r, i) => r.every((v, j) => Math.abs(v - A[j][i]) <= 1e-12 * Math.max(1, Math.abs(v))));

export const show = (v: number) => (Math.abs(v) < 1e-10 ? '0' : niceReal(v));
export const shortNumber = (v: number) => (Math.abs(v) < 1e-10 ? '0' : String(Number(v.toPrecision(5))));
export const num = (v: number) => (Math.abs(v) < 1e-10 ? 0 : Number(v.toPrecision(10)));
export const sci = (v: number) => (v === 0 ? '0' : v.toExponential(2).replace(/e([+-]\d+)/, '\\times 10^{$1}').replace('{+', '{'));

export function matrixTex(A: Matrix): string {
  const rows = A.slice(0, 8).map((r) => `${r.slice(0, 8).map(shortNumber).join(' & ')}${r.length > 8 ? ' & \\cdots' : ''}`);
  if (A.length > 8) rows.push('\\vdots');
  return `\\begin{bmatrix}${rows.join(' \\\\ ')}\\end{bmatrix}`;
}
export const matrixTable = (en: string, ar: string, A: Matrix): DataTable => ({ titleEn: en, titleAr: ar, columns: A[0].map((_, j) => `c${j + 1}`), rows: A.map((r) => r.map(num)) });
export const heatmap = (en: string, ar: string, A: Matrix): ChartSpec => ({ kind: 'heatmap', titleEn: en, titleAr: ar, values: A.map((r) => r.map(num)) });
