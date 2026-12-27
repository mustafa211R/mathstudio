/** Tables from project files, web files and worksheet values; CSV text out. */
import type { DataTable, TopicContext } from './report';
import { unquote, type Args } from './args';

export function parseDelimited(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const first = source.split(/\r?\n/, 1)[0] ?? '';
  const sep = first.includes('\t') ? '\t' : !first.includes(',') && first.includes(';') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"') { if (source[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw new Error('The CSV file has an unclosed quote.');
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

const cellValue = (v: unknown): string | number => {
  if (typeof v === 'number') return v;
  const text = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : text;
};
const plain = (v: unknown): unknown => (v && typeof (v as { toArray?: unknown }).toArray === 'function' ? (v as { toArray: () => unknown }).toArray() : v);

export function valueToTable(input: unknown, title = 'data'): DataTable {
  const value = plain(input);
  const make = (columns: string[], rows: unknown[][]): DataTable => ({ titleEn: title, titleAr: title, columns, rows: rows.map((r) => columns.map((_, i) => cellValue(r[i]))) });
  if (Array.isArray(value)) {
    const items = value.map(plain);
    if (!items.length) throw new Error('The list is empty.');
    if (items.every(Array.isArray)) {
      const rows = items as unknown[][];
      const header = rows.length > 1 && rows[0].every((c) => typeof c === 'string' && !Number.isFinite(Number(c)));
      const width = Math.max(...rows.map((r) => r.length));
      return make(header ? (rows[0] as string[]) : Array.from({ length: width }, (_, i) => `c${i + 1}`), header ? rows.slice(1) : rows);
    }
    if (items.every((r) => r && typeof r === 'object')) {
      const columns = [...new Set(items.flatMap((r) => Object.keys(r as object)))];
      return make(columns, items.map((r) => columns.map((c) => (r as Record<string, unknown>)[c])));
    }
    return make(['index', 'value'], items.map((v, i) => [i, v]));
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.columns) && Array.isArray(record.rows)) return make(record.columns.map(String), record.rows as unknown[][]);
    const entries = Object.entries(record).map(([k, v]) => [k, plain(v)] as const);
    if (entries.length && entries.every(([, v]) => Array.isArray(v))) {
      const length = Math.max(...entries.map(([, v]) => (v as unknown[]).length));
      return make(entries.map(([k]) => k), Array.from({ length }, (_, i) => entries.map(([, v]) => (v as unknown[])[i])));
    }
    return make(['key', 'value'], entries.map(([k, v]) => [k, v]));
  }
  throw new Error('csv() needs a list, a matrix, a dictionary, a report, or file= / fileURL=.');
}

export function textToTable(text: string, source: string): DataTable {
  const trimmed = text.trim();
  if (/\.json($|\?)/i.test(source) || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let json: unknown;
    try { json = JSON.parse(trimmed); } catch { throw new Error(`"${source}" is not valid JSON.`); }
    return valueToTable(json, source);
  }
  const rows = parseDelimited(text);
  if (!rows.length) throw new Error(`"${source}" is empty.`);
  const header = rows[0].some((c) => c.trim() !== '' && !Number.isFinite(Number(c)));
  const columns = header ? rows[0].map((c) => c.trim()) : rows[0].map((_, i) => `c${i + 1}`);
  return { titleEn: source, titleAr: source, columns, rows: (header ? rows.slice(1) : rows).map((r) => columns.map((_, i) => cellValue(r[i] ?? ''))) };
}

/** file="path" or fileURL="url", if present. */
export function externalTable(args: Args, ctx: TopicContext): DataTable | null {
  const file = args.get('file'), url = args.get('fileURL');
  if (file && url) throw new Error('Use either file= or fileURL=, not both.');
  const resolve = (raw: string) => unquote(typeof ctx.scope[raw] === 'string' ? String(ctx.scope[raw]) : raw);
  if (file) { const path = resolve(file); return textToTable(ctx.readFile(path), path); }
  if (url) { const link = resolve(url); return textToTable(ctx.readURL(link), link); }
  return null;
}

export function toCsv(table: DataTable): string {
  const q = (v: string | number) => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [table.columns, ...table.rows].map((r) => r.map(q).join(',')).join('\n') + '\n';
}

export const FILE_URL_PATTERN = /\bfileURL\s*=\s*(["'])(https?:\/\/[^"'\s]+)\1/g;
