// Installs the manually downloaded OCR model. No network access.
// Usage: npm run setup:model [-- "folder with the 3 files"]   (default folder: model-download)
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = [ // [remote name, local path, bytes, sha256]
  ['encoder_model.onnx', 'onnx/encoder_model.onnx', 87496990, 'bd8d5c322792e9ec45793af5569e9748f82a3d728a9e00213dbfc56c1486f37d'],
  ['decoder_model.onnx', 'onnx/decoder_model.onnx', 30114937, 'fd0f92d7a012f3dae41e1ac79421aea0ea888b5a66cb3f9a004e424f82f3daed'],
  ['tokenizer.json', 'tokenizer.json', 39161, '3e2ab757277d22639bec28c9d7972e352d3d1dba223051fa674002dc5ab64df3'],
];

async function sha(file) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}
const valid = async (file, size, sum) => (await stat(file).catch(() => null))?.size === size && (await sha(file)) === sum;

await mkdir(join(root, 'public/ort'), { recursive: true });
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'])
  await copyFile(join(root, 'node_modules/onnxruntime-web/dist', f), join(root, 'public/ort', f));

// Offline text OCR (Arabic + English) assets, taken from node_modules.
await mkdir(join(root, 'public/tesseract'), { recursive: true });
const assets = ['tesseract.js/dist/worker.min.js', 
  ...(await readdir(join(root, 'node_modules/tesseract.js-core'))).filter(f => /^tesseract-core.*\.(js|wasm)$/.test(f)).map(f => `tesseract.js-core/${f}`)];
for (const a of assets) await copyFile(join(root, 'node_modules', a), join(root, 'public/tesseract', a.split('/').pop()));
// Language data is stored unpacked: Android's build tool unzips `.gz` assets and drops
// the suffix, so the app could not find `*.traineddata.gz` and scan() waited forever.
for (const lang of ['eng', 'ara']) {
  const packed = await readFile(join(root, `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`));
  await writeFile(join(root, `public/tesseract/${lang}.traineddata`), gunzipSync(packed));
  await rm(join(root, `public/tesseract/${lang}.traineddata.gz`), { force: true });
}

const hook = process.env.npm_lifecycle_event;
// From the folder you run npm in, so relative and absolute Windows paths both work.
const source = resolve(process.env.INIT_CWD || root, process.argv[2] || join(root, 'model-download'));
const problems = [];
for (const [name, path, size, sum] of files) {
  const dest = join(root, 'public/models/pix2text-mfr', path);
  if (await valid(dest, size, sum)) { console.log(`✓ ${name} (installed)`); continue; }
  const from = join(source, name);
  const info = await stat(from).catch(() => null);
  if (!info) problems.push(`${name}: not found in ${source}`);
  else if (!(await valid(from, size, sum))) problems.push(`${name}: wrong or incomplete file (${info.size} bytes, expected ${size})`);
  else {
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(from, dest);
    console.log(`✓ ${name}`);
  }
}
if (!problems.length) console.log('Model is ready.');
else if (hook === 'postinstall') console.log('\nNext step: download the model (see MODEL_SETUP_AR.md), then run: npm run setup:model\n');
else if (hook === 'prebuild') console.warn(`\n! Building WITHOUT the handwritten-math model (math recognition in the pen and scanner will not work):\n  ${problems.join('\n  ')}\n  See MODEL_SETUP_AR.md\n`);
else {
  console.error(`\n✗ ${problems.join('\n✗ ')}\n  See MODEL_SETUP_AR.md\n`);
  process.exitCode = 1;
}
