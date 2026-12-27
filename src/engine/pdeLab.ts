/** A10 finite-difference PDE solvers and A4 transforms. */
import { parse } from 'mathjs';
import { ADVANCED_MATH_FUNCTIONS as F } from './advancedMath';

const fn = (expr: string, name: string) => {
  const c = parse(expr).compile();
  return (t: number) => { const v = Number(c.evaluate({ [name]: t })); if (!Number.isFinite(v)) throw new Error(`"${expr}" is not finite at ${name} = ${t}.`); return v; };
};

/** Heat u_t = c u_xx or wave u_tt = c² u_xx on [0,L], zero Dirichlet ends; the wave starts at rest. */
export function solve1d(kind: 'heat' | 'wave', initial: string, c: number, L: number, tEnd: number, nx: number, nt: number) {
  if (!(c > 0 && L > 0 && tEnd > 0) || !Number.isInteger(nx) || nx < 4 || nx > 200 || !Number.isInteger(nt) || nt < 1 || nt > 20000) throw new Error('Need positive c, L, t; 4 ≤ nx ≤ 200; 1 ≤ nt ≤ 20000.');
  const dx = L / nx, dt = tEnd / nt, ratio = kind === 'heat' ? (c * dt) / dx ** 2 : (c * dt) / dx;
  const limit = kind === 'heat' ? 0.5 : 1;
  if (ratio > limit + 1e-12) throw new Error(`Unstable: ${kind === 'heat' ? 'c·dt/dx²' : 'c·dt/dx'} = ${ratio.toFixed(3)} > ${limit}. Increase nt or reduce nx.`);
  const f = fn(initial, 'x');
  let u = Array.from({ length: nx + 1 }, (_, i) => (i === 0 || i === nx ? 0 : f(i * dx))), prev = u;
  const snapshots = [{ t: 0, u }];
  for (let n = 1; n <= nt; n++) {
    const next = u.map((v, i) => {
      if (i === 0 || i === nx) return 0;
      const lap = u[i + 1] - 2 * v + u[i - 1];
      if (kind === 'heat') return v + ratio * lap;
      return n === 1 ? v + 0.5 * ratio ** 2 * lap : 2 * v - prev[i] + ratio ** 2 * lap;
    });
    prev = u; u = next;
    if (n % Math.ceil(nt / 4) === 0 || n === nt) snapshots.push({ t: n * dt, u });
  }
  return { dx, dt, ratio, snapshots };
}

/** Laplace equation on a square with constant Dirichlet values on the four sides (Gauss–Seidel). */
export function solveLaplace2d(top: number, bottom: number, left: number, right: number, n = 24) {
  const u = Array.from({ length: n + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => (j === 0 ? top : j === n ? bottom : i === 0 ? left : i === n ? right : 0)));
  let change = Infinity, iterations = 0;
  for (; iterations < 5000 && change > 1e-6; iterations++) {
    change = 0;
    for (let j = 1; j < n; j++) for (let i = 1; i < n; i++) {
      const v = (u[j - 1][i] + u[j + 1][i] + u[j][i - 1] + u[j][i + 1]) / 4;
      change = Math.max(change, Math.abs(v - u[j][i])); u[j][i] = v;
    }
  }
  return { grid: u, iterations, change, converged: change <= 1e-6 };
}

/** Table-based symbolic Laplace transform of a sum of terms; anything else returns null. */
export function laplaceSymbolic(expr: string): { F: string; region: string } | null {
  const parts: string[] = [], poles: number[] = [];
  for (const term of expr.replace(/\s+/g, '').split('+')) {
    const m = term.match(/^(?:(-?\d+(?:\.\d+)?)\*)?(?:(1)|t(?:\^(\d))?|(sin|cos)\((?:(\d+(?:\.\d+)?)\*)?t\)|exp\((-?)(?:(\d+(?:\.\d+)?)\*)?t\))$/);
    if (!m) return null;
    const [, k = '1', one, power, trig, w = '1', minus, a = '1'] = m;
    if (!term.includes('exp(')) poles.push(0);
    if (one) parts.push(`${k}/s`);
    else if (trig) parts.push(trig === 'sin' ? `${k}*${w}/(s^2+${Number(w) ** 2})` : `${k}*s/(s^2+${Number(w) ** 2})`);
    else if (term.includes('exp(')) {
      const pole = minus ? -Number(a) : Number(a);
      parts.push(`${k}/(s${pole < 0 ? '+' : '-'}${Math.abs(pole)})`); poles.push(pole);
    } else { const p = Number(power ?? 1); parts.push(`${k}*${[1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880][p]}/s^${p + 1}`); }
  }
  return { F: parts.join(' + '), region: `Re(s) > ${Math.max(...poles)}` };
}

export function transforms(signal: string, samples: number, duration: number, s: number) {
  if (!Number.isInteger(samples) || samples < 8 || samples > 1024 || !(duration > 0)) throw new Error('Need 8–1024 samples and a positive duration.');
  const f = fn(signal, 't');
  const x = Array.from({ length: samples }, (_, i) => f((i * duration) / samples));
  const d = F.dft(x) as { magnitude: number[] };
  const spectrum = d.magnitude.slice(0, Math.floor(samples / 2) + 1);
  const peak = spectrum.indexOf(Math.max(...spectrum));
  return { x, spectrum, peakFrequency: peak / duration, numericLaplace: F.laplace_numeric(signal, s) as number, symbolic: laplaceSymbolic(signal) };
}
