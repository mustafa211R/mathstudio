/** Crypto functions added to the MS language. Older helpers (sha256, base64_encode, caesar_encrypt…) stay in dataFunctions.ts. */
import * as C from './core';

const unwrap = (x: unknown): unknown => (x && typeof x === 'object' && typeof (x as { toArray?: unknown }).toArray === 'function' ? (x as { toArray: () => unknown }).toArray() : x);
const text = (x: unknown, what = 'text'): string => {
  const v = unwrap(x);
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  throw new Error(`${what} must be a text value.`);
};
const int = (x: unknown, fallback: number): number => (x === undefined ? fallback : Number(unwrap(x)));
const hash = (name: C.HashName) => (s: unknown) => C.hashHex(name, C.utf8(text(s)));

export const CRYPTO_FUNCTIONS = {
  md5: hash('MD5'),
  sha1: hash('SHA-1'),
  sha384: hash('SHA-384'),
  sha3_256: hash('SHA3-256'),
  sha3_512: hash('SHA3-512'),
  aes_encrypt: (s: unknown, password: unknown) => C.aesEncryptText(text(s), text(password, 'password')),
  aes_decrypt: (s: unknown, password: unknown) => C.aesDecryptText(text(s, 'cipher'), text(password, 'password')),
  des_encrypt: (s: unknown, key: unknown) => C.desEncryptText(text(s), text(key, 'key')),
  des_decrypt: (s: unknown, key: unknown) => C.desDecryptText(text(s, 'cipher'), text(key, 'key')),
  rsa_keygen: (bits?: unknown) => C.rsaKeygen(int(bits, 2048)),
  rsa_encrypt: (s: unknown, publicKey: unknown) => C.rsaEncryptText(text(s), text(publicKey, 'public key')),
  rsa_decrypt: (s: unknown, privateKey: unknown) => C.rsaDecryptText(text(s, 'cipher'), text(privateKey, 'private key')),
  bcrypt_hash: (password: unknown, cost?: unknown) => C.bcryptHash(text(password, 'password'), int(cost, 10)),
  bcrypt_verify: (password: unknown, hashed: unknown) => C.bcryptVerify(text(password, 'password'), text(hashed, 'hash')),
};
