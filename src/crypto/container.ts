/**
 * MSEF v1 encrypted file container (chunked, authenticated).
 *   "MSEF" | version(1) | headerLength(u32 BE) | header JSON | chunk*
 * Every chunk is AES-256-GCM(chunk plaintext) = data + 16-byte tag.
 *   nonce = noncePrefix(7) | chunkIndex(u32 BE) | lastFlag(1)
 *   AAD   = everything before the first chunk
 * The index in the nonce detects reordering; the last flag detects truncation.
 */
import { concat, deriveKey, randomBytes, toB64, fromB64, utf8, fromUtf8, ARGON } from './core';

export const MAX_FILE_BYTES = 256 * 1024 * 1024; // configurable limit: the output is assembled in memory
export const CHUNK = 1024 * 1024;
const MAGIC = [0x4d, 0x53, 0x45, 0x46];
const RSA_PARAMS = { name: 'RSA-OAEP', hash: 'SHA-256' };

export interface Header {
  alg: 'AES-256-GCM';
  chunk: number;
  size: number;
  nonce: string;
  kdf?: { name: 'argon2id'; salt: string; t: number; m: number; p: number };
  wrappedKey?: string; // RSA-OAEP(file key) for hybrid encryption
  meta: string; // encrypted { name, type }
}
export interface Secret { password?: string; publicKey?: string; privateKey?: string }
export type Progress = (done: number, total: number) => void;

const subtle = () => globalThis.crypto.subtle;
const buf = (b: Uint8Array) => b as Uint8Array<ArrayBuffer>;
const nonceFor = (prefix: Uint8Array, index: number, flag: number) => {
  const n = new Uint8Array(12);
  n.set(prefix);
  new DataView(n.buffer).setUint32(7, index);
  n[11] = flag;
  return n;
};
const aesKey = (raw: Uint8Array) => subtle().importKey('raw', buf(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
const pem = (s: string) => buf(fromB64(s.replace(/-----[^-]+-----|\s+/g, '')));

export async function generateRsa(bits = 2048): Promise<{ publicKey: string; privateKey: string }> {
  const k = await subtle().generateKey({ ...RSA_PARAMS, modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  return {
    publicKey: toB64(new Uint8Array(await subtle().exportKey('spki', k.publicKey))),
    privateKey: toB64(new Uint8Array(await subtle().exportKey('pkcs8', k.privateKey))),
  };
}

export async function encryptFile(file: Blob, name: string, type: string, secret: Secret, progress?: Progress, chunk = CHUNK): Promise<Blob> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`The file is larger than the ${MAX_FILE_BYTES / 1048576} MB limit of this lab.`);
  const prefix = randomBytes(7);
  const header: Header = { alg: 'AES-256-GCM', chunk, size: file.size, nonce: toB64(prefix), meta: '' };
  let raw: Uint8Array;
  if (secret.publicKey) {
    raw = randomBytes(32);
    let pub: CryptoKey;
    try { pub = await subtle().importKey('spki', pem(secret.publicKey), RSA_PARAMS, false, ['encrypt']); } catch { throw new Error('Invalid RSA public key.'); }
    header.wrappedKey = toB64(new Uint8Array(await subtle().encrypt(RSA_PARAMS, pub, buf(raw))));
  } else {
    if (!secret.password) throw new Error('Enter a password or an RSA public key.');
    const salt = randomBytes(16);
    header.kdf = { name: 'argon2id', salt: toB64(salt), ...ARGON };
    raw = deriveKey(secret.password, salt);
  }
  const key = await aesKey(raw);
  raw.fill(0);
  const meta = buf(utf8(JSON.stringify({ name, type })));
  header.meta = toB64(new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: buf(nonceFor(prefix, 0, 2)) }, key, meta)));
  const json = utf8(JSON.stringify(header));
  const lead = new Uint8Array([...MAGIC, 1, 0, 0, 0, 0]);
  new DataView(lead.buffer).setUint32(5, json.length);
  const aad = concat(lead, json);
  const parts: Blob[] = [new Blob([buf(aad)])];
  const count = Math.max(1, Math.ceil(file.size / chunk));
  for (let i = 0; i < count; i++) {
    const plain = await file.slice(i * chunk, (i + 1) * chunk).arrayBuffer();
    const iv = buf(nonceFor(prefix, i, i === count - 1 ? 1 : 0));
    parts.push(new Blob([await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: buf(aad) }, key, plain)]));
    progress?.(Math.min(file.size, (i + 1) * chunk), file.size);
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export async function readHeader(file: Blob): Promise<{ header: Header; aad: Uint8Array }> {
  const lead = new Uint8Array(await file.slice(0, 9).arrayBuffer());
  if (lead.length < 9 || MAGIC.some((v, i) => lead[i] !== v)) throw new Error('Not an MSEF encrypted file.');
  if (lead[4] !== 1) throw new Error(`Unsupported container version ${lead[4]}.`);
  const n = new DataView(lead.buffer).getUint32(5);
  if (n > 65536 || 9 + n > file.size) throw new Error('The file is incomplete or damaged (header).');
  const json = new Uint8Array(await file.slice(9, 9 + n).arrayBuffer());
  let h: Header;
  try { h = JSON.parse(fromUtf8(json)) as Header; } catch { throw new Error('The file header is damaged.'); }
  const k = h.kdf;
  // Bound untrusted parameters before spending memory or time on them.
  if (h.alg !== 'AES-256-GCM' || !(h.chunk >= 1 && h.chunk <= 8 * CHUNK) || !(h.size >= 0 && h.size <= MAX_FILE_BYTES) || typeof h.nonce !== 'string' || typeof h.meta !== 'string' || (!k && !h.wrappedKey) || (k && !(k.name === 'argon2id' && k.t >= 1 && k.t <= 10 && k.m >= 8 && k.m <= 262144 && k.p >= 1 && k.p <= 4))) throw new Error('Unsupported or damaged file header.');
  return { header: h, aad: concat(lead, json) };
}

