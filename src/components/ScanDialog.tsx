import React, { useEffect, useRef, useState } from 'react';
// The legacy build also runs on the older WebViews still found on Android phones.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { Box, createOcr } from '../engine/ocrClient';
import { asLine, classifyRecognition } from '../engine/recognitionClassification';
import { createTextOcr, isProse } from '../engine/textOcr';
import { segment } from '../engine/pageLayout';
import { tidyPage, toMs } from '../engine/toMs';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const blank = (w: number, h: number) => {
  const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  return c;
};
/** Even out grey paper without discarding stroke shades: the model reads greyscale better than pure black and white. */
function normalize(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!, img = g.getImageData(0, 0, c.width, c.height), d = img.data, hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
  let paper = 255;
  for (let seen = 0; paper > 0 && (seen += hist[paper]) < d.length / 4 * 0.3; paper--);
  if (paper >= 245 || paper < 90) return c;
  for (let i = 0; i < d.length; i += 4) { const v = Math.min(255, (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * 255 / paper); d[i] = d[i + 1] = d[i + 2] = v; }
  g.putImageData(img, 0, 0);
  return c;
}
async function* pages(file: File) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    try {
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n), viewport = page.getViewport({ scale: 2 });
        const c = blank(viewport.width, viewport.height);
        await page.render({ canvas: c, viewport }).promise;
        yield { c, n, total: pdf.numPages };
        page.cleanup();
      }
    } finally {
      await pdf.loadingTask.destroy();
    }
  } else {
    const img = await createImageBitmap(file);
    try {
      const k = Math.min(1, 2000 / Math.max(img.width, img.height));
      const c = blank(img.width * k, img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      yield { c, n: 1, total: 1 };
    } finally { img.close(); }
  }
}

