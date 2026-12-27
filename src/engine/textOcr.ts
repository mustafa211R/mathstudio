import { Capacitor } from '@capacitor/core';
import { createWorker } from 'tesseract.js';
import type { Box } from './ocrClient';

/** Offline Arabic + English text OCR; assets are copied by scripts/setup-model.mjs. */
export async function createTextOcr() {
  const base = new URL(`${import.meta.env.BASE_URL}tesseract`, window.location.href).href;
  const worker = await createWorker(['ara', 'eng'], 1, { workerPath: `${base}/worker.min.js`, corePath: base, langPath: base,
    // iOS: a blob: worker cannot reliably load scripts from the capacitor:// origin.
    workerBlobURL: Capacitor.getPlatform() !== 'ios' });
  return {
    async read(src: HTMLCanvasElement, b: Box) {
      const k = Math.max(1, 64 / b.h), c = document.createElement('canvas');
      c.width = Math.round(b.w * k) + 40; c.height = Math.round(b.h * k) + 40;
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(src, b.x, b.y, b.w, b.h, 20, 20, c.width - 40, c.height - 40);
      const { data } = await worker.recognize(c);
      return { text: data.text.replace(/\s+/g, ' ').trim(), confidence: data.confidence };
    },
    close: () => worker.terminate(),
  };
}

/** A line of words (not a formula): it becomes a comment. */
export function isProse(text: string, confidence: number): boolean {
  if (confidence < 55 || /[=+^<>√∫∑]/.test(text)) return false;
  const arabic = text.match(/[\u0621-\u064A]{2,}/g)?.length ?? 0;
  const latin = text.match(/(?<![\p{L}])(?!(?:sin|cos|tan|log|exp|lim)(?![\p{L}]))[A-Za-z]{3,}/gu)?.length ?? 0;
  return arabic >= 1 || latin >= 2 || (latin === 1 && confidence > 80 && !/[0-9()]/.test(text));
}
