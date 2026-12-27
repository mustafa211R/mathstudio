import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** Writes dist/sw.js (offline cache list) and dist/pwa-packs.json (optional downloads). */
export function offlinePwa(): Plugin {
  const root = path.resolve(import.meta.dirname, '..');
  return {
    name: 'mathstudio-offline-pwa',
    apply: 'build',
    enforce: 'post',
    closeBundle(error?: Error) {
      const dist = path.join(root, 'dist');
      if (error || !fs.existsSync(dist)) return;
      const all = (fs.readdirSync(dist, { recursive: true }) as string[])
        .map(f => f.split(path.sep).join('/'))
        .filter(f => fs.statSync(path.join(dist, f)).isFile() && f !== 'sw.js' && f !== 'pwa-packs.json')
        .sort();
      const info = (f: string) => {
        const data = fs.readFileSync(path.join(dist, f));
        return { url: f, size: data.length, hash: createHash('sha256').update(data).digest('hex').slice(0, 12) };
      };
      // tesseract.js (LSTM engine) loads one of the *-lstm.wasm.js builds, depending on the CPU.
      const text = all.filter(f => /^tesseract\/(worker\.min\.js|(ara|eng)\.traineddata\.gz|tesseract-core(-simd|-relaxedsimd)?-lstm\.wasm\.js)$/.test(f)).map(info);
      const model = all.filter(f => f.startsWith('models/'));
      const math = model.length ? [...model, ...all.filter(f => f.startsWith('ort/'))].map(info) : [];
      // (assets/ort-*.wasm is Vite's unused second copy of the runtime; the worker loads ort/.)
      const core = all.filter(f => !/^(models|ort|tesseract|assets\/aistudio|src)\/|^assets\/ort-.*\.wasm$/.test(f));
      const packFiles = [...text, ...math];
      const hashes = core.map(f => info(f).hash).join('');
      const version = createHash('sha256').update(hashes + packFiles.map(f => f.hash).join('')).digest('hex').slice(0, 12);
      const sw = fs.readFileSync(path.join(root, 'pwa/sw.template.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__CORE__', () => JSON.stringify(core))
        .replace('__PACK_KEYS__', () => JSON.stringify(Object.fromEntries(packFiles.map(f => [f.url, `${f.url}?v=${f.hash}`]))));
      fs.writeFileSync(path.join(dist, 'sw.js'), sw);
      fs.writeFileSync(path.join(dist, 'pwa-packs.json'), JSON.stringify({ text, math }));
    },
  };
}