export async function decryptFile(file: Blob, secret: Secret, progress?: Progress): Promise<{ blob: Blob; name: string; type: string }> {
  const { header: h, aad } = await readHeader(file);
  const count = Math.max(1, Math.ceil(h.size / h.chunk));
  if (file.size !== aad.length + h.size + 16 * count) throw new Error('The file is incomplete or has extra data.');
  const wrong = 'Decryption failed: wrong password/key, or the file was modified.';
  let raw: Uint8Array;
  if (h.wrappedKey) {
    if (!secret.privateKey) throw new Error('This file needs the RSA private key.');
    let priv: CryptoKey;
    try { priv = await subtle().importKey('pkcs8', pem(secret.privateKey), RSA_PARAMS, false, ['decrypt']); } catch { throw new Error('Invalid RSA private key.'); }
    try { raw = new Uint8Array(await subtle().decrypt(RSA_PARAMS, priv, buf(fromB64(h.wrappedKey)))); } catch { throw new Error(wrong); }
  } else {
    if (!secret.password) throw new Error('Enter the password.');
    const k = h.kdf!;
    raw = deriveKey(secret.password, fromB64(k.salt), { t: k.t, m: k.m, p: k.p });
  }
  const key = await aesKey(raw);
  raw.fill(0);
  const prefix = fromB64(h.nonce);
  const open = async (iv: Uint8Array, data: ArrayBuffer | Uint8Array, additionalData?: Uint8Array) => {
    try { return await subtle().decrypt({ name: 'AES-GCM', iv: buf(iv), ...(additionalData ? { additionalData: buf(additionalData) } : {}) }, key, data as ArrayBuffer); } catch { throw new Error(wrong); }
  };
  const meta = JSON.parse(fromUtf8(new Uint8Array(await open(nonceFor(prefix, 0, 2), fromB64(h.meta))))) as { name: string; type: string };
  const parts: Blob[] = [];
  let offset = aad.length;
  for (let i = 0; i < count; i++) {
    const length = Math.min(h.chunk, h.size - i * h.chunk) + 16;
    const data = await file.slice(offset, offset + length).arrayBuffer();
    parts.push(new Blob([await open(nonceFor(prefix, i, i === count - 1 ? 1 : 0), data, aad)]));
    offset += length;
    progress?.(Math.min(h.size, (i + 1) * h.chunk), h.size);
  }
  // Plaintext is handed out only after every chunk has authenticated.
  const safeName = String(meta.name).replace(/[/\\\u0000-\u001f]/g, '_').slice(0, 200) || 'decrypted.bin';
  return { blob: new Blob(parts, { type: meta.type }), name: safeName, type: meta.type };
}
