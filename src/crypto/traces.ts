/**
 * Educational step-by-step traces. Each re-runs the algorithm on ONE block with every intermediate
 * value kept; scripts/test-crypto.ts checks the final value against the library used for real work.
 */
import { utf8, toHex, concat } from './core';

export interface TraceStep { stage: string; label: string; values: [string, string][] }

/* ---------------- AES ---------------- */
const xt = (a: number) => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
const gmul = (a: number, b: number) => { let r = 0; while (b) { if (b & 1) r ^= a; a = xt(a); b >>= 1; } return r; };
export const SBOX: number[] = (() => {
  const inv = new Array(256).fill(0);
  for (let a = 1; a < 256; a++) for (let b = 1; b < 256; b++) if (gmul(a, b) === 1) { inv[a] = b; break; }
  const rot = (x: number, n: number) => ((x << n) | (x >> (8 - n))) & 0xff;
  return inv.map((x) => x ^ rot(x, 1) ^ rot(x, 2) ^ rot(x, 3) ^ rot(x, 4) ^ 0x63);
})();
export function aesExpandKey(key: Uint8Array): Uint8Array[] {
  const nk = key.length / 4, nr = nk + 6, w: number[][] = [];
  if (![4, 6, 8].includes(nk)) throw new Error('AES keys are 16, 24 or 32 bytes.');
  let rcon = 1;
  for (let i = 0; i < 4 * (nr + 1); i++) {
    if (i < nk) { w.push(Array.from(key.subarray(4 * i, 4 * i + 4))); continue; }
    let t = w[i - 1].slice();
    if (i % nk === 0) { t = [t[1], t[2], t[3], t[0]].map((x) => SBOX[x]); t[0] ^= rcon; rcon = xt(rcon); }
    else if (nk > 6 && i % nk === 4) t = t.map((x) => SBOX[x]);
    w.push(t.map((x, j) => x ^ w[i - nk][j]));
  }
  return Array.from({ length: nr + 1 }, (_, r) => Uint8Array.from(w.slice(4 * r, 4 * r + 4).flat()));
}
/** state is column-major, as in FIPS-197 */
export function traceAesBlock(block: Uint8Array, key: Uint8Array): { steps: TraceStep[]; out: Uint8Array } {
  const rk = aesExpandKey(key), nr = rk.length - 1;
  let s: Uint8Array = Uint8Array.from(block);
  const steps: TraceStep[] = [
    { stage: 'input', label: 'State', values: [['block', toHex(s)]] },
    { stage: 'expand', label: `Key expansion (${key.length * 8}-bit, ${nr} rounds)`, values: [['round keys', String(nr + 1)], ['key bytes', '•••• (masked)']] },
  ];
  const step = (stage: string, label: string, next: Uint8Array) => { steps.push({ stage, label, values: [['in', toHex(s)], ['out', toHex(next)]] }); s = next; };
  const add = (r: number) => s.map((v, i) => v ^ rk[r][i]);
  step('ark0', 'Initial AddRoundKey', add(0));
  for (let r = 1; r <= nr; r++) {
    step('sub', `Round ${r} · SubBytes`, s.map((v) => SBOX[v]));
    step('shift', `Round ${r} · ShiftRows`, Uint8Array.from({ length: 16 }, (_, i) => s[(i + 4 * (i % 4)) % 16]));
    if (r < nr) {
      const m = new Uint8Array(16);
      for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) {
        const a = (k: number) => s[4 * c + ((row + k) % 4)];
        m[4 * c + row] = gmul(a(0), 2) ^ gmul(a(1), 3) ^ a(2) ^ a(3);
      }
      step('mix', `Round ${r} · MixColumns`, m);
    }
    step('ark', `Round ${r} · AddRoundKey${r === nr ? ' (final, no MixColumns)' : ''}`, add(r));
  }
  return { steps, out: s };
}

