export type Pen = 'math' | 'note';
export type BrushType = 'pen' | 'brush' | 'pencil' | 'marker' | 'highlighter' | 'calligraphy1' | 'calligraphy2' | 'airbrush' | 'oil' | 'crayon' | 'natural-pencil' | 'watercolor';
export type WhiteboardLayout = 'blank' | 'ruled' | 'grid' | 'dots';
export type WhiteboardMode = 'board' | 'notebook';
export type ToolbarPosition = 'top' | 'bottom' | 'left' | 'right';
export type ShapeKind = 'line' | 'arrow' | 'rectangle' | 'ellipse' | 'triangle';

export interface Stroke {
  id: string;
  pen: Pen;
  color: string;
  width: number;
  points: number[][]; // [x,y,pressure]
  brush?: BrushType;
}

export interface WhiteboardShape {
  id: string;
  kind: ShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
}

export interface WhiteboardNote {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface PenOptions {
  color: string;
  width: number;
  brush: BrushType;
}

export interface PenDoc {
  pen: 1;
  strokes: Stroke[];
  shapes?: WhiteboardShape[];
  notes?: WhiteboardNote[];
  background?: string;
  layout?: WhiteboardLayout;
  mode?: WhiteboardMode;
  toolbarPosition?: ToolbarPosition;
  pageCount?: number;
  pens?: { math: PenOptions; note: PenOptions };
  autoRecognize?: boolean;
  zoom?: number;
}

export interface History { past: Stroke[][]; future: Stroke[][] }

export const uid = () => Math.random().toString(36).slice(2, 10);

const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);
const isOneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T =>
  typeof v === 'string' && values.includes(v as T) ? v as T : fallback;

