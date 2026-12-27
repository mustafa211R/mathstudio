import type { Box } from './ocrClient';

export type Line = Box & { red: boolean };
interface Comp extends Box { px: number[] }

/**
 * Handwritten page layout: keeps dark or saturated ink (pale ruled lines drop out), erases large hollow
 * frames, then joins connected components into lines. `src` is replaced by a clean black-on-white copy.
 */
export function segment(src: HTMLCanvasElement): Line[] {
  const W = src.width, H = src.height, g = src.getContext('2d')!, img = g.getImageData(0, 0, W, H), d = img.data;
  const ink = new Uint8Array(W * H), red = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = d[i * 4], gr = d[i * 4 + 1], b = d[i * 4 + 2], lum = 0.299 * r + 0.587 * gr + 0.114 * b;
    ink[i] = lum < 160 || (Math.max(r, gr, b) - Math.min(r, gr, b) > 70 && lum < 215) ? 1 : 0;
    red[i] = ink[i] && r > gr + 50 && r > b + 40 ? 1 : 0;
  }
  const seen = new Uint8Array(W * H), comps: Comp[] = [];
  for (let start = 0; start < W * H; start++) {
    if (!ink[start] || seen[start]) continue;
    const px = [start]; seen[start] = 1;
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let n = 0; n < px.length; n++) {
      const x = px[n] % W, y = (px[n] / W) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * W + nx;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H && ink[j] && !seen[j]) { seen[j] = 1; px.push(j); }
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const frame = (w > W * 0.45 && h > H * 0.06) || h > H * 0.3;
    if (px.length >= 12 && !(frame && px.length < w * h * 0.2)) comps.push({ x: x0, y: y0, w, h, px });
  }
  if (!comps.length) return [];
  const heights = comps.map(c => c.h).filter(h => h > 8).sort((a, b) => a - b);
  const m = heights[heights.length >> 1] ?? 20;

  // Join neighbours: generous sideways, tight vertically so that close rows stay apart.
  const parent = comps.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < comps.length; i++) for (let j = i + 1; j < comps.length; j++) {
    const a = comps[i], b = comps[j];
    const gapX = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
    const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    const bar = [a, b].some(c => c.w > m && c.h < m * 0.35); // fraction bar, minus, root overline
    const sameRow = overlapY > Math.min(a.h, b.h) * 0.45 && gapX < m * 2.2;
    const stacked = gapX < 0 && -overlapY < m * (bar ? 0.45 : 0.08);
    const script = gapX < m * 0.35 && -overlapY < m * 0.12;
    if ((sameRow || stacked || script) && Math.max(a.h, b.h) < m * 5) parent[root(i)] = root(j);
  }
  const groups = new Map<number, Comp[]>();
  comps.forEach((c, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), c]));

  // A small group sitting just above a line is its raised exponent, not a line of its own.
  const bounds = (list: Comp[]) => ({ x0: Math.min(...list.map(c => c.x)), x1: Math.max(...list.map(c => c.x + c.w)), y0: Math.min(...list.map(c => c.y)), y1: Math.max(...list.map(c => c.y + c.h)) });
  for (const [key, list] of [...groups]) {
    const a = bounds(list);
    if (a.y1 - a.y0 > m * 1.5 || a.x1 - a.x0 > m * 5) continue;
    for (const [other, target] of groups) {
      const b = bounds(target);
      if (other === key || b.x1 - b.x0 < (a.x1 - a.x0) * 1.5) continue;
      if (a.x0 >= b.x0 - m && a.x1 <= b.x1 + m * 1.5 && (a.y0 + a.y1) / 2 < (b.y0 + b.y1) / 2 && b.y0 - a.y1 < m * 0.5) {
        target.push(...list); groups.delete(key); break;
      }
    }
  }

  d.fill(255);
  for (const c of comps) for (const i of c.px) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 0;
  g.putImageData(img, 0, 0);

  return [...groups.values()].map(list => {
    const x = Math.min(...list.map(c => c.x)), y = Math.min(...list.map(c => c.y));
    const w = Math.max(...list.map(c => c.x + c.w)) - x, h = Math.max(...list.map(c => c.y + c.h)) - y;
    let total = 0, reds = 0;
    for (const c of list) for (const i of c.px) { total++; reds += red[i]; }
    return { x, y, w, h, red: reds > total * 0.6 };
  }).filter(l => l.w > m * 0.8 && l.h > m * 0.4)
    .sort((a, b) => (Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < m ? a.x - b.x : a.y - b.y));
}
