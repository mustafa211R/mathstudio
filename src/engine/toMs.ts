import { parse } from 'mathjs';
import { latexToMathExpr } from './latexToExpr';
/** LaTeX → MS source, with a first-pass syntax check. ok=false means: review it. */
/** Remove one pair of braces around a whole array cell. */
function unbrace(cell: string): string {
  const t = cell.trim();
  if (!t.startsWith('{') || !t.endsWith('}')) return t;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    depth += t[i] === '{' ? 1 : t[i] === '}' ? -1 : 0;
    if (!depth && i < t.length - 1) return t;
  }
  return unbrace(t.slice(1, -1));
}

export function toMs(latex: string): { ms: string; ok: boolean } {
  // The model often wraps rows in array/aligned. Unless bracketed (a real matrix), each row is its own line.
  const wrap = /^\s*\\begin\s*\{\s*(array|aligned|gathered)\s*\}(\s*\{[\sclr|]*\})?([\s\S]*)\\end\s*\{\s*\1\s*\}\s*[.,]?\s*$/.exec(latex);
  if (wrap) {
    const rows = wrap[3].split('\\\\').map(row => row.split('&').map(unbrace).join(' ').trim()).filter(Boolean).map(toMs);
    if (rows.length) return { ms: rows.map(r => r.ms).join('\n'), ok: rows.every(r => r.ok) };
  }
  // The tokenizer spaces every character: rejoin numbers and function names.
  const tidy = latex
    // Recognized primes (f^{\\prime}) become MS prime notation.
    .replace(/\^\s*\{\s*((?:\\prime\s*)+)\}|\^\s*\\prime/g, (_m, marks) => "'".repeat(marks?.match(/prime/g)?.length || 1))
    .replace(/\\[,;:!]|~/g, ' ')
    // Layout noise the model adds around short inputs.
    .replace(/\\(qquad|quad)(?![a-zA-Z])/g, '').replace(/\\frac\s*\{\s*\}\s*\{\s*\}/g, '').replace(/^\s*\\mid(?![a-zA-Z])/, '')
    .replace(/\\begin\s*\{\s*array\s*\}\s*\{[\sclr]*\}\s*\{([^{}&]*)\}[\s&{}]*(\\)?\s*\\end\s*\{\s*array\s*\}/g, '$1')
    .replace(/\\(mathrm|mathbf|mathit|boldsymbol)(?![a-zA-Z])\s*/g, '')
    .replace(/(\d)\s+(?=[\d.])/g, '$1').replace(/\.\s+(?=\d)/g, '.')
    .replace(/(?<![\\a-zA-Z])(s i n|c o s|t a n|l o g|l n|e x p)(?![a-zA-Z])/g, m => '\\' + m.replace(/ /g, ''));
  // A lone cross is a handwritten x; keep it flagged for review.
  if (latex.trim() === '\\times') return { ms: 'x', ok: false };
  const ms = latexToMathExpr(tidy).replace(/(\d)\s+(?=\.?\d)/g, '$1').replace(/(\d)\s+(?=[a-zA-Z(])/g, '$1*').replace(/\s+\^\s*/g, '^')
    .replace(/([A-Za-z])\s*((?:'\s*)+)/g, (_m, name, marks) => name + marks.replace(/\s/g, '') + ' ').replace(/('+)\s+\(/g, '$1(').trim();
  try {
    if (!ms || /\\/.test(ms)) return { ms, ok: false };
    ms.split(/<=|>=|=|<|>/).forEach(side => { if (!side.trim()) throw 0; parse(side); });
    return { ms, ok: true };
  } catch { return { ms, ok: false }; }
}

/** Typical misreadings on handwritten pages: item numbers, script "f", primes and stray accents. */
export const tidyPage = (latex: string) => latex
  .replace(/\\textcircled\s*(\{[^{}]*\}|\S)|\\odot/g, '')
  .replace(/\\(cal|mathcal)\s*\{?\s*[PF]\s*\}?/g, 'f')
  .replace(/f\s*_\s*(?=\()/g, 'f ')
  .replace(/\^\s*\{\s*\\prime\s*\}|\^\s*\\prime/g, "'")
  .replace(/\\(tilde|dot|hat)(?![a-zA-Z])\s*/g, '')
  .trim();
