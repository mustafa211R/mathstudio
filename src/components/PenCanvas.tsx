import { toMs } from '../engine/toMs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PenLine, StickyNote, Eraser, Hand, Undo2, Redo2, ZoomIn, ZoomOut, Square, Circle, Triangle, ArrowRight, Type, Palette, Minus } from 'lucide-react';
import {
  BrushType, History, Pen, PenDoc, PenOptions, ShapeKind, Stroke, ToolbarPosition,
  WhiteboardLayout, WhiteboardMode, WhiteboardNote, WhiteboardShape,
  enhanceStroke, matrixCells, hits, lines, parsePen, uid,
} from '../engine/whiteboard';
import { Read, createOcr } from '../engine/ocrClient';
import { asLine, classifyRecognition } from '../engine/recognitionClassification';

type Tool = Pen | 'erase' | 'scroll' | 'text' | ShapeKind;
const PAINT_COLORS = ['#000000', '#ffffff', '#7f7f7f', '#c3c3c3', '#880015', '#ed1c24', '#ff7f27', '#fff200', '#22b14c', '#00a2e8', '#3f48cc', '#a349a4', '#604b00', '#ffaec9', '#ffc90e', '#efe4b0', '#b5e61d', '#99d9ea', '#7092be', '#c8bfe7', '#333333', '#555555', '#999999', '#dddddd'];
const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;
const PAGE_GAP = 28;
const DEFAULT_DOC = (): PenDoc => parsePen('')!;

function drawSmoothPath(ctx: CanvasRenderingContext2D, points: number[][]) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  if (points.length === 1) {
    ctx.arc(points[0][0], points[0][1], Math.max(0.5, ctx.lineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (points.length === 2) {
    ctx.lineTo(points[1][0], points[1][1]);
    return;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const current = points[i], next = points[i + 1];
    const mx = (current[0] + next[0]) / 2, my = (current[1] + next[1]) / 2;
    ctx.quadraticCurveTo(current[0], current[1], mx, my);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last[0], last[1]);
}

function drawInkStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const points = stroke.points;
  if (!points.length) return;
  const brush = stroke.brush || 'pen';
  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  const drawLine = (width: number, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(0.75, width);
    drawSmoothPath(ctx, points);
    ctx.stroke();
  };

  if (brush === 'airbrush') {
    let seed = [...stroke.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 17);
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const radius = Math.max(3, stroke.width * 2.1);
    ctx.globalAlpha = 0.16;
    const samples: number[][] = [];
    if (points.length === 1) samples.push(points[0]);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(distance / Math.max(3, radius * 0.75)));
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        samples.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    const stride = Math.max(1, Math.floor(samples.length / 180));
    for (let i = 0; i < samples.length; i += stride) {
      const [x, y] = samples[i];
      for (let j = 0; j < 8; j++) {
        const angle = random() * Math.PI * 2, r = Math.sqrt(random()) * radius;
        ctx.beginPath(); ctx.arc(x + Math.cos(angle) * r, y + Math.sin(angle) * r, Math.max(0.45, stroke.width * 0.16), 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (brush === 'brush') {
    ctx.shadowColor = stroke.color; ctx.shadowBlur = Math.max(0.5, stroke.width * 0.18);
    drawLine(stroke.width * 1.35, 0.92);
  } else if (brush === 'marker') {
    drawLine(stroke.width * 2.2, 0.36);
  } else if (brush === 'highlighter') {
    ctx.lineCap = 'square';
    drawLine(stroke.width * 3.2, 0.25);
  } else if (brush === 'pencil') {
    ctx.setLineDash([1.1, 0.55]);
    drawLine(stroke.width * 0.85, 0.72);
  } else if (brush === 'natural-pencil') {
    ctx.setLineDash([0.65, 0.9]);
    drawLine(stroke.width * 0.72, 0.58);
  } else if (brush === 'calligraphy1') {
    ctx.lineCap = 'butt'; ctx.lineJoin = 'bevel';
    drawLine(stroke.width * 1.65, 0.96);
  } else if (brush === 'calligraphy2') {
    ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
    drawLine(stroke.width * 0.78, 0.98);
  } else if (brush === 'oil') {
    ctx.shadowColor = stroke.color; ctx.shadowBlur = Math.max(1, stroke.width * 0.45);
    drawLine(stroke.width * 1.45, 0.82);
  } else if (brush === 'crayon') {
    ctx.setLineDash([2.2, 1.3]);
    drawLine(stroke.width * 1.25, 0.78);
  } else if (brush === 'watercolor') {
    ctx.shadowColor = stroke.color; ctx.shadowBlur = Math.max(2, stroke.width * 1.4);
    drawLine(stroke.width * 1.9, 0.12);
    ctx.shadowBlur = 0; drawLine(stroke.width * 1.25, 0.18);
    drawLine(stroke.width * 0.8, 0.22);
  } else {
    drawLine(stroke.width, 1);
  }
  ctx.restore();
}

function inkImage(ink: Stroke[]) {
  const pts = ink.flatMap(s => s.points);
  if (!pts.length) {
    const c = document.createElement('canvas'); c.width = c.height = 48;
    return { c, box: { x: 0, y: 0, w: 48, h: 48 } };
  }
  const [x0, y0, x1, y1] = pts.reduce((a, p) => [
    Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1]),
  ], [Infinity, Infinity, -Infinity, -Infinity]);
  const lw = Math.max(4, (y1 - y0) / 16, 3), c = document.createElement('canvas');
  c.width = Math.max(48, Math.ceil(x1 - x0 + lw * 2)); c.height = Math.max(48, Math.ceil(y1 - y0 + lw * 2));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.translate(lw - x0, lw - y0);
  g.strokeStyle = '#000'; g.lineWidth = lw; g.lineCap = g.lineJoin = 'round';
  for (const { points } of ink) { g.beginPath(); g.moveTo(points[0][0], points[0][1]); points.forEach(p => g.lineTo(p[0], p[1])); g.stroke(); }
  return { c, box: { x: 0, y: 0, w: c.width, h: c.height } };
}

function shapeDistance(shape: WhiteboardShape, x: number, y: number): number {
  const { x1, y1, x2, y2 } = shape;
  if (shape.kind === 'line' || shape.kind === 'arrow') {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
  }
  const left = Math.min(x1, x2), right = Math.max(x1, x2), top = Math.min(y1, y2), bottom = Math.max(y1, y2);
  if (shape.kind === 'ellipse') {
    const rx = Math.max(1, (right - left) / 2), ry = Math.max(1, (bottom - top) / 2);
    const normalized = Math.abs(Math.hypot((x - (left + right) / 2) / rx, (y - (top + bottom) / 2) / ry) - 1);
    return normalized * Math.min(rx, ry);
  }
  const nearX = Math.max(left - 8, Math.min(right + 8, x));
  const nearY = Math.max(top - 8, Math.min(bottom + 8, y));
  if (x >= left - 8 && x <= right + 8 && y >= top - 8 && y <= bottom + 8) {
    return Math.min(Math.abs(x - left), Math.abs(x - right), Math.abs(y - top), Math.abs(y - bottom));
  }
  return Math.hypot(x - nearX, y - nearY);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = word; }
      else line = next;
    }
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

function drawShape(ctx: CanvasRenderingContext2D, s: WhiteboardShape) {
  const { x1, y1, x2, y2 } = s;
  ctx.save(); ctx.strokeStyle = s.color; ctx.lineWidth = s.width; ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (s.kind === 'line' || s.kind === 'arrow') {
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (s.kind === 'arrow') {
      const a = Math.atan2(y2 - y1, x2 - x1), head = Math.max(9, s.width * 3.5);
      ctx.beginPath(); ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(a - Math.PI / 6), y2 - head * Math.sin(a - Math.PI / 6));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(a + Math.PI / 6), y2 - head * Math.sin(a + Math.PI / 6));
      ctx.stroke();
    }
  } else {
    const x = Math.min(x1, x2), y = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
    if (s.kind === 'rectangle') ctx.rect(x, y, w, h);
    else if (s.kind === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
    else if (s.kind === 'triangle') { ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); }
    ctx.stroke();
  }
  ctx.restore();
}

