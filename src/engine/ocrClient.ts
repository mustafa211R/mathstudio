import { SIZE, toPixels } from './mathOcr';
import type { Read } from './recognitionClassification';
export { classifyRecognition, asLine } from './recognitionClassification';
export type { Read } from './recognitionClassification';
import { toMs } from './toMs';

export interface Box { x: number; y: number; w: number; h: number }

/** Keep proportions and leave white margins: stretching ink to the square broke single symbols. */
function frame(src: HTMLCanvasElement, b: Box, margin: number): Float32Array {
  const H = Math.max(b.h * margin, 40), W = Math.max(b.w + b.h * 0.6, H * 2);
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE);
  g.drawImage(src, b.x, b.y, b.w, b.h, ((W - b.w) / 2) * SIZE / W, ((H - b.h) / 2) * SIZE / H, b.w * SIZE / W, b.h * SIZE / H);
  return toPixels(g.getImageData(0, 0, SIZE, SIZE).data);
}

export function createOcr() {
  const worker = new Worker(new URL('../workers/mathOcr.worker.ts', import.meta.url), { type: 'module' });
  let id = 0, fail: (e: Error) => void = () => {};
  const once = (src: HTMLCanvasElement, box: Box, margin: number) => {
      return new Promise<Read>((resolve, reject) => {
        fail = reject; const job = ++id;
        worker.onerror = e => reject(new Error(e.message));
        worker.onmessage = ({ data }) => {
          if (data.id !== job) return;
          if (data.error) return reject(new Error(data.error));
          const { ms, ok } = toMs(data.latex);
          resolve({ latex: data.latex, ms, confidence: data.confidence, review: !ok || data.truncated || data.confidence < 0.9 });
        };
        const pixels = frame(src, box, margin);
        worker.postMessage({ id: job, base: new URL(import.meta.env.BASE_URL, window.location.href).href, pixels }, [pixels.buffer]);
      });
  };
  return {
    /** The model is sensitive to margins: read two framings, keep the valid, most confident one. */
    async read(src: HTMLCanvasElement, box: Box) {
      const a = await once(src, box, 2);
      if (!a.review || a.confidence > 0.93) return a;
      const b = await once(src, box, 2.5);
      const score = (r: Read) => r.confidence + (r.review ? 0 : 1);
      return score(b) > score(a) ? b : a;
    },
    /** Load the model ahead of the first recognition. */
    warm() { worker.postMessage({ base: new URL(import.meta.env.BASE_URL, window.location.href).href }); },
    close() { worker.terminate(); fail(new Error('cancelled')); },
  };
}
