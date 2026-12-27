// Offline Pix2Text-MFR (MIT) inference, shared by the worker and the Node test.
export const SIZE = 384, EOS = 2;
export function toPixels(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const n = SIZE * SIZE, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = rgba[i * 4 + c] / 127.5 - 1;
  return out;
}
/** ByteLevel BPE decoding (GPT-2 byte map). */
export function decoder(vocab: Record<string, number>) {
  const id: string[] = []; for (const [t, i] of Object.entries(vocab)) id[i] = t;
  const bytes = new Map<string, number>(); let extra = 0;
  for (let b = 0; b < 256; b++) {
    const printable = (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174;
    bytes.set(String.fromCharCode(printable ? b : 256 + extra++), b);
  }
  return (ids: number[]) => new TextDecoder().decode(new Uint8Array(ids.filter(i => i > 4).flatMap(i => [...id[i]].map(c => bytes.get(c) ?? 32)))).trim();
}
export async function recognize(ort: any, enc: any, dec: any, pixels: Float32Array, max = 200) {
  const e = await enc.run({ pixel_values: new ort.Tensor('float32', pixels, [1, 3, SIZE, SIZE]) });
  const hidden = e[enc.outputNames[0]];
  const ids = [EOS]; let logp = 0, done = false;
  while (ids.length <= max && !done) {
    const o = await dec.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), encoder_hidden_states: hidden });
    const l = o[dec.outputNames[0]], v = l.dims[2], row = l.data.subarray((ids.length - 1) * v, ids.length * v);
    let best = 0, sum = 0;
    for (let i = 1; i < v; i++) if (row[i] > row[best]) best = i;
    for (let i = 0; i < v; i++) sum += Math.exp(row[i] - row[best]);
    logp -= Math.log(sum);
    done = best === EOS; ids.push(best);
    // A looping output is garbage: stop instead of decoding to the limit.
    if (!done && ids.length > 16 && [1, 2, 3, 4, 5, 6, 8].some(p => ids.slice(-16).every((t, i, a) => i < p || t === a[i - p]))) break;
  }
  const steps = ids.length - 1;
  return { ids, confidence: Math.exp(logp / steps), truncated: !done };
}
