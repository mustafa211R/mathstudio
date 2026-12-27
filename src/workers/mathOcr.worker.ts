import * as ort from 'onnxruntime-web/wasm';
import { decoder, recognize } from '../engine/mathOcr';

let model: Promise<any> | null = null;
async function load(base: string) {
  const dir = `${base}models/pix2text-mfr/`;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  const probe = await fetch(`${dir}tokenizer.json`);
  if (!probe.ok || probe.headers.get('content-type')?.includes('text/html')) throw new Error('النموذج غير مثبت / Model not installed: npm run setup:model');
  ort.env.wasm.wasmPaths = `${base}ort/`;
  const [enc, dec, tok] = await Promise.all([
    ort.InferenceSession.create(`${dir}onnx/encoder_model.onnx`),
    ort.InferenceSession.create(`${dir}onnx/decoder_model.onnx`),
    fetch(`${dir}tokenizer.json`).then(r => r.json()),
  ]);
  return { enc, dec, text: decoder(tok.model.vocab) };
}
self.onmessage = async ({ data: { id, base, pixels } }) => {
  if (!pixels) { void (model ??= load(base)).catch(() => { model = null; }); return; }
  try {
    const m = await (model ??= load(base));
    const r = await recognize(ort, m.enc, m.dec, pixels);
    self.postMessage({ id, latex: m.text(r.ids), confidence: r.confidence, truncated: r.truncated });
  } catch (err) { model = null; self.postMessage({ id, error: String(err) }); }
};
