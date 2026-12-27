/**
 * For an assignment, drop the left-hand name from the result LaTeX so it is not repeated.
 * Only an "=" outside braces counts (e.g. not the one inside \oint_{|z| = 4}), and a
 * left side that is a whole expression (integral, sum, limit) is kept.
 */
export function assignmentResultLatex(latex: string): string {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    const ch = latex[i];
    if (ch === '\\' && (latex[i + 1] === '{' || latex[i + 1] === '}')) { i++; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '=' && depth === 0) {
      return /\\(oint|int|sum|prod|lim)(?![a-zA-Z])/.test(latex.slice(0, i)) ? latex : latex.slice(i + 1).trim();
    }
  }
  return latex;
}