/* ---------------- DES ---------------- */
const T = (s: string) => s.split(' ').map(Number);
const IP = T('58 50 42 34 26 18 10 2 60 52 44 36 28 20 12 4 62 54 46 38 30 22 14 6 64 56 48 40 32 24 16 8 57 49 41 33 25 17 9 1 59 51 43 35 27 19 11 3 61 53 45 37 29 21 13 5 63 55 47 39 31 23 15 7');
const FP = (() => { const f = new Array(64); IP.forEach((v, i) => { f[v - 1] = i + 1; }); return f as number[]; })();
const E = T('32 1 2 3 4 5 4 5 6 7 8 9 8 9 10 11 12 13 12 13 14 15 16 17 16 17 18 19 20 21 20 21 22 23 24 25 24 25 26 27 28 29 28 29 30 31 32 1');
const P = T('16 7 20 21 29 12 28 17 1 15 23 26 5 18 31 10 2 8 24 14 32 27 3 9 19 13 30 6 22 11 4 25');
const PC1 = T('57 49 41 33 25 17 9 1 58 50 42 34 26 18 10 2 59 51 43 35 27 19 11 3 60 52 44 36 63 55 47 39 31 23 15 7 62 54 46 38 30 22 14 6 61 53 45 37 29 21 13 5 28 20 12 4');
const PC2 = T('14 17 11 24 1 5 3 28 15 6 21 10 23 19 12 4 26 8 16 7 27 20 13 2 41 52 31 37 47 55 30 40 51 45 33 48 44 49 39 56 34 53 46 42 50 36 29 32');
const SHIFTS = T('1 1 2 2 2 2 2 2 1 2 2 2 2 2 2 1');
const S = [
  '14 4 13 1 2 15 11 8 3 10 6 12 5 9 0 7 0 15 7 4 14 2 13 1 10 6 12 11 9 5 3 8 4 1 14 8 13 6 2 11 15 12 9 7 3 10 5 0 15 12 8 2 4 9 1 7 5 11 3 14 10 0 6 13',
  '15 1 8 14 6 11 3 4 9 7 2 13 12 0 5 10 3 13 4 7 15 2 8 14 12 0 1 10 6 9 11 5 0 14 7 11 10 4 13 1 5 8 12 6 9 3 2 15 13 8 10 1 3 15 4 2 11 6 7 12 0 5 14 9',
  '10 0 9 14 6 3 15 5 1 13 12 7 11 4 2 8 13 7 0 9 3 4 6 10 2 8 5 14 12 11 15 1 13 6 4 9 8 15 3 0 11 1 2 12 5 10 14 7 1 10 13 0 6 9 8 7 4 15 14 3 11 5 2 12',
  '7 13 14 3 0 6 9 10 1 2 8 5 11 12 4 15 13 8 11 5 6 15 0 3 4 7 2 12 1 10 14 9 10 6 9 0 12 11 7 13 15 1 3 14 5 2 8 4 3 15 0 6 10 1 13 8 9 4 5 11 12 7 2 14',
  '2 12 4 1 7 10 11 6 8 5 3 15 13 0 14 9 14 11 2 12 4 7 13 1 5 0 15 10 3 9 8 6 4 2 1 11 10 13 7 8 15 9 12 5 6 3 0 14 11 8 12 7 1 14 2 13 6 15 0 9 10 4 5 3',
  '12 1 10 15 9 2 6 8 0 13 3 4 14 7 5 11 10 15 4 2 7 12 9 5 6 1 13 14 0 11 3 8 9 14 15 5 2 8 12 3 7 0 4 10 1 13 11 6 4 3 2 12 9 5 15 10 11 14 1 7 6 0 8 13',
  '4 11 2 14 15 0 8 13 3 12 9 7 5 10 6 1 13 0 11 7 4 9 1 10 14 3 5 12 2 15 8 6 1 4 11 13 12 3 7 14 10 15 6 8 0 5 9 2 6 11 13 8 1 4 10 7 9 5 0 15 14 2 3 12',
  '13 2 8 4 6 15 11 1 10 9 3 14 5 0 12 7 1 15 13 8 10 3 7 4 12 5 6 11 0 14 9 2 7 11 4 1 9 12 14 2 0 6 10 13 15 3 5 8 2 1 14 7 4 10 8 13 15 12 9 0 3 5 6 11',
].map(T);
const bitsOf = (b: Uint8Array) => Array.from(b).flatMap((x) => Array.from({ length: 8 }, (_, i) => (x >> (7 - i)) & 1));
const bytesOf = (bits: number[]) => Uint8Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(8 * i, 8 * i + 8).reduce((v, b) => v * 2 + b, 0));
const perm = (bits: number[], table: number[]) => table.map((i) => bits[i - 1]);
const hx = (bits: number[]) => { let s = ''; for (let i = 0; i < bits.length; i += 4) s += bits.slice(i, i + 4).reduce((v, b) => v * 2 + b, 0).toString(16); return s; };
export function traceDesBlock(block: Uint8Array, key: Uint8Array, decrypt = false): { steps: TraceStep[]; out: Uint8Array } {
  if (block.length !== 8 || key.length !== 8) throw new Error('DES needs an 8-byte block and an 8-byte key.');
  const k56 = perm(bitsOf(key), PC1);
  let c = k56.slice(0, 28), d = k56.slice(28);
  const ip = perm(bitsOf(block), IP);
  let L = ip.slice(0, 32), R = ip.slice(32);
  const steps: TraceStep[] = [
    { stage: 'ip', label: 'Initial permutation', values: [['in', toHex(block)], ['out', hx(ip)]] },
    { stage: 'split', label: 'Split into halves', values: [['L0', hx(L)], ['R0', hx(R)]] },
  ];
  const keys = SHIFTS.map((shift) => {
    c = [...c.slice(shift), ...c.slice(0, shift)];
    d = [...d.slice(shift), ...d.slice(0, shift)];
    return perm([...c, ...d], PC2);
  });
  if (decrypt) keys.reverse(); // same Feistel network, subkeys K16..K1
  for (let r = 0; r < 16; r++) {
    const ex = perm(R, E);
    const mixed = xorBits(ex, keys[r]);
    const sub = S.flatMap((box, i) => {
      const g = mixed.slice(6 * i, 6 * i + 6);
      const v = box[(g[0] * 2 + g[5]) * 16 + g.slice(1, 5).reduce((a, b) => a * 2 + b, 0)];
      return [8, 4, 2, 1].map((m) => (v & m ? 1 : 0));
    });
    const f = perm(sub, P);
    const n = r + 1;
    steps.push({ stage: 'expand', label: `Round ${n} · Expansion E`, values: [['R', hx(R)], ['E(R) 48-bit', hx(ex)]] });
    steps.push({ stage: 'keymix', label: `Round ${n} · Key mixing (K${decrypt ? 17 - n : n})`, values: [['E(R) ⊕ K', hx(mixed)], ['subkey', '•••• (masked)']] });
    steps.push({ stage: 'sbox', label: `Round ${n} · S-boxes`, values: [['in 48-bit', hx(mixed)], ['out 32-bit', hx(sub)]] });
    steps.push({ stage: 'perm', label: `Round ${n} · Permutation P`, values: [['f(R,K)', hx(f)]] });
    [L, R] = [R, xorBits(L, f)];
    steps.push({ stage: 'swap', label: `Round ${n} · XOR and swap`, values: [['L', hx(L)], ['R', hx(R)]] });
  }
  const out = bytesOf(perm([...R, ...L], FP));
  steps.push({ stage: 'fp', label: 'Final permutation', values: [['R16‖L16', hx([...R, ...L])], ['block', toHex(out)]] });
  return { steps, out };
}
function xorBits(a: number[], b: number[]) { return a.map((x, i) => x ^ b[i]); }

