/** Tables and graphs shown inside the editor, under the line that produced them. */
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import type { EvalLineResult } from '../types/ide';
import type { ChartSpec, DataTable } from '../engine/topics/report';
import { compileComplex } from '../engine/topics/complexAnalysis';
import { toCsv } from '../engine/topics/table';

export const setReportBlocksEffect = StateEffect.define<{ results: EvalLineResult[]; enabled: boolean; arabic: boolean }>();

const COLORS = ['#3b9eff', '#f59e0b', '#10b981', '#ef4444'];
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};

function tableElement(table: DataTable, arabic: boolean, maxRows: number): HTMLElement {
  const box = make('figure', 'ms-block-table');
  const head = make('figcaption', 'ms-block-title');
  head.append(make('span', undefined, `${arabic ? table.titleAr : table.titleEn} (${table.rows.length})`));
  const copy = make('button', 'ms-block-button', arabic ? 'نسخ CSV' : 'Copy CSV');
  copy.type = 'button';
  copy.onclick = () => { void navigator.clipboard?.writeText(toCsv(table)); };
  head.append(copy);
  const scroll = make('div', 'ms-block-scroll');
  const el = make('table');
  const header = el.createTHead().insertRow();
  table.columns.forEach((c) => header.append(make('th', undefined, c)));
  const body = el.createTBody();
  table.rows.slice(0, maxRows).forEach((row) => { const tr = body.insertRow(); row.forEach((v) => { tr.insertCell().textContent = String(v); }); });
  scroll.append(el);
  box.append(head, scroll);
  if (table.rows.length > maxRows) box.append(make('div', 'ms-block-note', arabic ? `يُعرض أول ${maxRows} صف من ${table.rows.length}` : `Showing the first ${maxRows} of ${table.rows.length} rows`));
  if (!table.rows.length) box.append(make('div', 'ms-block-note', arabic ? 'لا توجد صفوف' : 'No rows'));
  return box;
}

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag: string, attrs: Record<string, string | number>, text?: string) => {
  const e = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, String(v)));
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Range that ignores a few extreme values, so one pole does not flatten the whole graph. */
function range(values: number[]): [number, number] {
  if (!values.length) return [-1, 1];
  const sorted = [...values].sort((a, b) => a - b);
  let lo = sorted[0], hi = sorted[sorted.length - 1];
  const p = (q: number) => sorted[Math.floor(q * (sorted.length - 1))];
  const core = p(0.97) - p(0.03);
  if (core > 0 && hi - lo > 8 * core) { lo = p(0.03) - core; hi = p(0.97) + core; }
  if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.05;
  return [lo - pad, hi + pad];
}

function xyElement(chart: Extract<ChartSpec, { kind: 'xy' }>): Element {
  const W = 460, H = chart.equal ? 340 : 260, m = { l: 56, r: 12, t: 10, b: 36 };
  const pts = chart.series.flatMap((s) => s.points).filter((p): p is [number, number] => p !== null);
  let [x0, x1] = range(pts.map((p) => p[0]));
  let [y0, y1] = range(pts.map((p) => p[1]));
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  if (chart.equal) {
    const unit = Math.max((x1 - x0) / pw, (y1 - y0) / ph);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    [x0, x1, y0, y1] = [cx - (unit * pw) / 2, cx + (unit * pw) / 2, cy - (unit * ph) / 2, cy + (unit * ph) / 2];
  }
  const sx = (v: number) => m.l + ((v - x0) / (x1 - x0)) * pw;
  const sy = (v: number) => m.t + ph - ((v - y0) / (y1 - y0)) * ph;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ms-block-svg', role: 'img', 'aria-label': chart.titleEn });
  const clip = `ms-clip-${Math.random().toString(36).slice(2)}`;
  const cp = svg('clipPath', { id: clip });
  cp.append(svg('rect', { x: m.l, y: m.t, width: pw, height: ph }));
  root.append(cp);
  const label = (v: number) => (Math.abs(v) < 1e-12 ? '0' : String(Number(v.toPrecision(3))));
  for (let i = 0; i <= 4; i++) {
    const x = x0 + ((x1 - x0) * i) / 4, y = y0 + ((y1 - y0) * i) / 4;
    root.append(svg('path', { d: `M${sx(x)} ${m.t}V${m.t + ph}M${m.l} ${sy(y)}H${m.l + pw}`, class: 'ms-block-grid' }),
      svg('text', { x: sx(x), y: H - 20, 'text-anchor': 'middle' }, label(x)), svg('text', { x: m.l - 6, y: sy(y) + 3, 'text-anchor': 'end' }, label(y)));
  }
  root.append(svg('text', { x: m.l + pw / 2, y: H - 5, 'text-anchor': 'middle' }, chart.xLabel), svg('text', { x: 10, y: m.t + ph / 2, 'text-anchor': 'middle', transform: `rotate(-90 10 ${m.t + ph / 2})` }, chart.yLabel));
  const plot = svg('g', { 'clip-path': `url(#${clip})` });
  chart.series.forEach((s, n) => {
    if (s.mode === 'points') s.points.forEach((p) => { if (p) plot.append(svg('circle', { cx: sx(p[0]), cy: sy(p[1]), r: 2.6, fill: COLORS[n % 4] })); });
    else {
      let d = '', pen = 'M';
      for (const p of s.points) { if (!p) { pen = 'M'; continue; } d += `${pen}${sx(p[0]).toFixed(2)} ${sy(p[1]).toFixed(2)}`; pen = 'L'; }
      plot.append(svg('path', { d, fill: 'none', stroke: COLORS[n % 4], 'stroke-width': 1.6 }));
    }
  });
  root.append(plot);
  return root;
}