export default function ScanDialog({ name, lang, onDone, onClose, sourceDataUrl, sourceMimeType, sourceAssetId, sourceNeedsReimport, onAssetLoaded }: { name: string; lang: 'ar' | 'en'; onDone: (text: string) => void; onClose: () => void; sourceDataUrl?: string; sourceMimeType?: string; sourceAssetId?: string; sourceNeedsReimport?: boolean; onAssetLoaded?: (dataUrl: string, mimeType: string) => void }) {
  const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [status, setStatus] = useState('');
  const ocr = useRef<ReturnType<typeof createOcr> | null>(null);
  const stopped = useRef(false);
  useEffect(() => { stopped.current = false; return () => { stopped.current = true; ocr.current?.close(); }; }, []);

  const [sheets, setSheets] = useState<HTMLCanvasElement[]>([]);
  const [index, setIndex] = useState(0);
  const [areas, setAreas] = useState<(Box & { page: number })[]>([]);
  const [drag, setDrag] = useState<Box | null>(null);
  const [busy, setBusy] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const start = useRef<[number, number] | null>(null);
  const fail = (e: unknown) => setStatus(t('فشل المسح: ', 'Scan failed: ') + ((e as Error).message || e));

  const load = async (file: File) => {
    setStatus(t('جارٍ فتح الملف…', 'Opening…')); setAreas([]); setIndex(0); setSheets([]);
    try {
      const list: HTMLCanvasElement[] = [];
      for await (const { c } of pages(file)) { if (stopped.current) return; list.push(c); setSheets([...list]); }
      setStatus(t('اسحب لتحديد مناطق بالأحمر، أو امسح الملف كاملاً.', 'Drag to mark areas in red, or scan the whole document.'));
    } catch (e) { fail(e); }
  };
  useEffect(() => {
    if (!sourceDataUrl) return;
    let active = true;
    fetch(sourceDataUrl).then(r => r.blob())
      .then(blob => { if (active) void load(new File([blob], name.split('/').pop() || 'scan', { type: sourceMimeType || blob.type })); })
      .catch(fail);
    return () => { active = false; };
  }, [sourceDataUrl]);

  useEffect(() => {
    const c = view.current, src = sheets[index];
    if (!c || !src) return;
    c.width = src.width; c.height = src.height;
    const g = c.getContext('2d')!;
    g.drawImage(src, 0, 0);
    g.strokeStyle = '#dc2626'; g.lineWidth = Math.max(3, src.width / 300);
    for (const r of [...areas.filter(a => a.page === index), ...(drag ? [drag] : [])]) g.strokeRect(r.x, r.y, r.w, r.h);
  }, [sheets, index, areas, drag]);

  const point = (e: React.PointerEvent): [number, number] => {
    const c = view.current!, r = c.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
    return [clamp((e.clientX - r.left) * c.width / r.width, c.width), clamp((e.clientY - r.top) * c.height / r.height, c.height)];
  };
  const box = ([ax, ay]: [number, number], [bx, by]: [number, number]): Box => ({ x: Math.round(Math.min(ax, bx)), y: Math.round(Math.min(ay, by)), w: Math.round(Math.abs(bx - ax)), h: Math.round(Math.abs(by - ay)) });

  const scan = async () => {
    setBusy(true);
    const math = createOcr(); ocr.current = math;
    let text: Awaited<ReturnType<typeof createTextOcr>> | null = null;
    try {
      setStatus(t('جارٍ تحميل محرك النص…', 'Loading the text engine…'));
      // Never wait forever: without the text engine, formulas are still read.
      const loading = createTextOcr();
      let timer = 0;
      text = await Promise.race([
        loading,
        new Promise<null>((resolve) => { timer = window.setTimeout(() => resolve(null), 30000); }),
      ]).catch(() => null);
      window.clearTimeout(timer);
      if (!text) void loading.then((late) => late.close()).catch(() => undefined);
      const targets = areas.length ? [...areas].sort((a, b) => a.page - b.page || a.y - b.y) : sheets.map((c, page) => ({ page, x: 0, y: 0, w: c.width, h: c.height }));
      const out: string[] = [];
      for (let k = 0; k < targets.length; k++) {
        const area = targets[k];
        // Small photos are enlarged so that thin strokes and small symbols survive.
        const zoom = Math.max(1, Math.min(3, 1600 / sheets[area.page].width));
        const crop = blank(area.w * zoom, area.h * zoom);
        crop.getContext('2d')!.drawImage(sheets[area.page], area.x, area.y, area.w, area.h, 0, 0, crop.width, crop.height);
        normalize(crop);
        const found = segment(crop);
        for (let i = 0; i < found.length; i++) {
          if (stopped.current) return;
          setStatus(`${t('منطقة', 'Area')} ${k + 1}/${targets.length} · ${t('سطر', 'line')} ${i + 1}/${found.length}`);
          const words = text ? await text.read(crop, found[i]) : { text: '', confidence: 0 };
          if (isProse(words.text, words.confidence) || (found[i].red && /[\u0621-\u064A]/.test(words.text))) out.push(`# ${words.text}${words.confidence < 70 ? '   (نص بخط اليد — راجع)' : ''}`);
          else {
            const read = await math.read(crop, found[i]);
            // "f(x) = x^n  →  y' = …" holds two statements.
            const parts = read.latex.split(/\\(?:long)?[rR]ightarrow(?![a-zA-Z])|\\to(?![a-zA-Z])/).map(tidyPage).filter(Boolean);
            for (const latex of parts) {
              const { ms, ok } = toMs(latex);
              if (ms) out.push(asLine(classifyRecognition({ ...read, latex, ms, review: !ok || read.confidence < 0.9 })));
            }
          }
        }
      }
      if (stopped.current) return;
      if (!out.length) return setStatus(t('لم أجد كتابة.', 'No content found.'));
      onDone(out.join('\n'));
    } catch (e) { if (!stopped.current) fail(e); }
    finally { math.close(); void text?.close(); if (!stopped.current) setBusy(false); }
  };

  const button = 'px-3 py-1.5 rounded border border-slate-300 text-sm cursor-pointer disabled:opacity-40';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" role="dialog" aria-modal="true" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="w-full max-w-4xl max-h-full flex flex-col gap-2 rounded-lg bg-white text-slate-800 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" accept="image/*,.pdf" disabled={busy} className="text-sm max-w-full min-w-0" onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); }} />
          <label className={`${button} scan-camera ${busy ? 'opacity-40' : ''}`}>
            📷 {t('التقاط صورة', 'Take photo')}
            <input type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = ''; }} />
          </label>
          {sheets.length > 1 && <>
            <button type="button" className={button} disabled={!index} onClick={() => setIndex(index - 1)}>‹</button>
            <span>{index + 1}/{sheets.length}</span>
            <button type="button" className={button} disabled={index >= sheets.length - 1} onClick={() => setIndex(index + 1)}>›</button>
          </>}
          <button type="button" className={`${button} bg-blue-600 text-white`} disabled={busy || !sheets.length} onClick={scan}>{areas.length ? t(`مسح المحدد (${areas.length})`, `Scan selection (${areas.length})`) : t('مسح الملف كاملاً', 'Scan whole document')}</button>
          <button type="button" className={button} disabled={busy || !areas.length} onClick={() => setAreas([])}>{t('مسح التحديد', 'Clear selection')}</button>
          <button type="button" className={button} onClick={onClose}>{t('إلغاء', 'Cancel')}</button>
        </div>
        <p role="status" className="text-sm">{status}</p>
        {sheets.length > 0 && <div className="overflow-auto min-h-0 bg-slate-100" dir="ltr">
          <canvas ref={view} className="max-w-full mx-auto block cursor-crosshair" style={{ touchAction: 'none' }}
            onPointerDown={e => { if (busy) return; e.currentTarget.setPointerCapture(e.pointerId); start.current = point(e); }}
            onPointerMove={e => { if (start.current) setDrag(box(start.current, point(e))); }}
            onPointerUp={e => { if (!start.current) return; const r = box(start.current, point(e)); start.current = null; setDrag(null); if (r.w > 12 && r.h > 12) setAreas([...areas, { ...r, page: index }]); }} />
        </div>}
      </div>
    </div>
  );
}