export function parsePen(text: string): PenDoc | null {
  if (!text.trim()) return {
    pen: 1,
    strokes: [],
    shapes: [],
    notes: [],
    background: '#ffffff',
    layout: 'blank',
    mode: 'board',
    toolbarPosition: 'top',
    pageCount: 1,
    pens: {
      math: { color: '#2563eb', width: 3, brush: 'pen' },
      note: { color: '#dc2626', width: 3, brush: 'pen' },
    },
    autoRecognize: false,
    zoom: 1,
  };
  try {
    const raw = JSON.parse(text);
    if (raw?.pen !== 1 || !Array.isArray(raw.strokes)) return null;
    const strokes: Stroke[] = raw.strokes.filter((s: any) =>
      s && typeof s.id === 'string' && (s.pen === 'math' || s.pen === 'note') &&
      isColor(s.color) && Number.isFinite(s.width) && Array.isArray(s.points) &&
      s.points.every((p: any) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    ).map((s: any) => ({
      id: s.id,
      pen: s.pen,
      color: s.color,
      width: Math.max(0.5, Math.min(40, Number(s.width))),
      brush: isOneOf(s.brush, ['pen', 'brush', 'pencil', 'marker', 'highlighter', 'calligraphy1', 'calligraphy2', 'airbrush', 'oil', 'crayon', 'natural-pencil', 'watercolor'] as const, 'pen'),
      points: s.points.map((p: number[]) => [p[0], p[1], Number.isFinite(p[2]) ? p[2] : 0.5]),
    }));
    const shapes: WhiteboardShape[] = Array.isArray(raw.shapes) ? raw.shapes.filter((s: any) =>
      s && typeof s.id === 'string' && ['line', 'arrow', 'rectangle', 'ellipse', 'triangle'].includes(s.kind) &&
      [s.x1, s.y1, s.x2, s.y2, s.width].every(Number.isFinite) && isColor(s.color)
    ) : [];
    const notes: WhiteboardNote[] = Array.isArray(raw.notes) ? raw.notes.filter((n: any) =>
      n && typeof n.id === 'string' && Number.isFinite(n.x) && Number.isFinite(n.y) &&
      typeof n.text === 'string' && isColor(n.color)
    ) : [];
    const math = raw.pens?.math ?? {};
    const note = raw.pens?.note ?? {};
    return {
      pen: 1,
      strokes,
      shapes,
      notes,
      background: isColor(raw.background) ? raw.background : '#ffffff',
      layout: isOneOf(raw.layout, ['blank', 'ruled', 'grid', 'dots'] as const, 'blank'),
      mode: isOneOf(raw.mode, ['board', 'notebook'] as const, 'board'),
      toolbarPosition: isOneOf(raw.toolbarPosition, ['top', 'bottom', 'left', 'right'] as const, 'top'),
      pageCount: Number.isInteger(raw.pageCount) ? Math.max(1, Math.min(100, raw.pageCount)) : 1,
      pens: {
        math: {
          color: isColor(math.color) ? math.color : '#2563eb',
          width: Number.isFinite(math.width) ? Math.max(0.5, Math.min(40, math.width)) : 3,
          brush: isOneOf(math.brush, ['pen', 'brush', 'pencil', 'marker', 'highlighter', 'calligraphy1', 'calligraphy2', 'airbrush', 'oil', 'crayon', 'natural-pencil', 'watercolor'] as const, 'pen'),
        },
        note: {
          color: isColor(note.color) ? note.color : '#dc2626',
          width: Number.isFinite(note.width) ? Math.max(0.5, Math.min(40, note.width)) : 3,
          brush: isOneOf(note.brush, ['pen', 'brush', 'pencil', 'marker', 'highlighter', 'calligraphy1', 'calligraphy2', 'airbrush', 'oil', 'crayon', 'natural-pencil', 'watercolor'] as const, 'pen'),
        },
      },
      autoRecognize: raw.autoRecognize === true,
      zoom: Number.isFinite(raw.zoom) ? Math.max(0.35, Math.min(2.5, raw.zoom)) : 1,
    };
  } catch {
    return null;
  }
}

export const mathStrokes = (strokes: Stroke[]) => strokes.filter(s => s.pen === 'math');

/** Split math ink into one group per written row; fractions stay together. */
export function lines(strokes: Stroke[]): Stroke[][] {
  const box = (list: Stroke[]) => list.flatMap(s => s.points).reduce((b, p) => ({ x0: Math.min(b.x0, p[0]), x1: Math.max(b.x1, p[0]), y0: Math.min(b.y0, p[1]), y1: Math.max(b.y1, p[1]) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
  const ink = mathStrokes(strokes).filter(s => s.points.length).map(s => ({ s, b: box([s]) })).sort((a, b) => a.b.y0 - b.b.y0);
  const tall = ink.map(i => i.b.y1 - i.b.y0).filter(h => h > 12).sort((a, b) => a - b);
  const gap = Math.max(12, Math.min(24, (tall[tall.length >> 1] ?? 40) * 0.25));
  const rows: { list: Stroke[]; bottom: number }[] = [];
  for (const { s, b } of ink) {
    const row = rows[rows.length - 1];
    if (!row || b.y0 > row.bottom + gap) rows.push({ list: [s], bottom: b.y1 });
    else { row.list.push(s); row.bottom = Math.max(row.bottom, b.y1); }
  }
  // A flat bar with writing close above and below is a fraction: join those rows.
  const groups = rows.map(r => r.list);
  const near = (a: Stroke[], bar: ReturnType<typeof box>) => { const b = box(a); return b.x1 >= bar.x0 && b.x0 <= bar.x1 && Math.max(b.y0 - bar.y1, bar.y0 - b.y1) < 45; };
  for (const { s, b } of ink) {
    if (b.y1 - b.y0 > 10 || b.x1 - b.x0 < 45) continue;
    const i = groups.findIndex(g => g.includes(s));
    if (i > 0 && near(groups[i - 1], b) && i + 1 < groups.length && near(groups[i + 1], b)) groups.splice(i - 1, 3, [...groups[i - 1], ...groups[i], ...groups[i + 1]]);
  }
  // Separate expressions written far apart on the same row.
  return groups.flatMap(group => {
    const parts: Stroke[][] = []; let right = -Infinity;
    for (const item of group.map(s => ({ s, b: box([s]) })).sort((a, b) => a.b.x0 - b.b.x0)) {
      if (item.b.x0 > right + 140) parts.push([]);
      parts[parts.length - 1].push(item.s); right = Math.max(right, item.b.x1);
    }
    return parts;
  });
}

export const commit = (h: History, before: Stroke[]): History => ({ past: [...h.past.slice(-99), before], future: [] });
export function step(h: History, now: Stroke[], dir: 'undo' | 'redo'): [History, Stroke[]] {
  const from = dir === 'undo' ? h.past : h.future;
  if (!from.length) return [h, now];
  const next = from[from.length - 1], rest = from.slice(0, -1);
  return [dir === 'undo' ? { past: rest, future: [...h.future, now] } : { past: [...h.past, now], future: rest }, next];
}

/** Stroke eraser: true if (x,y) is within r of any segment. */
export function hits(s: Stroke, x: number, y: number, r: number): boolean {
  return s.points.some(([ax, ay], i) => {
    const [bx, by] = s.points[i + 1] ?? [ax, ay];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= r + s.width / 2;
  });
}

/** Beautify: straighten near-straight strokes, otherwise remove jitter and round curves. Ends are kept. */
export function enhanceStroke(stroke: Stroke): Stroke {
  const p = stroke.points.map(q => [q[0], q[1], 0.5]);
  if (p.length < 3) return stroke;
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const simplify = (list: number[][], eps: number): number[][] => {
    const a = list[0], b = list[list.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let far = 0, at = 0;
    for (let i = 1; i < list.length - 1; i++) {
      const d = len ? Math.abs((b[0] - a[0]) * (a[1] - list[i][1]) - (a[0] - list[i][0]) * (b[1] - a[1])) / len : Math.hypot(list[i][0] - a[0], list[i][1] - a[1]);
      if (d > far) { far = d; at = i; }
    }
    return far <= eps ? [a, b] : [...simplify(list.slice(0, at + 1), eps).slice(0, -1), ...simplify(list.slice(at), eps)];
  };
  // Resample evenly, then average neighbours to cancel hand tremor before simplifying.
  let soft: number[][] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const u = p[i - 1], v = p[i], n = Math.max(1, Math.ceil(Math.hypot(v[0] - u[0], v[1] - u[1]) / 3));
    for (let k = 1; k <= n; k++) soft.push([u[0] + (v[0] - u[0]) * k / n, u[1] + (v[1] - u[1]) * k / n, 0.5]);
  }
  for (let pass = 0; pass < 4; pass++) soft = soft.map((c, i) => (i && i < soft.length - 1 ? [(soft[i - 1][0] + 2 * c[0] + soft[i + 1][0]) / 4, (soft[i - 1][1] + 2 * c[1] + soft[i + 1][1]) / 4, 0.5] : c));
  let out = simplify(soft, Math.max(2.5, size * 0.04));
  for (let pass = 0; pass < 2 && out.length > 2; pass++) {
    const next = [out[0]];
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1], c = out[i], b = out[i + 1];
      const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(c[1] - a[1], c[0] - a[0])), Math.cos(Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(c[1] - a[1], c[0] - a[0]))));
      if (turn > 1.1) next.push(c); // keep real corners
      else next.push([c[0] * 0.75 + a[0] * 0.25, c[1] * 0.75 + a[1] * 0.25, 0.5], [c[0] * 0.75 + b[0] * 0.25, c[1] * 0.75 + b[1] * 0.25, 0.5]);
    }
    next.push(out[out.length - 1]); out = next;
  }
  const dense = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let k = 1; k <= n; k++) dense.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, 0.5]);
  }
  return { ...stroke, points: dense };
}