/* ---------------- SHA-256 and MD5 (every block computed; the first MAX_TRACE_BLOCKS traced) ---------------- */
export const MAX_TRACE_BLOCKS = 16;
export function mdPad(data: Uint8Array, littleEndian: boolean): Uint8Array {
  const total = Math.ceil((data.length + 9) / 64) * 64;
  const out = concat(data, new Uint8Array(total - data.length));
  out[data.length] = 0x80;
  const dv = new DataView(out.buffer), bits = data.length * 8;
  dv.setUint32(total - (littleEndian ? 8 : 4), bits >>> 0, littleEndian);
  dv.setUint32(total - (littleEndian ? 4 : 8), Math.floor(bits / 2 ** 32), littleEndian);
  return out;
}
const h8 = (x: number) => (x >>> 0).toString(16).padStart(8, '0');
const primes = (n: number) => { const p: number[] = []; for (let i = 2; p.length < n; i++) if (p.every((q) => i % q)) p.push(i); return p; };
const frac = (x: number) => Math.floor((x - Math.floor(x)) * 2 ** 32) >>> 0;
const K256 = primes(64).map((p) => frac(Math.cbrt(p)));
const H256 = primes(8).map((p) => frac(Math.sqrt(p)));
const rotr = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0;
const rotl = (x: number, n: number) => ((x << n) | (x >>> (32 - n))) >>> 0;

