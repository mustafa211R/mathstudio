/** Positional and named arguments for topic functions. */
export interface Args { get(name: string): string | undefined; names: string[] }

export function splitTop(text: string): string[] {
  const out: string[] = [];
  let depth = 0, start = 0, quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === quote && text[i - 1] !== '\\') quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) { out.push(text.slice(start, i)); start = i + 1; }
  }
  out.push(text.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

export function readArgs(fn: string, raw: string[], order: string[], named: string[]): Args {
  const values = new Map<string, string>();
  let position = 0;
  for (const part of raw) {
    const m = part.match(/^([A-Za-z_]\w*)\s*=(?!=)\s*([\s\S]*)$/);
    if (m) {
      const key = m[1];
      if (!order.includes(key) && !named.includes(key)) throw new Error(`${fn}() has no parameter "${key}". Parameters: ${[...order, ...named].join(', ')}.`);
      if (values.has(key)) throw new Error(`${fn}(): "${key}" was given twice.`);
      values.set(key, m[2].trim());
    } else {
      while (position < order.length && values.has(order[position])) position++;
      if (position >= order.length) throw new Error(`${fn}() received too many positional arguments.`);
      values.set(order[position++], part);
    }
  }
  return { get: (name) => values.get(name), names: [...values.keys()] };
}

export const unquote = (s: string) => s.trim().replace(/^(["'])([\s\S]*)\1$/, '$2');
export const asBool = (v: string | undefined, name: string): boolean => {
  if (v === undefined) return false;
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw new Error(`${name} must be true or false.`);
};
export const listItems = (s: string): string[] => splitTop(s.trim().replace(/^\[([\s\S]*)\]$/, '$1')).map(unquote);
