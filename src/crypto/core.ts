/**
 * Synchronous cryptography used by the MS language and by the Crypto Lab.
 * Primitives come from libraries: @noble/hashes, @noble/ciphers, node-forge (DES, RSA-OAEP), bcryptjs.
 * Errors are thrown as plain Error objects so the MS runtime reports them on the failing line.
 */
import forge from 'node-forge';
import bcrypt from 'bcryptjs';
import { gcm } from '@noble/ciphers/aes.js';
import { md5 as nmd5, sha1 as nsha1 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js';
import { sha3_256, sha3_512 } from '@noble/hashes/sha3.js';
import { blake3 } from '@noble/hashes/blake3.js';
import { argon2id } from '@noble/hashes/argon2.js';

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
export const fromUtf8 = (b: Uint8Array): string => new TextDecoder('utf-8', { fatal: true }).decode(b);
export const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export function fromHex(h: string): Uint8Array {
  const c = h.replace(/\s+/g, '');
  if (c.length % 2 || /[^0-9a-f]/i.test(c)) throw new Error('Invalid hex string.');
  return Uint8Array.from(c.match(/../g) ?? [], (x) => parseInt(x, 16));
}
export function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(t: string): Uint8Array {
  const c = t.replace(/\s+/g, '');
  if (c.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(c)) throw new Error('Invalid Base64 string.');
  return Uint8Array.from(atob(c), (x) => x.charCodeAt(0));
}
export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b); // cryptographically secure
  return b;
}
export const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

export const HASHES = { MD5: nmd5, 'SHA-1': nsha1, 'SHA-256': sha256, 'SHA-384': sha384, 'SHA-512': sha512, 'SHA3-256': sha3_256, 'SHA3-512': sha3_512, BLAKE3: blake3 } as const;
export type HashName = keyof typeof HASHES;
export const hashHex = (name: HashName, data: Uint8Array): string => toHex(HASHES[name](data));

/* ---------- Caesar (educational) ---------- */
export const LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function caesar(text: string, shift: number, decrypt = false, alphabet = LATIN): string {
  const letters = Array.from(alphabet);
  const n = letters.length;
  if (n < 2 || new Set(letters).size !== n) throw new Error('The alphabet needs at least two different characters without repeats.');
  if (!Number.isInteger(shift)) throw new Error('The shift must be an integer.');
  const k = (((decrypt ? -shift : shift) % n) + n) % n;
  return Array.from(text, (ch) => {
    let i = letters.indexOf(ch);
    if (i >= 0) return letters[(i + k) % n];
    i = letters.indexOf(ch.toUpperCase());
    return i >= 0 && ch !== ch.toUpperCase() ? letters[(i + k) % n].toLowerCase() : ch;
  }).join('');
}

/* ---------- AES-256-GCM with a password (authenticated) ---------- */
export const ARGON = { t: 2, m: 19456, p: 1 }; // OWASP minimum profile for Argon2id
export const deriveKey = (password: string, salt: Uint8Array, p = ARGON): Uint8Array => argon2id(utf8(password), salt, { ...p, dkLen: 32 });
const TEXT_MAGIC = utf8('MSA1');
/** Base64 of  "MSA1" | salt(16) | nonce(12) | ciphertext | tag(16) */
export function aesEncryptText(text: string, password: string): string {
  if (!password) throw new Error('The password must not be empty.');
  const salt = randomBytes(16), nonce = randomBytes(12);
  const head = concat(TEXT_MAGIC, salt, nonce);
  return toB64(concat(head, gcm(deriveKey(password, salt), nonce, head).encrypt(utf8(text))));
}
export function aesDecryptText(packed: string, password: string): string {
  const b = fromB64(packed);
  if (b.length < 48 || toHex(b.subarray(0, 4)) !== toHex(TEXT_MAGIC)) throw new Error('This is not an AES text produced by aes_encrypt.');
  const salt = b.subarray(4, 20), nonce = b.subarray(20, 32);
  try {
    return fromUtf8(gcm(deriveKey(password, salt), nonce, b.subarray(0, 32)).decrypt(b.subarray(32)));
  } catch {
    throw new Error('Decryption failed: wrong password or the data was modified.');
  }
}