function hsl(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h * 12) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [f(0), f(8), f(4)];
}

function domainElement(chart: Extract<ChartSpec, { kind: 'domain' }>): HTMLElement {
  const [x0, x1, y0, y1] = chart.region;
  const W = 300, H = Math.max(120, Math.min(420, Math.round((W * (y1 - y0)) / (x1 - x0))));
  const canvas = make('canvas', 'ms-block-canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const f = compileComplex(chart.expression, chart.variable);
  const image = g.createImageData(W, H);
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const v = f({ re: x0 + ((x1 - x0) * (px + 0.5)) / W, im: y1 - ((y1 - y0) * (py + 0.5)) / H });
    const k = (py * W + px) * 4;
    const mod = Math.hypot(v.re, v.im);
    const [r, gg, b] = Number.isFinite(mod)
      ? hsl((Math.atan2(v.im, v.re) / (2 * Math.PI) + 1) % 1, 0.75, mod === 0 ? 0 : 0.4 + 0.22 * (((Math.log2(mod) % 1) + 1) % 1))
      : [255, 255, 255];
    image.data[k] = r; image.data[k + 1] = gg; image.data[k + 2] = b; image.data[k + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  const sx = (x: number) => ((x - x0) / (x1 - x0)) * W, sy = (y: number) => ((y1 - y) / (y1 - y0)) * H;
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(sx(0), 0); g.lineTo(sx(0), H); g.moveTo(0, sy(0)); g.lineTo(W, sy(0)); g.stroke();
  if (chart.circle) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.ellipse(sx(chart.circle.x), sy(chart.circle.y), (chart.circle.r / (x1 - x0)) * W, (chart.circle.r / (y1 - y0)) * H, 0, 0, 2 * Math.PI); g.stroke(); }
  for (const p of chart.markers) {
    const x = sx(p.x), y = sy(p.y);
    g.lineWidth = 2.5; g.strokeStyle = '#000'; g.fillStyle = '#fff'; g.beginPath();
    if (p.type === 'zero') { g.arc(x, y, 4.5, 0, 2 * Math.PI); g.fill(); g.stroke(); }
    else if (p.type === 'pole') { g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); }
    else { g.rect(x - 4.5, y - 4.5, 9, 9); g.fill(); g.stroke(); }
  }
  g.fillStyle = '#000'; g.font = '11px sans-serif';
  g.fillText(`${Number(x0.toFixed(2))}`, 3, sy(0) - 4); g.textAlign = 'right'; g.fillText(`${Number(x1.toFixed(2))}`, W - 3, sy(0) - 4);
  g.textAlign = 'left'; g.fillText(`${Number(y1.toFixed(2))}i`, sx(0) + 4, 12); g.fillText(`${Number(y0.toFixed(2))}i`, sx(0) + 4, H - 4);
  return canvas;
}

