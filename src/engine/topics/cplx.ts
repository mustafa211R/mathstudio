/** Minimal complex arithmetic shared by the eigenvalue and transform topics. */
import { niceReal, niceComplex } from './complexAnalysis';

export interface C { re: number; im: number }
export const c = (re: number, im = 0): C => ({ re, im });
export const add = (a: C, b: C) => c(a.re + b.re, a.im + b.im);
export const sub = (a: C, b: C) => c(a.re - b.re, a.im - b.im);
export const mul = (a: C, b: C) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
export const div = (a: C, b: C) => { const d = b.re * b.re + b.im * b.im; return c((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
export const abs = (a: C) => Math.hypot(a.re, a.im);
export const conj = (a: C) => c(a.re, -a.im);
export const scale = (a: C, k: number) => c(a.re * k, a.im * k);
export const cexp = (a: C) => c(Math.exp(a.re) * Math.cos(a.im), Math.exp(a.re) * Math.sin(a.im));
export const csqrt = (a: C) => { const r = abs(a); return c(Math.sqrt(Math.max(0, (r + a.re) / 2)), (a.im < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (r - a.re) / 2))); };
/** Snap values that are within rounding error of zero. */
const snap = (z: C) => c(Math.abs(z.re) < 1e-9 ? 0 : z.re, Math.abs(z.im) < 1e-9 ? 0 : z.im);
export const cShow = (z: C) => niceComplex(snap(z));
export const cShort = (z: C) => {
  const q = snap(z);
  const f = (v: number) => { const n = niceReal(v); return n.length > 7 ? String(Number(v.toPrecision(4))) : n; };
  if (q.im === 0) return f(q.re);
  const im = f(Math.abs(q.im)), tail = im === '1' ? 'i' : `${im}*i`;
  return q.re === 0 ? `${q.im < 0 ? '-' : ''}${tail}` : `${f(q.re)} ${q.im < 0 ? '-' : '+'} ${tail}`;
};