/** True for a small group that is much more likely to be a drawn primitive than handwriting. */
export function isLikelyGeometricInk(strokes: Stroke[]): boolean {
  if (!strokes.length || strokes.length > 4) return false;
  const all = strokes.flatMap(s => s.points);
  if (all.length < 3) return false;
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (Math.max(w, h) < 16) return false;
  const linearity = (s: Stroke) => {
    const p = s.points;
    if (p.length < 2) return 0;
    let length = 0;
    for (let i = 1; i < p.length; i++) length += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    const direct = Math.hypot(p[p.length - 1][0] - p[0][0], p[p.length - 1][1] - p[0][1]);
    return length > 0 ? direct / length : 0;
  };
  const straight = strokes.filter(s => linearity(s) > 0.94).length;
  const closed = strokes.some(s => {
    const p = s.points;
    if (p.length < 8) return false;
    const direct = Math.hypot(p[p.length - 1][0] - p[0][0], p[p.length - 1][1] - p[0][1]);
    const perimeter = p.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
    return perimeter > 24 && direct / perimeter < 0.12 && w > 12 && h > 12;
  });
  if (closed) return true;
  if (strokes.length === 1) return straight === 1;
  return straight === strokes.length && strokes.length >= 2 && Math.max(w, h) > 28;
}

/** A bracketed grid: two tall brackets around cells. The model misreads whole handwritten matrices, so cells are read one by one. */
export function matrixCells(ink: Stroke[]): Stroke[][][] | null {
  const items = ink.map(s => {
    const xs = s.points.map(p => p[0]), ys = s.points.map(p => p[1]);
    return { s, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }).sort((a, b) => a.x0 - b.x0);
  if (items.length < 4) return null;
  const left = items[0], right = items.reduce((a, b) => (b.x1 > a.x1 ? b : a));
  const inner = items.filter(i => i !== left && i !== right);
  const heights = inner.map(i => i.y1 - i.y0).filter(h => h > 12).sort((a, b) => a - b);
  const h = heights[heights.length >> 1];
  const bracket = (b: typeof left) => b.y1 - b.y0 > h * 1.3 && b.x1 - b.x0 < (b.y1 - b.y0) * 0.3;
  if (!h || !bracket(left) || !bracket(right)) return null;
  const cluster = (list: typeof inner, lo: 'x0' | 'y0', hi: 'x1' | 'y1', gap: number) => {
    const out: (typeof inner)[] = []; let end = -Infinity;
    for (const item of [...list].sort((a, b) => a[lo] - b[lo])) {
      if (item[lo] > end + gap) out.push([]);
      out[out.length - 1].push(item); end = Math.max(end, item[hi]);
    }
    return out;
  };
  const rows = cluster(inner, 'y0', 'y1', Math.max(10, h * 0.2)).map(row => cluster(row, 'x0', 'x1', Math.max(24, h * 0.45)).map(cell => cell.map(i => i.s)));
  const cols = rows[0]?.length ?? 0;
  return cols && rows.length * cols > 1 && rows.every(r => r.length === cols) ? rows : null;
}
