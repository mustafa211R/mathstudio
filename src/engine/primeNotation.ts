import { create, all, MathNode } from 'mathjs';

const math = create(all);
const PRIMES = "(?:'|′|″)+";
const order = (marks: string) => [...marks].reduce((n, c) => n + (c === '″' ? 2 : 1), 0);

export const primeTex = (name: string, n: number) => (n <= 3 ? `${name}${"'".repeat(n)}` : `${name}^{(${n})}`);
export const hasPrime = (line: string) => new RegExp(`[A-Za-z_]\\w*${PRIMES}`).test(line);

/** Latest one-variable definition `name(v) = body` above the given (1-based) line. */
function definition(lines: string[], name: string, before: number) {
  for (let i = before - 2; i >= 0; i--) {
    const m = /^\s*([A-Za-z_]\w*)\s*\(\s*([A-Za-z_]\w*)\s*\)\s*=(?!=)\s*([^#]+)/.exec(lines[i].replace(/\/\/.*$/, ''));
    if (m && m[1] === name) return { variable: m[2], body: m[3].trim().replace(/;$/, ''), line: i + 1 };
  }
  // No plain definition: `f'(x) = x^2` also tells us which function f stands for.
  for (let i = before - 2; i >= 0; i--) {
    const m = /^\s*([A-Za-z_]\w*)(?:'|′|″)+\s*\(\s*([A-Za-z_]\w*)\s*\)\s*=(?!=)\s*([^#]+)/.exec(lines[i].replace(/\/\/.*$/, ''));
    if (m && m[1] === name && new RegExp(`\\b${m[2]}\\b`).test(m[3])) return { variable: m[2], body: m[3].trim().replace(/;$/, ''), line: i + 1 };
  }
  return null;
}

/** The n-th derivative of `name` at `arg`, as an expression string. */
export function derivative(lines: string[], line: number, name: string, n: number, arg: string): string {
  const def = definition(lines, name, line);
  if (!def) throw new Error(`Define ${name}(x) = ... above this line first. / عرّف الدالة ${name} أولاً.`);
  // The body may itself use primes, e.g. g(x) = f'(x).
  let node: MathNode = math.parse(expandPrimes(def.body, lines, def.line));
  for (let k = 0; k < n; k++) node = math.derivative(node, def.variable);
  const value = math.parse(arg);
  node = node.transform(c => ((c as any).isSymbolNode && (c as any).name === def.variable ? new math.ParenthesisNode(value) : c));
  return math.simplify(node).toString();
}

/** Replace every `f''(arg)` inside a larger expression by its derivative. */
export function expandPrimes(expression: string, lines: string[], line: number): string {
  const call = new RegExp(`([A-Za-z_]\\w*)(${PRIMES})\\s*\\(`);
  let out = expression, m: RegExpExecArray | null;
  while ((m = call.exec(out))) {
    let depth = 1, end = m.index + m[0].length;
    for (; end < out.length && depth; end++) depth += out[end] === '(' ? 1 : out[end] === ')' ? -1 : 0;
    if (depth) break;
    const arg = expandPrimes(out.slice(m.index + m[0].length, end - 1), lines, line);
    out = `${out.slice(0, m.index)}(${derivative(lines, line, m[1], order(m[2]), arg)})${out.slice(end)}`;
  }
  return out;
}

/** A line that is exactly `f''(arg)`, or a `y' = ...` statement. */
export function primeLine(line: string): { name: string; n: number; arg?: string; rhs?: string } | null {
  const text = line.trim().replace(/;$/, '');
  const call = new RegExp(`^([A-Za-z_]\\w*)(${PRIMES})\\s*\\((.*)\\)$`).exec(text);
  if (call) {
    let depth = 0;
    for (const c of call[3]) { depth += c === '(' ? 1 : c === ')' ? -1 : 0; if (depth < 0) return null; }
    return { name: call[1], n: order(call[2]), arg: call[3] };
  }
  const statement = new RegExp(`^([A-Za-z_]\\w*)(${PRIMES})\\s*=(?!=)\\s*(.+)$`).exec(text);
  return statement ? { name: statement[1], n: order(statement[2]), rhs: statement[3] } : null;
}