function drawDocument(ctx: CanvasRenderingContext2D, doc: PenDoc, width: number, height: number) {
  const bg = doc.background || '#ffffff';
  ctx.save();
  ctx.fillStyle = doc.mode === 'notebook' ? '#e8edf3' : bg;
  ctx.fillRect(0, 0, width, height);

  const drawPattern = (x: number, y: number, w: number, h: number) => {
    const layout = doc.layout || (doc.mode === 'notebook' ? 'ruled' : 'blank');
    if (layout === 'blank') return;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    if (layout === 'dots') {
      ctx.fillStyle = 'rgba(95, 115, 140, .34)';
      for (let py = y + 20; py < y + h; py += 24) for (let px = x + 20; px < x + w; px += 24) {
        ctx.beginPath(); ctx.arc(px, py, 1, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.strokeStyle = layout === 'grid' ? 'rgba(110, 135, 165, .22)' : 'rgba(90, 135, 190, .28)';
      ctx.lineWidth = 1;
      const step = 28;
      for (let py = y + step; py < y + h; py += step) {
        ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x + w, py); ctx.stroke();
      }
      if (layout === 'grid') for (let px = x + step; px < x + w; px += step) {
        ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px, y + h); ctx.stroke();
      }
    }
    ctx.restore();
  };

  if (doc.mode === 'notebook') {
    const count = Math.max(1, doc.pageCount || 1);
    for (let i = 0; i < count; i++) {
      const y = i * (PAGE_HEIGHT + PAGE_GAP) + 10;
      ctx.save();
      ctx.shadowColor = 'rgba(20, 35, 55, .16)'; ctx.shadowBlur = 9; ctx.shadowOffsetY = 2;
      ctx.fillStyle = bg; ctx.fillRect(0, y, PAGE_WIDTH, PAGE_HEIGHT);
      ctx.restore();
      ctx.strokeStyle = 'rgba(90, 105, 125, .28)'; ctx.lineWidth = 1; ctx.strokeRect(0.5, y + 0.5, PAGE_WIDTH - 1, PAGE_HEIGHT - 1);
      drawPattern(0, y, PAGE_WIDTH, PAGE_HEIGHT);
      if ((doc.layout || 'ruled') !== 'grid') {
        ctx.strokeStyle = 'rgba(220, 80, 85, .42)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(58, y); ctx.lineTo(58, y + PAGE_HEIGHT); ctx.stroke();
      }
    }
  } else {
    drawPattern(0, 0, width, height);
  }

  for (const stroke of doc.strokes) drawInkStroke(ctx, stroke);
  for (const shape of doc.shapes || []) drawShape(ctx, shape);
  for (const note of doc.notes || []) {
    ctx.save(); ctx.fillStyle = note.color; ctx.font = `${note.fontSize}px Arial, sans-serif`;
    ctx.textBaseline = 'top';
    const rows = wrapText(ctx, note.text, 320);
    rows.forEach((line, i) => ctx.fillText(line, note.x, note.y + i * note.fontSize * 1.35));
    ctx.restore();
  }
  ctx.restore();
}