export function traceSha256(data: Uint8Array): { steps: TraceStep[]; out: Uint8Array } {
  const msg = mdPad(data, false), dv = new DataView(msg.buffer), H = H256.slice();
  const steps: TraceStep[] = [{ stage: 'pad', label: 'Padding', values: [['message bytes', String(data.length)], ['padded bytes', String(msg.length)], ['blocks', String(msg.length / 64)], ['block 1', toHex(msg.subarray(0, 64))]] }];
  for (let off = 0; off < msg.length; off += 64) {
    const show = off < 64 * MAX_TRACE_BLOCKS, no = off / 64 + 1;
    const W = Array.from({ length: 16 }, (_, i) => dv.getUint32(off + 4 * i));
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W.push((W[t - 16] + s0 + W[t - 7] + s1) >>> 0);
    }
    if (show) steps.push({ stage: 'schedule', label: `Block ${no} · Message schedule`, values: [['W0..W15', W.slice(0, 16).map(h8).join(' ')], ['W16..W63', W.slice(16).map(h8).join(' ')]] });
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const T1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[t] + W[t]) >>> 0;
      const T2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + T1) >>> 0; d = c; c = b; b = a; a = (T1 + T2) >>> 0;
      if (show) steps.push({ stage: 'round', label: `Block ${no} · Compression round ${t}`, values: [['W', h8(W[t])], ['K', h8(K256[t])], ['T1', h8(T1)], ['T2', h8(T2)], ['a b c d', [a, b, c, d].map(h8).join(' ')], ['e f g h', [e, f, g, h].map(h8).join(' ')]] });
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) >>> 0; });
    if (show) steps.push({ stage: 'update', label: `Block ${no} · Add to hash state`, values: [['H', H.map(h8).join(' ')]] });
  }
  const out = new Uint8Array(32), o = new DataView(out.buffer);
  H.forEach((v, i) => o.setUint32(4 * i, v));
  steps.push({ stage: 'digest', label: 'Digest', values: [['SHA-256', toHex(out)]] });
  return { steps, out };
}

const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
export function traceMd5(data: Uint8Array): { steps: TraceStep[]; out: Uint8Array } {
  const msg = mdPad(data, true), dv = new DataView(msg.buffer);
  const H = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  const steps: TraceStep[] = [{ stage: 'pad', label: 'Padding', values: [['message bytes', String(data.length)], ['padded bytes', String(msg.length)], ['block 1', toHex(msg.subarray(0, 64))]] }];
  for (let off = 0; off < msg.length; off += 64) {
    const show = off < 64 * MAX_TRACE_BLOCKS, no = off / 64 + 1;
    const M = Array.from({ length: 16 }, (_, i) => dv.getUint32(off + 4 * i, true));
    if (show) steps.push({ stage: 'words', label: `Block ${no} · Little-endian words`, values: [['M0..M15', M.map(h8).join(' ')]] });
    let [a, b, c, d] = H;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      const f = r === 0 ? (b & c) | (~b & d) : r === 1 ? (d & b) | (~d & c) : r === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = r === 0 ? i : r === 1 ? (5 * i + 1) % 16 : r === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const k = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
      const next = (b + rotl((a + f + k + M[g]) >>> 0, MD5_S[r * 4 + (i % 4)])) >>> 0;
      [a, d, c, b] = [d, c, b, next];
      if (show) steps.push({ stage: `r${r + 1}`, label: `Block ${no} · Round ${r + 1} · operation ${i + 1}`, values: [['g', String(g)], ['K', h8(k)], ['a b c d', [a, b, c, d].map(h8).join(' ')]] });
    }
    [a, b, c, d].forEach((v, i) => { H[i] = (H[i] + v) >>> 0; });
    if (show) steps.push({ stage: 'update', label: `Block ${no} · Add to state`, values: [['A B C D', H.map(h8).join(' ')]] });
  }
  const out = new Uint8Array(16), o = new DataView(out.buffer);
  H.forEach((v, i) => o.setUint32(4 * i, v, true));
  steps.push({ stage: 'digest', label: 'Digest', values: [['MD5', toHex(out)]] });
  return { steps, out };
}