/** Matrix as coloured cells: blue positive, red negative. */
function heatmapElement(chart: Extract<ChartSpec, { kind: 'heatmap' }>): Element {
  const rows = chart.values.length, cols = chart.values[0]?.length ?? 1;
  const cell = Math.max(5, Math.min(52, Math.floor(300 / Math.max(rows, cols))));
  const root = svg('svg', { viewBox: `0 0 ${cols * cell} ${rows * cell}`, class: 'ms-block-svg ms-block-heatmap', role: 'img', 'aria-label': chart.titleEn });
  const top = Math.max(1e-300, ...chart.values.flat().map(Math.abs));
  chart.values.forEach((r, i) => r.forEach((v, j) => {
    const rect = svg('rect', { x: j * cell, y: i * cell, width: cell - 1, height: cell - 1, fill: `rgba(${v >= 0 ? '59,158,255' : '239,68,68'},${(0.08 + 0.82 * Math.abs(v) / top).toFixed(3)})` });
    rect.append(svg('title', {}, `[${i + 1}, ${j + 1}] = ${v}`));
    root.append(rect);
    if (cell >= 34) root.append(svg('text', { x: j * cell + cell / 2, y: i * cell + cell / 2 + 4, 'text-anchor': 'middle' }, String(Number(v.toPrecision(3)))));
  }));
  return root;
}

export function reportBlockElement(tables: DataTable[], charts: ChartSpec[], arabic: boolean, maxRows = 100): HTMLElement {
  const box = make('div', 'ms-block');
  box.dir = 'ltr';
  if (charts.length) {
    const row = make('div', 'ms-block-charts');
    charts.forEach((chart) => {
      const figure = make('figure', 'ms-block-chart');
      figure.append(make('figcaption', 'ms-block-title', arabic ? chart.titleAr : chart.titleEn));
      try {
        figure.append(chart.kind === 'xy' ? xyElement(chart) : chart.kind === 'heatmap' ? heatmapElement(chart) : domainElement(chart));
        if (chart.kind === 'xy' && chart.series.length > 1) {
          const legend = make('div', 'ms-block-legend');
          chart.series.forEach((s, i) => { const item = make('span', undefined, s.name); item.style.setProperty('--c', COLORS[i % 4]); legend.append(item); });
          figure.append(legend);
        }
        if (chart.kind === 'domain') figure.append(make('div', 'ms-block-note', '○ zero   × pole   □ other singularity   — contour'));
      } catch { figure.append(make('div', 'ms-block-note', 'This graph could not be drawn.')); }
      row.append(figure);
    });
    box.append(row);
  }
  tables.forEach((t) => box.append(tableElement(t, arabic, maxRows)));
  return box;
}

class ReportBlockWidget extends WidgetType {
  constructor(readonly key: string, readonly tables: DataTable[], readonly charts: ChartSpec[], readonly arabic: boolean) { super(); }
  eq(other: ReportBlockWidget) { return other.key === this.key; }
  // With word wrap off the text column is as wide as the longest line. Keep graphs and tables as wide as
  // what is actually visible (important on phones), and keep them in view while the code scrolls sideways.
  toDOM(view: EditorView) {
    const box = reportBlockElement(this.tables, this.charts, this.arabic);
    const fit = () => {
      const gutter = view.dom.querySelector<HTMLElement>('.cm-gutters')?.offsetWidth ?? 0;
      box.style.width = `${Math.max(160, view.scrollDOM.clientWidth - gutter - 24)}px`;
      box.style.left = `${gutter + 4}px`;
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(view.scrollDOM);
    this.watchers.set(box, watcher);
    return box;
  }
  destroy(dom: HTMLElement) { this.watchers.get(dom)?.disconnect(); }
  private watchers = new WeakMap<HTMLElement, ResizeObserver>();
  get estimatedHeight() { return (this.charts.length ? 320 : 0) + this.tables.length * 160; }
  ignoreEvent() { return true; }
}

export const reportBlocksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    for (const effect of tr.effects) {
      if (!effect.is(setReportBlocksEffect)) continue;
      const { results, enabled, arabic } = effect.value;
      if (!enabled) return Decoration.none;
      const ranges = results
        .filter((r) => r.status === 'ok' && (r.tables?.length || r.charts?.length) && r.line >= 1 && r.line <= tr.state.doc.lines)
        .sort((a, b) => a.line - b.line)
        .map((r) => {
          const tables = r.tables ?? [], charts = r.charts ?? [];
          return Decoration.widget({ widget: new ReportBlockWidget(JSON.stringify([tables, charts, arabic]), tables, charts, arabic), block: true, side: 10 })
            .range(tr.state.doc.line(r.line).to);
        });
      return Decoration.set(ranges, true);
    }
    return decorations.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});
