/** npm run test:crypto — known-answer vectors, round trips, tamper rejection, file container, MS programs. */
import assert from 'node:assert/strict';
import { createHash, createCipheriv, publicEncrypt, privateDecrypt, createPublicKey, createPrivateKey, constants } from 'node:crypto';
import * as C from '../src/crypto/core';
import { traceAesBlock, traceDesBlock, traceSha256, traceMd5, traceCaesar, traceBase64, SBOX } from '../src/crypto/traces';
import { encryptFile, decryptFile, generateRsa } from '../src/crypto/container';
import { buildTrace, exportableTrace } from '../src/crypto/session';
import { ALGORITHMS } from '../src/crypto/catalog';
import { evaluateWorksheet } from '../src/engine/evaluate';

import { ROUTES, symbolsFor } from '../src/crypto/diagram';

let count = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try { await fn(); count++; } catch (e) { console.error('FAIL', name, e); process.exit(1); }
};
const hex = C.fromHex, u = C.utf8;

await test('hash vectors', () => {
  assert.equal(C.hashHex('MD5', u('abc')), '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(C.hashHex('SHA-1', u('abc')), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(C.hashHex('SHA-256', u('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(C.hashHex('SHA3-256', u('abc')), '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532');
});
await test('long-digest vectors (FIPS 180-4, FIPS 202, BLAKE3 official)', () => {
  assert.equal(C.hashHex('SHA-384', u('abc')), 'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7');
  assert.equal(C.hashHex('SHA-512', u('abc')), 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f');
  assert.equal(C.hashHex('SHA3-512', u('abc')), 'b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0');
  assert.equal(C.hashHex('BLAKE3', u('')), 'af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262');
});
await test('DES decrypt trace and full-input traces', () => {
  const key = hex('133457799bbcdff1');
  assert.equal(C.toHex(traceDesBlock(hex('85e813540f0ab405'), key, true).out), '0123456789abcdef');
  const long = 'a'.repeat(100);
  assert.equal(traceCaesar(long, C.caesar(long, 3), 3, false, C.LATIN).filter((s) => s.stage === 'out').flatMap((s) => s.values).length, 100);
  const data = u(long);
  const groups = traceBase64(data, C.toB64(data)).filter((s) => s.stage === 'six').flatMap((s) => s.values);
  assert.equal(groups.map((v) => v[1].split(' → ')[1]).join(''), C.toB64(data).replace(/=+$/, ''));
});
await test('hash families have distinct stages; diagram routes are valid', () => {
  const ids = (n: string) => ALGORITHMS.find((a) => a.id === n)!.stages.map((s) => s.id).join();
  assert.equal(new Set(['sha1', 'sha3_256', 'blake3', 'bcrypt'].map(ids)).size, 4);
  for (const [id, r] of Object.entries(ROUTES)) {
    const have = ids(id).split(',');
    for (const s of [...(r.loops ?? []).flatMap((l) => [l.from, l.to]), ...(r.key?.to ?? [])]) assert.ok(have.includes(s), `${id}: ${s}`);
  }
  assert.ok(symbolsFor('sha256', 'Hᵢ ← Hᵢ + W').some(([k]) => k === 'Hᵢ'));
});
await test('bcrypt verify, salting and cost', () => {
  const h = C.bcryptHash('secret', 4);
  assert.match(h, /^\$2[aby]\$04\$/);
  assert.notEqual(h, C.bcryptHash('secret', 4));
  assert.ok(C.bcryptVerify('secret', h));
  assert.ok(!C.bcryptVerify('Secret', h));
});
await test('tracing is deterministic and leaves the result unchanged; RSA toy numbers', () => {
  const run = { algorithm: 'sha256', decrypt: false, input: 'abc', output: C.hashHex('SHA-256', u('abc')), password: '', shift: 0, alphabet: C.LATIN };
  const before = JSON.stringify(run);
  assert.deepEqual(buildTrace(run, []), buildTrace(run, []));
  assert.equal(JSON.stringify(run), before);
  const pow = (b: bigint, e: bigint) => { let r = 1n; while (e--) r = (r * b) % 3233n; return r; };
  assert.equal(pow(65n, 17n), 2790n);
  assert.equal(pow(2790n, 2753n), 65n);
});
await test('traces equal node:crypto for many lengths', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 200, 1000]) {
    const d = C.randomBytes(n);
    assert.equal(C.toHex(traceSha256(d).out), createHash('sha256').update(d).digest('hex'), `sha256 ${n}`);
    assert.equal(C.toHex(traceMd5(d).out), createHash('md5').update(d).digest('hex'), `md5 ${n}`);
  }
});
await test('AES FIPS-197 appendix C', () => {
  assert.equal(SBOX[0x53], 0xed);
  const p = hex('00112233445566778899aabbccddeeff');
  for (const [key, out] of [
    ['000102030405060708090a0b0c0d0e0f', '69c4e0d86a7b0430d8cdb78070b4c55a'],
    ['000102030405060708090a0b0c0d0e0f1011121314151617', 'dda97ca4864cdfe06eaf70a0ec0d7191'],
    ['000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f', '8ea2b7ca516745bfeafc49904b496089'],
  ]) assert.equal(C.toHex(traceAesBlock(p, hex(key)).out), out);
});
await test('DES vector and random blocks', () => {
  assert.equal(C.toHex(traceDesBlock(hex('0123456789abcdef'), hex('133457799bbcdff1')).out), '85e813540f0ab405');
  for (let i = 0; i < 50; i++) {
    const b = C.randomBytes(8), k = C.randomBytes(8);
    let ref: string;
    try { const c = createCipheriv('des-ede3-ecb', Buffer.concat([k, k, k]), null); c.setAutoPadding(false); ref = c.update(b).toString('hex'); } catch { return; }
    assert.equal(C.toHex(traceDesBlock(b, k).out), ref);
  }
});
await test('text round trips and rejection', () => {
  const msg = 'مرحبا a[b] 😀';
  const a = C.aesEncryptText(msg, 'pass phrase');
  assert.equal(C.aesDecryptText(a, 'pass phrase'), msg);
  assert.notEqual(a, C.aesEncryptText(msg, 'pass phrase'));
  assert.throws(() => C.aesDecryptText(a, 'wrong'), /wrong password/);
  const t = C.fromB64(a); t[t.length - 20] ^= 1;
  assert.throws(() => C.aesDecryptText(C.toB64(t), 'pass phrase'), /modified/);
  const d = C.desEncryptText(msg, '8bytekey');
  assert.equal(C.desDecryptText(d, '8bytekey'), msg);
  assert.throws(() => C.desEncryptText('x', 'short'), /8 bytes/);
  assert.equal(C.caesar('Hello, World!', 3), 'Khoor, Zruog!');
  assert.equal(C.caesar('Khoor, Zruog!', 3, true), 'Hello, World!');
  const h = C.bcryptHash('secret', 4);
  assert.ok(C.bcryptVerify('secret', h) && !C.bcryptVerify('Secret', h));
  assert.throws(() => C.bcryptHash('x'.repeat(73), 4), /72/);
});
await test('RSA-OAEP interoperates (forge, WebCrypto keys, node:crypto)', async () => {
  const k = await generateRsa(2048);
  const pub = createPublicKey({ key: Buffer.from(k.publicKey, 'base64'), format: 'der', type: 'spki' });
  const priv = createPrivateKey({ key: Buffer.from(k.privateKey, 'base64'), format: 'der', type: 'pkcs8' });
  const opt = { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' };
  const c = C.rsaEncryptText('secret text', k.publicKey);
  assert.equal(privateDecrypt({ key: priv, ...opt }, Buffer.from(c, 'base64')).toString(), 'secret text');
  assert.equal(C.rsaDecryptText(publicEncrypt({ key: pub, ...opt }, Buffer.from('other way')).toString('base64'), k.privateKey), 'other way');
  const other = await generateRsa(2048);
  assert.throws(() => C.rsaDecryptText(c, other.privateKey), /failed/);
  assert.throws(() => C.rsaEncryptText('x'.repeat(191), k.publicKey), /at most 190/);
  const own = C.rsaKeygen(2048);
  assert.equal(C.rsaDecryptText(C.rsaEncryptText('forge keys', own.publicKey), own.privateKey), 'forge keys');
});
await test('file container', async () => {
  const bytes = new Uint8Array(200_000);
  for (let i = 0; i < bytes.length; i += 65536) bytes.set(C.randomBytes(Math.min(65536, bytes.length - i)), i);
  const same = async (b: Blob) => assert.deepEqual(new Uint8Array(await b.arrayBuffer()), bytes);
  const enc = await encryptFile(new Blob([bytes]), 'صورة test.png', 'image/png', { password: 'correct horse' }, undefined, 65536);
  const dec = await decryptFile(enc, { password: 'correct horse' });
  assert.equal(dec.name, 'صورة test.png');
  await same(dec.blob);
  await assert.rejects(decryptFile(enc, { password: 'wrong password' }), /wrong password/);
  const raw = new Uint8Array(await enc.arrayBuffer());
  const flip = (i: number) => { const x = raw.slice(); x[i] ^= 1; return new Blob([x]); };
  await assert.rejects(decryptFile(flip(raw.length - 5), { password: 'correct horse' }), /modified/);
  await assert.rejects(decryptFile(flip(raw.length - 70000), { password: 'correct horse' }), /modified/);
  await assert.rejects(decryptFile(enc.slice(0, enc.size - 1), { password: 'correct horse' }), /incomplete/);
  await assert.rejects(decryptFile(new Blob([raw.slice(0, 20)]), { password: 'x' }), /incomplete|damaged/);
  await assert.rejects(decryptFile(new Blob([bytes]), { password: 'x' }), /Not an MSEF/);
  // swapping two full chunks must be detected
  const head = 9 + new DataView(raw.buffer).getUint32(5), size = 65536 + 16;
  const swapped = raw.slice();
  swapped.set(raw.subarray(head + size, head + 2 * size), head);
  swapped.set(raw.subarray(head, head + size), head + size);
  await assert.rejects(decryptFile(new Blob([swapped]), { password: 'correct horse' }), /modified/);
  const k = await generateRsa(2048);
  const hybrid = await encryptFile(new Blob([bytes]), 'a.bin', '', { publicKey: k.publicKey }, undefined, 65536);
  await same((await decryptFile(hybrid, { privateKey: k.privateKey })).blob);
  await assert.rejects(decryptFile(hybrid, { privateKey: (await generateRsa(2048)).privateKey }), /wrong password\/key/);
  const empty = await encryptFile(new Blob([]), 'e.txt', 'text/plain', { password: 'correct horse' });
  assert.equal((await decryptFile(empty, { password: 'correct horse' })).blob.size, 0);
});
await test('catalog rules and traces', () => {
  for (const a of ALGORITHMS) {
    assert.equal(a.ops.includes('decrypt'), a.category === 'symmetric' || a.category === 'asymmetric' || a.category === 'classical', a.id);
    if (a.category === 'hash' || a.category === 'password') assert.ok(!a.reversible, a.id);
    if (['des', 'md5', 'caesar', 'base64', 'sha1'].includes(a.id)) assert.ok(a.warning, a.id);
    assert.equal(new Set(a.stages.map((s) => s.id)).size, a.stages.length, a.id);
  }
  const password = 'TopSecret-123';
  const out = C.aesEncryptText('hello trace', password);
  const key = C.deriveKey(password, C.fromB64(out).slice(4, 20));
  const base = { shift: 3, alphabet: C.LATIN, password };
  for (const [algorithm, input, output, decrypt] of [['aes', 'hello trace', out, false], ['aes', out, 'hello trace', true]] as const) {
    const t = buildTrace({ ...base, algorithm, input, output, decrypt, key }, []);
    const exported = exportableTrace('AES', t);
    assert.ok(!exported.includes(password) && !exported.includes(C.toHex(key)) && !exported.includes(C.toHex(key.slice(0, 16))));
    const stages = ALGORITHMS[0].stages.map((s) => s.id);
    assert.ok(t.steps.every((s) => stages.includes(s.stage)));
  }
  const d = C.desEncryptText('abc', '8bytekey');
  buildTrace({ ...base, password: '8bytekey', algorithm: 'des', input: 'abc', output: d, decrypt: false }, []);
  for (const id of ['sha256', 'md5', 'caesar', 'base64']) {
    const a = ALGORITHMS.find((x) => x.id === id)!;
    const t = buildTrace({ ...base, algorithm: id, input: 'abc', output: id === 'caesar' ? 'def' : 'YWJj', decrypt: false }, []);
    assert.ok(t.steps.every((s) => a.stages.some((x) => x.id === s.stage)), id);
  }
});
await test('MS programs', () => {
  const run = (code: string) => evaluateWorksheet(code, { angleMode: 'rad', precision: 10, numberFormat: 'auto', unitSystem: 'SI', fileId: 'm', filePath: 'm.ms', workspaceFiles: [] } as never).results.filter((r) => r.kind !== 'empty');
  const last = (code: string) => { const r = run(code).at(-1)!; assert.equal(r.status, 'ok', `${code}: ${r.error}`); return r.text; };
  assert.equal(last('md5("abc")'), '"900150983cd24fb0d6963f7d28e17f72"');
  assert.equal(last('c = aes_encrypt("Hello", "my long password")\np = aes_decrypt(c, "my long password")\np'), '"Hello"');
  assert.equal(last('c = des_encrypt("Hello", "8bytekey")\ndes_decrypt(c, "8bytekey")'), '"Hello"');
  assert.equal(last('h = bcrypt_hash("secret", 4)\nbcrypt_verify("secret", h)'), 'true');
  assert.equal(last('k = rsa_keygen(2048)\nc = rsa_encrypt("Hi", k.publicKey)\nrsa_decrypt(c, k.privateKey)'), '"Hi"');
  assert.equal(last('s = "a[b]"\nsha256(s)'), `"${createHash('sha256').update('a[b]').digest('hex')}"`);
  assert.equal(last('x = [10, 20]\nx[1]'), '20');
  for (const t of ['ab//cd==', 'a <= b', 'x#y; e = f']) assert.equal(last(`h = sha256("${t}")\nh // note`), `"${createHash('sha256').update(t).digest('hex')}"`, t);
  const bad = run('c = aes_encrypt("Hello", "one password")\naes_decrypt(c, "other password")').at(-1)!;
  assert.equal(bad.status, 'error');
  assert.match(bad.error ?? '', /wrong password/);
  for (const a of ALGORITHMS) assert.ok(run(a.ms).every((r) => r.status === 'ok'), `catalog example ${a.id}: ${run(a.ms).map((r) => r.error).join(' ')}`);
});
console.log(`crypto: ${count} test groups passed`);
