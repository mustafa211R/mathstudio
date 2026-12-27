// Real offline inference. Needs Python-free input: raw 384x384 RGBA files. Usage: npm run test:ocr -- a.rgba b.rgba
import { readFileSync } from 'node:fs';
import * as ort from 'onnxruntime-web';
import { decoder, recognize, toPixels } from '../src/engine/mathOcr';
import { toMs } from '../src/engine/toMs';

const dir = 'public/models/pix2text-mfr/';
const enc = await ort.InferenceSession.create(readFileSync(dir + 'onnx/encoder_model.onnx'));
const dec = await ort.InferenceSession.create(readFileSync(dir + 'onnx/decoder_model.onnx'));
const text = decoder(JSON.parse(readFileSync(dir + 'tokenizer.json', 'utf8')).model.vocab);
for (const f of process.argv.slice(2)) {
  const t = Date.now(), r = await recognize(ort, enc, dec, toPixels(readFileSync(f)));
  console.log(f, '|', text(r.ids), '|', JSON.stringify(toMs(text(r.ids))), r.confidence.toFixed(3), `${Date.now() - t}ms`);
}
