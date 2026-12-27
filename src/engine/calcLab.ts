/** A2 total derivative and A12 numerical error analysis. */
import { parse, derivative, simplify, type MathNode } from 'mathjs';

const symbols = (node: MathNode): string[] => [...new Set((node.filter((n, path, parent) => n.type === 'SymbolNode' && !(parent?.type === 'FunctionNode' && path === 'fn')) as unknown as { name: string }[]).map((n) => n.name))];
const value = (expr: string, scope: Record<string, number>) => {
  const v = Number(parse(expr).evaluate({ ...scope }));
  if (!Number.isFinite(v)) throw new Error(`"${expr}" is not a finite real number here (missing a value?).`);
  return v;
};
const assignments = (text: string) => text.split(/[\n;]+/).map((s) => s.trim()).filter(Boolean).map((line) => {
  const m = line.match(/^([A-Za-z]\w*)\s*=\s*(.+)$/);
  if (!m) throw new Error(`Expected "name = …", got "${line}".`);
  return [m[1], m[2]] as const;
});

/** d f / d wrt, following dependencies such as "x = s*t" to any depth. */
export function totalDerivative(f: string, deps: string, wrt: string, at = '') {
  const map = new Map(assignments(deps)), tree: string[] = [], steps: string[] = [];
  const walk = (name: string, expr: string, depth: number, seen: string[]): string => {
    const node = parse(expr), terms: string[] = [];
    for (const v of symbols(node)) {
      if (['e', 'pi'].includes(v)) continue;
      const partial = derivative(node, v).toString();
      tree.push(`${'    '.repeat(depth)}└ ${name} → ${v}`);
      let inner = v === wrt ? '1' : '0';
      const dep = map.get(v);
      if (dep !== undefined) {
        if (seen.includes(v)) throw new Error(`Circular dependency through "${v}".`);
        inner = walk(v, dep, depth + 1, [...seen, v]);
      }
      if (inner === '0') continue;
      steps.push(`∂${name}/∂${v} · d${v}/d${wrt} = (${partial}) · (${inner})`);
      terms.push(`(${partial}) * (${inner})`);
    }
    return terms.length ? simplify(terms.join(' + ')).toString() : '0';
  };
  const result = walk('f', f, 0, []);
  steps.push(`df/d${wrt} = ${result}`);
  let numeric: number | null = null;
  if (at.trim()) {
    const scope: Record<string, number> = {};
    for (const [k, v] of assignments(at)) scope[k] = value(v, scope);
    const resolve = (name: string, seen: string[]) => {
      if (name in scope || !map.has(name) || seen.includes(name)) return;
      symbols(parse(map.get(name)!)).forEach((s) => resolve(s, [...seen, name]));
      scope[name] = value(map.get(name)!, scope);
    };
    [...map.keys()].forEach((k) => resolve(k, []));
    numeric = value(result, scope);
  }
  return { result, tree: ['f', ...tree], steps, numeric };
}

/** Truncation and rounding error of finite differences against the symbolic derivative. */
export function differenceErrors(f: string, x: number) {
  const exact = value(derivative(f, 'x').toString(), { x }), F = (t: number) => value(f, { x: t });
  const rows = Array.from({ length: 12 }, (_, i) => {
    const h = 10 ** -(i + 1);
    const forward = Math.abs((F(x + h) - F(x)) / h - exact), central = Math.abs((F(x + h) - F(x - h)) / (2 * h) - exact);
    return { h, forward, central };
  });
  const nearZero = Math.abs(exact) < 1e-8;
  return { exact, rows, nearZero, epsilon: Number.EPSILON };
}

/** First-order propagation for independent inputs: σf² = Σ (∂f/∂xᵢ · σᵢ)². Lines: "x = 2 +- 0.1". */
export function propagate(f: string, inputs: string) {
  const vars = assignments(inputs).map(([name, rhs]) => {
    const [v, s] = rhs.split(/\+-|±/).map(Number);
    if (!Number.isFinite(v) || !Number.isFinite(s) || s < 0) throw new Error(`Write each input as "${name} = value +- uncertainty".`);
    return { name, v, s };
  });
  const scope = Object.fromEntries(vars.map((q) => [q.name, q.v]));
  const parts = vars.map((q) => ({ name: q.name, contribution: Math.abs(value(derivative(f, q.name).toString(), scope) * q.s) }));
  const result = value(f, scope), sigma = Math.hypot(...parts.map((p) => p.contribution));
  return { value: result, uncertainty: sigma, relative: Math.abs(result) < 1e-12 ? null : sigma / Math.abs(result), parts };
}