function canvasForDocument(doc: PenDoc, width: number, height: number, scale = 1): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawDocument(ctx, doc, width, height);
  return canvas;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function jpegBytes(canvas: HTMLCanvasElement): Uint8Array {
  const data = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function pdfFromJpegs(images: { bytes: Uint8Array; width: number; height: number }[]): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0];
  const push = (bytes: Uint8Array) => { chunks.push(bytes); offset += bytes.length; };
  const pushText = (text: string) => push(enc.encode(text));
  const pageW = 595.28, pageH = 841.89;
  const pageIds = images.map((_, i) => 3 + i * 3);
  const maxId = 2 + images.length * 3;
  pushText('%PDF-1.4\n');
  const object = (id: number, body: Uint8Array | string) => {
    offsets[id] = offset;
    pushText(`${id} 0 obj\n`);
    if (typeof body === 'string') pushText(body); else push(body);
    pushText('\nendobj\n');
  };
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${images.length} >>`);
  images.forEach((img, i) => {
    const pageId = 3 + i * 3, imageId = pageId + 1, contentId = pageId + 2;
    const ratio = Math.min((pageW - 40) / img.width, (pageH - 40) / img.height);
    const w = img.width * ratio, h = img.height * ratio;
    const x = (pageW - w) / 2, y = (pageH - h) / 2;
    object(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    offsets[imageId] = offset;
    pushText(`${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`);
    push(img.bytes); pushText('\nendstream\nendobj\n');
    const stream = `q\n${w.toFixed(3)} 0 0 ${h.toFixed(3)} ${x.toFixed(3)} ${y.toFixed(3)} cm\n/Im0 Do\nQ\n`;
    object(contentId, `<< /Length ${enc.encode(stream).length} >>\nstream\n${stream}endstream`);
  });
  const xref = offset;
  pushText(`xref\n0 ${maxId + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= maxId; id++) pushText(`${String(offsets[id] || 0).padStart(10, '0')} 00000 n \n`);
  pushText(`trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export default function PenCanvas({ name, content, lang, onChange }: { name: string; content: string; lang: 'ar' | 'en'; onChange: (c: string) => void }) {
  const t = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const [doc, setDoc] = useState<PenDoc>(() => parsePen(content) ?? DEFAULT_DOC());
  const validContent = useMemo(() => parsePen(content) !== null, [content]);
  const [tool, setTool] = useState<Tool>('math');
  const [results, setResults] = useState<Record<string, Read>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState({ w: 900, h: 520 });
  const [shapePreview, setShapePreview] = useState<WhiteboardShape | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [openPalette, setOpenPalette] = useState<'pen' | 'background' | null>(null);
  const [zoom, setZoom] = useState(doc.zoom || 1);
  const scroller = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const gestureBefore = useRef<PenDoc | null>(null);
  const gestureChanged = useRef(false);
  const lastY = useRef(0);
  const penSeen = useRef(false);
  const history = useRef<{ past: PenDoc[]; future: PenDoc[] }>({ past: [], future: [] });
  const ocr = useRef<ReturnType<typeof createOcr> | null>(null);
  const recognizeRef = useRef<() => void>(() => {});

  const pens = doc.pens || DEFAULT_DOC().pens!;
  const activePen: Pen = tool === 'note' ? 'note' : 'math';
  const activePenOptions: PenOptions = pens[activePen];
  const groups = useMemo(() => lines(doc.strokes).map(ink => ({ key: ink.map(s => s.id).join('|'), ink })), [doc.strokes]);
  const maxDrawingY = useMemo(() => {
    const strokeBottom = doc.strokes.reduce((m, s) => s.points.reduce((n, p) => Math.max(n, p[1]), m), 0);
    const shapeBottom = (doc.shapes || []).reduce((m, s) => Math.max(m, s.y1, s.y2), 0);
    const noteBottom = (doc.notes || []).reduce((m, n) => Math.max(m, n.y + n.fontSize * 3), 0);
    return Math.max(strokeBottom, shapeBottom, noteBottom, 0);
  }, [doc.strokes, doc.shapes, doc.notes]);
  const logicalWidth = doc.mode === 'notebook' ? PAGE_WIDTH : Math.max(320, view.w);
  const pageStride = PAGE_HEIGHT + PAGE_GAP;
  const logicalHeight = doc.mode === 'notebook'
    ? Math.max(1, doc.pageCount || 1) * pageStride + 20
    : Math.max(PAGE_HEIGHT, maxDrawingY + 320);

  const saveDoc = useCallback((nextOrUpdater: PenDoc | ((previous: PenDoc) => PenDoc)) => {
    setDoc(previous => {
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(previous) : nextOrUpdater;
      onChange(JSON.stringify(next));
      return next;
    });
  }, [onChange]);

  const remember = (previous: PenDoc) => {
    history.current.past = [...history.current.past.slice(-79), previous];
    history.current.future = [];
  };
  const travel = (dir: 'undo' | 'redo') => {
    const from = dir === 'undo' ? history.current.past : history.current.future;
    if (!from.length) return;
    const target = from[from.length - 1];
    const rest = from.slice(0, -1);
    history.current = dir === 'undo'
      ? { past: rest, future: [...history.current.future, doc] }
      : { past: [...history.current.past, doc], future: rest };
    setShapePreview(null); live.current = null;
    saveDoc(target);
  };

  const paint = useCallback(() => {
    const c = canvas.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.ceil(logicalWidth * zoom * dpr));
    const pixelHeight = Math.max(1, Math.ceil(logicalHeight * zoom * dpr));
    if (c.width !== pixelWidth || c.height !== pixelHeight) { c.width = pixelWidth; c.height = pixelHeight; }
    const g = c.getContext('2d'); if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0);
    const liveDoc = live.current ? { ...doc, strokes: [...doc.strokes, live.current] } : doc;
    drawDocument(g, liveDoc, logicalWidth, logicalHeight);
    if (shapePreview) drawShape(g, shapePreview);
  }, [doc, logicalWidth, logicalHeight, zoom, shapePreview]);

  useEffect(paint, [paint]);
  useEffect(() => { setZoom(doc.zoom || 1); }, [doc.zoom]);

  useEffect(() => {
    const el = scroller.current; if (!el) return;
    (ocr.current ??= createOcr()).warm();
    const observer = new ResizeObserver(() => setView({ w: Math.max(320, el.clientWidth), h: Math.max(200, el.clientHeight) }));
    observer.observe(el);
    setView({ w: Math.max(320, el.clientWidth), h: Math.max(200, el.clientHeight) });
    return () => { observer.disconnect(); ocr.current?.close(); };
  }, []);

  const at = (e: React.PointerEvent): [number, number] => {
    const rect = canvas.current!.getBoundingClientRect();
    return [(e.clientX - rect.left) / zoom, (e.clientY - rect.top) / zoom];
  };

  const eraseAt = (x: number, y: number) => {
    saveDoc(prev => {
      const nextStrokes = prev.strokes.filter(s => !hits(s, x, y, 11 / zoom));
      const nextShapes = (prev.shapes || []).filter(s => shapeDistance(s, x, y) > 12 / zoom);
      const nextNotes = (prev.notes || []).filter(n => {
        const width = Math.max(40, n.text.length * n.fontSize * 0.65);
        return !(x >= n.x - 8 && x <= n.x + width && y >= n.y - 8 && y <= n.y + n.fontSize * 3);
      });
      if (nextStrokes.length === prev.strokes.length && nextShapes.length === (prev.shapes || []).length && nextNotes.length === (prev.notes || []).length) return prev;
      gestureChanged.current = true;
      return { ...prev, strokes: nextStrokes, shapes: nextShapes, notes: nextNotes };
    });
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'pen') penSeen.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    lastY.current = e.clientY;
    if (tool === 'scroll' || (penSeen.current && e.pointerType === 'touch') || !e.isPrimary) return;
    const [x, y] = at(e);
    gestureBefore.current = doc;
    gestureChanged.current = false;
    if (tool === 'erase') eraseAt(x, y);
    else if (tool === 'text') {
      const value = textDraft.trim();
      if (value) {
        const note: WhiteboardNote = { id: uid(), x, y, text: value, color: pens.note.color, fontSize: 19 };
        remember(doc); saveDoc(prev => ({ ...prev, notes: [...(prev.notes || []), note] }));
        setTextDraft(''); setTool('note');
      } else setError(t('اكتب نص الملاحظة أولاً ثم انقر على اللوح.', 'Enter a note first, then tap the canvas to place it.'));
    } else if (['line', 'arrow', 'rectangle', 'ellipse', 'triangle'].includes(tool)) {
      const shape: WhiteboardShape = { id: uid(), kind: tool as ShapeKind, x1: x, y1: y, x2: x, y2: y, color: pens.math.color, width: pens.math.width };
      setShapePreview(shape);
    } else {
      live.current = {
        id: uid(), pen: tool as Pen, ...pens[tool as Pen],
        points: [[x, y, e.pointerType === 'pen' ? e.pressure : 0.5]],
      };
      paint();
    }
  };

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (live.current && e.isPrimary) {
      const [x, y] = at(e);
      live.current.points.push([x, y, e.pointerType === 'pen' ? e.pressure : 0.5]);
      paint();
    } else if (tool === 'erase' && gestureBefore.current) {
      eraseAt(...at(e));
    } else if (shapePreview && e.isPrimary) {
      const [x, y] = at(e); setShapePreview({ ...shapePreview, x2: x, y2: y });
    } else if (tool === 'scroll' || e.pointerType === 'touch') {
      if (scroller.current) scroller.current.scrollTop -= e.clientY - lastY.current;
      lastY.current = e.clientY;
    }
  };

  const up = () => {
    const stroke = live.current;
    live.current = null;
    if (stroke) {
      remember(doc);
      setError('');
      saveDoc(prev => ({ ...prev, strokes: [...prev.strokes, stroke] }));
      setResults(all => { const next = { ...all }; delete next[groups.find(g => g.ink.some(s => s.id === stroke.id))?.key || '']; return next; });
    } else if (shapePreview) {
      const shape = shapePreview; setShapePreview(null);
      if (Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) > 3) {
        remember(doc); saveDoc(prev => ({ ...prev, shapes: [...(prev.shapes || []), shape] }));
      }
    } else if (gestureChanged.current && gestureBefore.current) {
      remember(gestureBefore.current);
    }
    gestureBefore.current = null; gestureChanged.current = false;
  };

  const pending = groups.filter(g => !results[g.key]).map(g => g.key).join('|');
  const recognize = async () => {
    if (!groups.length || busy) return;
    setBusy(true); setError('');
    const engine = ocr.current ??= createOcr();
    try {
      for (const group of groups) {
        if (results[group.key]) continue;
        const pts = group.ink.flatMap(s => s.points), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        // A long flat line alone is an underline or divider, not mathematics.
        const divider = group.ink.length === 1 && Math.max(...xs) - Math.min(...xs) > 90 && Math.max(...ys) - Math.min(...ys) < 10;
        if (divider) { setResults(all => ({ ...all, [group.key]: { latex: '', ms: '', confidence: 1, review: false, kind: 'note' } })); continue; }
        const grid = matrixCells(group.ink);
        if (grid) {
          const cells: Read[][] = [];
          for (const row of grid) {
            cells.push([]);
            for (const ink of row) {
              // A lone digit is easily misread: give the model context by drawing "=" before it, then drop it.
              const p = ink.flatMap(s => s.points), x = Math.min(...p.map(q => q[0])), y0 = Math.min(...p.map(q => q[1])), h = Math.max(...p.map(q => q[1])) - y0;
              const bar = (y: number, id: string): Stroke => ({ ...ink[0], id, points: [[x - h * 0.75, y, 0.5], [x - h * 0.25, y, 0.5]] });
              const img = inkImage([bar(y0 + h * 0.4, 'eq1'), bar(y0 + h * 0.65, 'eq2'), ...ink]);
              const read = await engine.read(img.c, img.box);
              const latex = read.latex.replace(/^[\s{}]*(\\math[a-z]+\s*)?[{\s]*=/, '');
              const { ms, ok } = toMs(latex);
              cells[cells.length - 1].push({ ...read, latex, ms, review: !ok || read.confidence < 0.9 });
            }
          }
          const flat = cells.flat();
          setResults(all => ({ ...all, [group.key]: {
            latex: `\\begin{bmatrix}${cells.map(r => r.map(c => c.latex).join('&')).join('\\\\')}\\end{bmatrix}`,
            ms: `[${cells.map(r => r.map(c => c.ms).join(', ')).join('; ')}]`,
            confidence: Math.min(...flat.map(c => c.confidence)), review: flat.some(c => c.review), kind: 'equation',
          } }));
          continue;
        }
        const { c, box } = inkImage(group.ink);
        const result = await engine.read(c, box);
        const classified = classifyRecognition(result);
        setResults(all => ({ ...all, [group.key]: classified }));
      }
    } catch (e) {
      engine.close(); ocr.current = null;
      if ((e as Error).message !== 'cancelled') setError((e as Error).message || t('تعذر التعرف على الكتابة.', 'Recognition failed.'));
    } finally { setBusy(false); }
  };
  recognizeRef.current = () => { void recognize(); };

  useEffect(() => {
    if (!doc.autoRecognize || busy || error || !pending) return;
    const timer = window.setTimeout(() => recognizeRef.current(), 700);
    return () => window.clearTimeout(timer);
  }, [doc.strokes, doc.autoRecognize, busy, pending]);

  const insert = (text: string) => window.dispatchEvent(new CustomEvent('ms:insert', { detail: { from: name, text } }));

  const setPenOption = (pen: Pen, patch: Partial<PenOptions>) => {
    saveDoc(prev => ({ ...prev, pens: { ...(prev.pens || DEFAULT_DOC().pens!), [pen]: { ...(prev.pens || DEFAULT_DOC().pens!)[pen], ...patch } } }));
  };
  const setZoomValue = (value: number) => {
    const next = Math.max(0.35, Math.min(2.5, Math.round(value * 10) / 10));
    setZoom(next); saveDoc(prev => ({ ...prev, zoom: next }));
  };
  const enhance = () => {
    if (!doc.strokes.length) return;
    remember(doc);
    saveDoc(prev => ({ ...prev, strokes: prev.strokes.map(enhanceStroke) }));
    setResults({});
  };
  const addPage = () => { remember(doc); saveDoc(prev => ({ ...prev, pageCount: Math.min(100, (prev.pageCount || 1) + 1) })); };
  const toggleMode = () => {
    remember(doc);
    const enteringNotebook = doc.mode !== 'notebook';
    setZoomValue(enteringNotebook ? Math.min(1, view.w / PAGE_WIDTH) : 1);
    saveDoc(prev => ({ ...prev, mode: enteringNotebook ? 'notebook' : 'board', layout: enteringNotebook ? (prev.layout === 'blank' ? 'ruled' : prev.layout) : 'blank' }));
  };

  const exportImage = () => {
    const base = name.replace(/\.pen$/i, '').replace(/[^\w\-\u0600-\u06ff]+/g, '_') || 'whiteboard';
    const width = doc.mode === 'notebook' ? PAGE_WIDTH : logicalWidth;
    const height = doc.mode === 'notebook' ? (doc.pageCount || 1) * pageStride + 20 : logicalHeight;
    const scale = Math.min(2, 3000 / width, 8000 / height);
    const full = canvasForDocument(doc, width, height, scale);
    full.toBlob(blob => { if (blob) downloadBlob(blob, `${base}.png`); }, 'image/png');
  };

  const exportPdf = () => {
    const base = name.replace(/\.pen$/i, '').replace(/[^\w\-\u0600-\u06ff]+/g, '_') || 'whiteboard';
    const width = doc.mode === 'notebook' ? PAGE_WIDTH : logicalWidth;
    const totalHeight = logicalHeight;
    const pageTotal = doc.mode === 'notebook' ? (doc.pageCount || 1) : Math.max(1, Math.ceil(totalHeight / PAGE_HEIGHT));
    const scale = Math.min(2, 2800 / width);
    const images: { bytes: Uint8Array; width: number; height: number }[] = [];
    for (let i = 0; i < pageTotal; i++) {
      const sourceTop = doc.mode === 'notebook' ? i * pageStride + 10 : i * PAGE_HEIGHT;
      const sliceHeight = Math.max(1, Math.min(PAGE_HEIGHT, totalHeight - sourceTop));
      const page = document.createElement('canvas');
      page.width = Math.max(1, Math.ceil(width * scale));
      page.height = Math.max(1, Math.ceil(sliceHeight * scale));
      const context = page.getContext('2d')!;
      context.setTransform(scale, 0, 0, scale, 0, -sourceTop * scale);
      drawDocument(context, doc, width, totalHeight);
      images.push({ bytes: jpegBytes(page), width: page.width, height: page.height });
    }
    downloadBlob(pdfFromJpegs(images), `${base}.pdf`);
  };

  const button = (label: React.ReactNode, action: () => void, active = false, disabled = false, title?: string) => (
    <button type="button" onClick={action} disabled={disabled} aria-pressed={active} aria-label={title} title={title || (typeof label === 'string' ? label : undefined)}
      className={`wb-tool-button ${active ? 'is-active' : ''}`}>
      {label}
    </button>
  );
  const position = (doc.toolbarPosition || 'top') as ToolbarPosition;
  const [menuOpen, setMenuOpen] = useState(false);
  const applyColor = (target: 'pen' | 'background', color: string) => {
    if (target === 'pen') setPenOption(activePen, { color });
    else saveDoc(prev => ({ ...prev, background: color }));
    setOpenPalette(null);
  };
  const colorPalette = (target: 'pen' | 'background', current: string) => (
    <div className="wb-palette-wrap">
      <button type="button" className="wb-palette-trigger" aria-label={target === 'pen' ? t('لوحة ألوان القلم', 'Pen color palette') : t('لوحة ألوان الخلفية', 'Background color palette')}
        title={target === 'pen' ? t('ألوان القلم', 'Pen colors') : t('ألوان الخلفية', 'Background colors')}
        onClick={() => setOpenPalette(openPalette === target ? null : target)}>
        <span className="wb-color-current" style={{ backgroundColor: current }} />
        <Palette size={15} />
      </button>
      {openPalette === target && <div className="wb-color-palette" role="group" aria-label={target === 'pen' ? t('ألوان القلم', 'Pen colors') : t('ألوان الخلفية', 'Background colors')}>
        {PAINT_COLORS.map(color => <button key={color} type="button" className={`wb-color-swatch ${current.toLowerCase() === color.toLowerCase() ? 'is-selected' : ''}`}
          style={{ backgroundColor: color }} title={color} aria-label={color} onClick={() => applyColor(target, color)} />)}
      </div>}
    </div>
  );
  const toolbar = !menuOpen ? null : (
    <div className={`wb-toolbar wb-toolbar-${position}`} style={{ direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
      <div className="wb-tool-group wb-tool-main">
        {button(<span className="wb-icon-tool"><PenLine size={16} /><b>x²</b></span>, () => setTool('math'), tool === 'math', false, t('قلم رياضي', 'Math pen'))}
        {button(<span className="wb-icon-tool"><PenLine size={16} /><StickyNote size={14} /></span>, () => setTool('note'), tool === 'note', false, t('قلم ملاحظات', 'Note pen'))}
        {button(<Eraser size={17} />, () => setTool('erase'), tool === 'erase', false, t('ممحاة', 'Eraser'))}
        {button(<Hand size={17} />, () => setTool('scroll'), tool === 'scroll', false, t('تحريك اللوح', 'Pan canvas'))}
      </div>
      <div className="wb-tool-group">
        <label className="wb-control-label">{t('الفرشاة', 'Brush')}
          <select aria-label={t('نوع الفرشاة', 'Brush type')} value={activePenOptions.brush} disabled={tool !== 'math' && tool !== 'note'} onChange={e => setPenOption(activePen, { brush: e.target.value as BrushType })}>
            <option value="pen">{t('قلم حبر', 'Pen')}</option>
            <option value="brush">{t('فرشاة', 'Brush')}</option>
            <option value="pencil">{t('قلم رصاص', 'Pencil')}</option>
            <option value="marker">{t('قلم تحديد', 'Marker')}</option>
            <option value="highlighter">{t('قلم تمييز', 'Highlighter')}</option>
            <option value="calligraphy1">{t('خط عربي 1', 'Calligraphy brush 1')}</option>
            <option value="calligraphy2">{t('خط عربي 2', 'Calligraphy brush 2')}</option>
            <option value="airbrush">{t('بخاخ', 'Airbrush')}</option>
            <option value="oil">{t('فرشاة زيتية', 'Oil brush')}</option>
            <option value="crayon">{t('طباشير شمعي', 'Crayon')}</option>
            <option value="natural-pencil">{t('قلم طبيعي', 'Natural pencil')}</option>
            <option value="watercolor">{t('ألوان مائية', 'Watercolor')}</option>
          </select>
        </label>
        <div className="wb-control-stack">
          <span className="wb-small-label">{t('اللون', 'Color')}</span>
          {colorPalette('pen', activePenOptions.color)}
        </div>
        <label className="wb-control-label wb-width-label">{t('الحجم', 'Size')}
          <input aria-label={t('حجم الفرشاة', 'Brush size')} type="range" min={1} max={40} step={1} value={activePenOptions.width} disabled={tool !== 'math' && tool !== 'note'} onChange={e => setPenOption(activePen, { width: Number(e.target.value) })} />
          <span className="wb-brush-tip" style={{ width: Math.max(3, Math.min(22, activePenOptions.width)), height: Math.max(3, Math.min(22, activePenOptions.width)), backgroundColor: activePenOptions.color }} />
          <span className="wb-size-value">{activePenOptions.width}px</span>
        </label>
      </div>
      <div className="wb-tool-group wb-shape-tools" aria-label={t('أدوات الأشكال', 'Shape tools')}>
        {button(<Minus size={17} />, () => setTool('line'), tool === 'line', false, t('خط', 'Line'))}
        {button(<ArrowRight size={17} />, () => setTool('arrow'), tool === 'arrow', false, t('سهم', 'Arrow'))}
        {button(<Square size={16} />, () => setTool('rectangle'), tool === 'rectangle', false, t('مستطيل', 'Rectangle'))}
        {button(<Circle size={16} />, () => setTool('ellipse'), tool === 'ellipse', false, t('دائرة أو شكل بيضاوي', 'Ellipse'))}
        {button(<Triangle size={16} />, () => setTool('triangle'), tool === 'triangle', false, t('مثلث', 'Triangle'))}
        <input className="wb-note-input" aria-label={t('نص الملاحظة', 'Note text')} value={textDraft} onChange={e => setTextDraft(e.target.value)} placeholder={t('اكتب ملاحظة...', 'Write a note...')} />
        {button(<Type size={16} />, () => {
          if (!textDraft.trim()) { setError(t('اكتب نص الملاحظة أولاً.', 'Enter note text first.')); return; }
          setError(''); setTool('text');
        }, tool === 'text', !textDraft.trim(), t('إضافة نص كملاحظة', 'Add text note'))}
      </div>
      <div className="wb-tool-group">
        <div className="wb-control-stack">
          <span className="wb-small-label">{t('الخلفية', 'Background')}</span>
          {colorPalette('background', doc.background || '#ffffff')}
        </div>
        <label className="wb-control-label">{t('التخطيط', 'Layout')}
          <select value={doc.layout || 'blank'} onChange={e => saveDoc(prev => ({ ...prev, layout: e.target.value as WhiteboardLayout }))}>
            <option value="blank">{t('فارغ', 'Blank')}</option>
            <option value="ruled">{t('مسطر', 'Ruled')}</option>
            <option value="grid">{t('شبكة', 'Grid')}</option>
            <option value="dots">{t('نقاط', 'Dots')}</option>
          </select>
        </label>
        {button(doc.mode === 'notebook' ? t('وضع اللوح', 'Board') : t('وضع الدفتر', 'Notebook'), toggleMode, doc.mode === 'notebook')}
        {doc.mode === 'notebook' && button(t('＋ صفحة', '＋ Page'), addPage, false, (doc.pageCount || 1) >= 100)}
      </div>
      <div className="wb-tool-group">
        <label className="wb-control-label">{t('مكان الأدوات', 'Toolbar')}
          <select value={position} onChange={e => saveDoc(prev => ({ ...prev, toolbarPosition: e.target.value as ToolbarPosition }))}>
            <option value="right">{t('يمين', 'Right')}</option><option value="left">{t('يسار', 'Left')}</option>
            <option value="top">{t('أعلى', 'Top')}</option><option value="bottom">{t('أسفل', 'Bottom')}</option>
          </select>
        </label>
        <label className="wb-check-label"><input type="checkbox" checked={!!doc.autoRecognize} onChange={e => saveDoc(prev => ({ ...prev, autoRecognize: e.target.checked }))} /> {t('تعرّف تلقائي', 'Auto recognize')}</label>
        {button(t('تنعيم الخط', 'Smooth stroke'), enhance, false, !doc.strokes.length)}
        {button(t('تعرّف', 'Recognize'), recognize, false, busy || !groups.length)}
      </div>
      <div className="wb-tool-group">
        {button(<ZoomOut size={16} />, () => setZoomValue(zoom - 0.1), false, zoom <= 0.35, t('تصغير', 'Zoom out'))}
        <span className="wb-zoom-value">{Math.round(zoom * 100)}%</span>
        {button(<ZoomIn size={16} />, () => setZoomValue(zoom + 0.1), false, zoom >= 2.5, t('تكبير', 'Zoom in'))}
        {button(t('ملاءمة', 'Fit'), () => setZoomValue(doc.mode === 'notebook' ? Math.min(1, view.w / PAGE_WIDTH) : 1))}
        {button(<Undo2 size={16} />, () => travel('undo'), false, !history.current.past.length, t('تراجع', 'Undo'))}
        {button(<Redo2 size={16} />, () => travel('redo'), false, !history.current.future.length, t('إعادة', 'Redo'))}
      </div>
      <div className="wb-tool-group">
        {button(t('حفظ صورة', 'Save image'), exportImage)}
        {button(t('حفظ PDF', 'Save PDF'), exportPdf)}
      </div>
    </div>
  );

  if (!validContent) return <p className="pen-canvas p-4 text-red-600">{t('ملف .pen تالف، ولن يُعدَّل.', 'This .pen file is damaged and was left untouched.')}</p>;
  const done = groups.filter(group => results[group.key]?.kind === 'equation');
  const resultPanel = (done.length > 0 || error || busy) && (
    <div className="wb-results">
      {busy && <span className="text-xs">{t('جارٍ التعرف على المعادلات...', 'Recognizing handwriting...')}</span>}
      {error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
      {done.map(group => {
        const result = results[group.key];
        return <div key={group.key} className="wb-result-row">
          <textarea rows={result.ms.split('\n').length} dir="ltr" aria-label="MS" className="flex-1 min-w-0 border border-slate-300 rounded px-2 py-1 font-mono text-sm bg-white" value={result.ms}
            onChange={e => setResults(all => ({ ...all, [group.key]: { ...result, ms: e.target.value, review: false } }))} />
          <span className={`text-xs ${result.kind === 'note' ? 'text-sky-700' : result.review ? 'text-amber-700' : 'text-green-700'}`}>{result.kind === 'note' ? t('ملاحظة', 'Note') : result.review ? t('راجع', 'Review') : t('معادلة', 'Equation')}</span>
          {button(t('إدراج', 'Insert'), () => insert(asLine(result)))}
        </div>;
      })}
      {done.length > 1 && button(t('إدراج الكل', 'Insert all'), () => insert(done.map(group => asLine(results[group.key])).join('\n')))}
    </div>
  );

  return (
    <div className={`pen-canvas wb-shell wb-toolbar-layout-${position}`} dir={lang === 'ar' ? 'rtl' : 'ltr'} style={{ direction: 'ltr' }} tabIndex={-1}
      onKeyDown={e => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); travel(e.shiftKey ? 'redo' : 'undo'); } }}>
      <button type="button" className="wb-menu-button" aria-expanded={menuOpen} aria-label={t('القائمة', 'Menu')} title={t('القائمة', 'Menu')} onClick={() => setMenuOpen(o => !o)}>{menuOpen ? '✕' : '☰'}</button>
      {(position === 'top' || position === 'left') && toolbar}
      <div className="wb-main">
        <div ref={scroller} className="wb-canvas-scroll">
          <canvas ref={canvas} className="wb-drawing-canvas" style={{ width: logicalWidth * zoom, height: logicalHeight * zoom, touchAction: 'none' }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        </div>
        {resultPanel}
      </div>
      {(position === 'bottom' || position === 'right') && toolbar}
    </div>
  );
}
