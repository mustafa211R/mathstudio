/** Runs key derivation, RSA, bcrypt and file encryption away from the UI thread. */
import * as core from './core';
import { encryptFile, decryptFile, generateRsa, MAX_FILE_BYTES, type Secret } from './container';

export type Job =
  | { kind: 'text'; fn: 'aesEncryptText' | 'aesDecryptText' | 'desEncryptText' | 'desDecryptText' | 'rsaEncryptText' | 'rsaDecryptText' | 'bcryptHash' | 'bcryptVerify' | 'deriveKey'; args: unknown[] }
  | { kind: 'rsaKeys'; bits: number }
  | { kind: 'encryptFile' | 'decryptFile'; file: File; secret: Secret }
  | { kind: 'hashFile'; file: File; hash: core.HashName };

self.onmessage = async (e: MessageEvent<Job>) => {
  const job = e.data;
  const progress = (done: number, total: number) => self.postMessage({ type: 'progress', done, total });
  try {
    const t0 = performance.now();
    let result: unknown;
    if (job.kind === 'text') result = (core[job.fn] as (...a: unknown[]) => unknown)(...job.args);
    else if (job.kind === 'rsaKeys') result = await generateRsa(job.bits);
    else if (job.kind === 'encryptFile') result = { blob: await encryptFile(job.file, job.file.name, job.file.type, job.secret, progress), name: `${job.file.name}.msef` };
    else if (job.kind === 'decryptFile') result = await decryptFile(job.file, job.secret, progress);
    else if (job.kind === 'hashFile') {
      if (job.file.size > MAX_FILE_BYTES) throw new Error(`The file is larger than the ${MAX_FILE_BYTES / 1048576} MB limit of this lab.`);
      result = core.hashHex(job.hash, new Uint8Array(await job.file.arrayBuffer()));
    }
    self.postMessage({ type: 'done', result, ms: performance.now() - t0 });
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