/* ---------- DES-CBC (legacy, no authentication) ---------- */
const bin = (b: Uint8Array): string => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };
const unbin = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
function desKey(key: string): string {
  const k = utf8(key);
  if (k.length !== 8) throw new Error(`DES needs a key of exactly 8 bytes (got ${k.length}).`);
  return bin(k);
}
/** hex of  iv(8) | ciphertext (PKCS#7) */
export function desEncryptText(text: string, key: string): string {
  const iv = randomBytes(8);
  const c = forge.cipher.createCipher('DES-CBC', desKey(key));
  c.start({ iv: bin(iv) });
  c.update(forge.util.createBuffer(bin(utf8(text))));
  if (!c.finish()) throw new Error('DES encryption failed.');
  return toHex(concat(iv, unbin(c.output.getBytes())));
}
export function desDecryptText(hex: string, key: string): string {
  const b = fromHex(hex);
  if (b.length < 16 || b.length % 8) throw new Error('DES input must be hex: 8-byte IV followed by whole 8-byte blocks.');
  const d = forge.cipher.createDecipher('DES-CBC', desKey(key));
  d.start({ iv: bin(b.subarray(0, 8)) });
  d.update(forge.util.createBuffer(bin(b.subarray(8))));
  const fail = 'DES decryption failed: wrong key or damaged data.';
  if (!d.finish()) throw new Error(fail);
  try { return fromUtf8(unbin(d.output.getBytes())); } catch { throw new Error(fail); }
}

/* ---------- RSA-OAEP (SHA-256). Keys are Base64 DER: SPKI public, PKCS#8 private ---------- */
const derB64 = (asn1: forge.asn1.Asn1): string => forge.util.encode64(forge.asn1.toDer(asn1).getBytes());
export function rsaKeygen(bits = 2048): { publicKey: string; privateKey: string } {
  if (bits !== 2048 && bits !== 3072 && bits !== 4096) throw new Error('RSA key size must be 2048, 3072 or 4096 bits.');
  const k = forge.pki.rsa.generateKeyPair({ bits, e: 0x10001 });
  return {
    publicKey: derB64(forge.pki.publicKeyToAsn1(k.publicKey)),
    privateKey: derB64(forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(k.privateKey))),
  };
}
const parseDer = (b64: string) => forge.asn1.fromDer(forge.util.decode64(b64.replace(/-----[^-]+-----|\s+/g, '')));
const oaep = () => ({ md: forge.md.sha256.create(), mgf1: { md: forge.md.sha256.create() } });
export function rsaEncryptText(text: string, publicKey: string): string {
  let key: forge.pki.rsa.PublicKey;
  try { key = forge.pki.publicKeyFromAsn1(parseDer(publicKey)) as forge.pki.rsa.PublicKey; } catch { throw new Error('Invalid RSA public key.'); }
  const data = utf8(text), max = Math.ceil(key.n.bitLength() / 8) - 66;
  if (data.length > max) throw new Error(`RSA-OAEP with this key holds at most ${max} bytes (got ${data.length}). Use aes_encrypt or hybrid file encryption for more.`);
  return forge.util.encode64(key.encrypt(bin(data), 'RSA-OAEP', oaep()));
}
export function rsaDecryptText(cipherB64: string, privateKey: string): string {
  let key: forge.pki.rsa.PrivateKey;
  try { key = forge.pki.privateKeyFromAsn1(parseDer(privateKey)) as forge.pki.rsa.PrivateKey; } catch { throw new Error('Invalid RSA private key.'); }
  try { return fromUtf8(unbin(key.decrypt(bin(fromB64(cipherB64)), 'RSA-OAEP', oaep()))); } catch { throw new Error('RSA decryption failed: wrong key or damaged data.'); }
}

/* ---------- bcrypt (password hashing only) ---------- */
export function bcryptHash(password: string, cost = 10): string {
  if (!Number.isInteger(cost) || cost < 4 || cost > 15) throw new Error('bcrypt cost must be an integer from 4 to 15.');
  if (utf8(password).length > 72) throw new Error('bcrypt uses only the first 72 bytes; use a shorter password.');
  return bcrypt.hashSync(password, bcrypt.genSaltSync(cost));
}
export function bcryptVerify(password: string, hash: string): boolean {
  if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) throw new Error('Not a bcrypt hash.');
  return bcrypt.compareSync(password, hash);
}
