/** Turns a finished operation into trace steps, using real values where the algorithm can be re-traced. */
import * as C from './core';
import { traceAesBlock, traceDesBlock, traceSha256, traceMd5, traceCaesar, traceBase64, type TraceStep } from './traces';

export interface TraceStepEx extends TraceStep { secret?: boolean }
export interface Trace { steps: TraceStepEx[]; real: boolean }
export interface Run { algorithm: string; decrypt: boolean; input: string; output: string; password: string; shift: number; alphabet: string; key?: Uint8Array }

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const xor = (a: Uint8Array, b: Uint8Array) => a.map((v, i) => v ^ (b[i] ?? 0));

/** Non-secret parameters of the operation, safe to display. */
export function publicParams(r: Run): [string, string][] {
  if (r.algorithm === 'aes') {
    const b = C.fromB64(r.decrypt ? r.input : r.output);
    return [['salt', C.toHex(b.subarray(4, 20))], ['nonce', C.toHex(b.subarray(20, 32))], ['tag', C.toHex(b.subarray(-16))]];
  }
  if (r.algorithm === 'des') return [['IV', (r.decrypt ? r.input : r.output).replace(/\s+/g, '').slice(0, 16)]];
  if (r.algorithm === 'bcrypt' && r.output.startsWith('$2')) return [['cost', r.output.slice(4, 6)], ['salt', r.output.slice(7, 29)]];
  return [];
}

/** Textbook RSA with tiny numbers, for teaching only; real operations use RSA-OAEP. */
export const RSA_TOY: [string, string][] = [['p, q (toy)', '61, 53'], ['n = p·q', '3233'], ['e, d', '17, 2753'], ['c = 65^17 mod 3233', '2790'], ['m = 2790^2753 mod 3233', '65']];

export function buildTrace(r: Run, stageIds: string[]): Trace {
  const data = C.utf8(r.input);
  if (r.algorithm === 'sha256') return { steps: traceSha256(data).steps, real: true };
  if (r.algorithm === 'md5') return { steps: traceMd5(data).steps, real: true };
  if (r.algorithm === 'caesar') return { steps: traceCaesar(r.input, r.output, r.shift, r.decrypt, r.alphabet), real: true };
  if (r.algorithm === 'base64') {
    const bytes = r.decrypt ? C.fromB64(r.input) : data;
    return { steps: traceBase64(bytes, C.toB64(bytes)), real: true };
  }
  if (r.algorithm === 'aes' && r.key) {
    const packed = C.fromB64(r.decrypt ? r.input : r.output);
    const salt = packed.subarray(4, 20), nonce = packed.subarray(20, 32), body = packed.subarray(32, -16), tag = packed.subarray(-16);
    const counter = C.concat(nonce, Uint8Array.of(0, 0, 0, 2));
    const block = traceAesBlock(counter, r.key);
    const first = body.subarray(0, 16);
    const mixed = xor(first, block.out);
    const plain = C.utf8(r.decrypt ? r.output : r.input).subarray(0, 16);
    if (!same(r.decrypt ? mixed : xor(plain, block.out), r.decrypt ? plain : first)) throw new Error('Internal check failed: the trace does not match the library output.');
    // Everything after the counter block depends on the key, so it is marked secret.
    const steps: TraceStepEx[] = [
      { stage: 'kdf', label: 'Argon2id', values: [['salt', C.toHex(salt)], ['key', '•••• (256-bit, masked)']] },
      ...block.steps.map((s) => ({ ...s, secret: s.stage !== 'input' && s.stage !== 'expand' })),
      { stage: 'xor', label: 'First 16 bytes', secret: true, values: [['keystream', C.toHex(block.out.subarray(0, first.length))], [r.decrypt ? 'ciphertext' : 'plaintext', C.toHex(r.decrypt ? first : plain)], [r.decrypt ? 'plaintext' : 'ciphertext', C.toHex(r.decrypt ? mixed : first)]] },
      { stage: 'tag', label: r.decrypt ? 'Tag verified' : 'Tag generated', values: [['nonce', C.toHex(nonce)], ['tag', C.toHex(tag)]] },
    ];
    return { steps, real: true };
  }
  if (r.algorithm === 'des') {
    const bytes = C.fromHex(r.decrypt ? r.input : r.output);
    const iv = bytes.subarray(0, 8), c1 = bytes.subarray(8, 16);
    const plain = C.utf8(r.decrypt ? r.output : r.input);
    const p1 = new Uint8Array(8).fill(8 - Math.min(8, plain.length)); // PKCS#7
    p1.set(plain.subarray(0, 8));
    const before = xor(p1, iv);
    const run = traceDesBlock(r.decrypt ? c1 : before, C.utf8(r.password), r.decrypt);
    if (!same(run.out, r.decrypt ? before : c1)) throw new Error('Internal check failed: the trace does not match the library output.');
    const steps: TraceStepEx[] = run.steps.map((s) => ({ ...s, secret: true }));
    // CBC: after decrypting the block, XOR with the IV to recover the padded plaintext.
    if (r.decrypt) steps.push({ stage: 'fp', label: 'CBC: XOR with IV', secret: true, values: [['decrypted block', C.toHex(run.out)], ['IV', C.toHex(iv)], ['padded plaintext', C.toHex(p1)]] });
    return { steps, real: true };
  }
  const note: Record<string, [string, string][]> = {
    oaep: [['input bytes', String(C.utf8(r.decrypt ? r.output : r.input).length)]],
    out: r.algorithm === 'bcrypt' ? [['hash', r.output]] : [['output length', String(r.output.length)]],
    salt: r.algorithm === 'bcrypt' && r.output.startsWith('$2') ? [['cost', r.output.slice(4, 6)], ['salt', r.output.slice(7, 29)]] : [],
    digest: [['digest', r.output]],
  };
  if (r.algorithm === 'rsa') note.modexp = RSA_TOY;
  return { steps: stageIds.map((id) => ({ stage: id, label: id === 'modexp' && r.algorithm === 'rsa' ? 'Toy example (not your data or keys)' : id, values: note[id] ?? [] })), real: false };
}

/** Trace export never includes key-dependent values, passwords or keys. */
export const exportableTrace = (algorithm: string, t: Trace): string =>
  JSON.stringify({ algorithm, kind: t.real ? 'educational trace' : 'conceptual trace', steps: t.steps.map((s) => ({ stage: s.stage, label: s.label, values: s.secret ? 'masked' : Object.fromEntries(s.values) })) }, null, 2);