/* ---------------- Caesar / Base64 ---------------- */
export function traceCaesar(input: string, output: string, shift: number, decrypt: boolean, alphabet: string): TraceStep[] {
  const letters = Array.from(alphabet), n = letters.length, chars = Array.from(input), out = Array.from(output);
  const pos = (ch: string) => { const i = letters.indexOf(ch); return i >= 0 ? i : letters.indexOf(ch.toUpperCase()); };
  const pages = (stage: string, label: string, value: (ch: string, i: number) => string): TraceStep[] =>
    Array.from({ length: Math.max(1, Math.ceil(chars.length / 24)) }, (_, p) => ({ stage, label: `${label} (${p * 24 + 1}–${Math.min(chars.length, p * 24 + 24)} / ${chars.length})`, values: chars.slice(p * 24, p * 24 + 24).map((ch, i): [string, string] => [ch, value(ch, p * 24 + i)]) }));
  return [
    ...pages('map', 'Characters → positions', (ch) => String(pos(ch))),
    ...pages('shift', 'Shift modulo n', (ch, i) => (pos(ch) < 0 ? 'unchanged' : `(${pos(ch)} ${decrypt ? '−' : '+'} ${shift}) mod ${n} = ${pos(out[i])}`)),
    ...pages('out', 'Positions → characters', (_, i) => out[i]),
  ];
}
export function traceBase64(data: Uint8Array, encoded: string): TraceStep[] {
  // 12 bytes per page is a multiple of 3, so every page maps to exactly 16 output characters.
  const pages = Array.from({ length: Math.max(1, Math.ceil(data.length / 12)) }, (_, p) => {
    const bytes = data.subarray(p * 12, p * 12 + 12);
    const bits = Array.from(bytes, (x) => x.toString(2).padStart(8, '0')).join('');
    return { p, bytes, bits, groups: bits.match(/.{1,6}/g) ?? [], range: `(${p + 1})` };
  });
  return [
    ...pages.map(({ bytes, range }): TraceStep => ({ stage: 'bytes', label: `Bytes ${range}`, values: [['hex', toHex(bytes)], ['total bytes', String(data.length)]] })),
    ...pages.map(({ bits, range }): TraceStep => ({ stage: 'bits', label: `8-bit grouping ${range}`, values: [['bits', bits.replace(/.{8}/g, '$& ').trim()]] })),
    ...pages.map(({ p, groups, range }): TraceStep => ({ stage: 'six', label: `6-bit groups ${range}`, values: groups.map((g, i): [string, string] => [g.padEnd(6, '0'), `${parseInt(g.padEnd(6, '0'), 2)} → ${encoded[p * 16 + i]}`]) })),
    { stage: 'pad', label: 'Padding', values: [['remainder bytes', String(data.length % 3)], ['= signs', String((3 - (data.length % 3)) % 3)], ['output', encoded]] },
  ];
}
export const firstBlock = (text: string, size: number): Uint8Array => {
  const out = new Uint8Array(size);
  out.set(utf8(text).subarray(0, size));
  return out;
};
