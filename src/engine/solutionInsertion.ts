import type { EvalLineResult, SubStep, UiLanguage } from '../types/ide';
import { latexToMathExpr } from './latexToExpr';

const localized = (language: UiLanguage, ar: string, en: string) => language === 'ar' ? ar : en;

function appendComment(lines: string[], value: string | undefined, prefix = ''): void {
  const text = (value ?? '').trim();
  if (!text) return;
  for (const line of text.split(/\r?\n/)) {
    lines.push(`// ${prefix}${line.trim()}`);
  }
}

/** Split at top-level commas, ignoring those inside brackets or quotes. */
function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0, quoted = false, start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && text[i - 1] !== '\\') quoted = !quoted;
    else if (quoted) continue;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** A record such as `{ U: …, rank: 1 }`: too big to read on one line. */
const isRecord = (text: string) => /^\{[\s\S]*:[\s\S]*\}$/.test(text);

/** `{ U: [[1, 0], [0, 1]], rank: 2 }` as one short line per field and one per matrix row. */
function readableLines(value: string, name = '', depth = 0): string[] {
  const pad = '  '.repeat(depth);
  const text = value.trim();
  const head = name ? `${pad}${name} =` : '';
  if (text.startsWith('{') && text.endsWith('}')) {
    const fields = splitTop(text.slice(1, -1)).map((part) => /^("?)([^:"]+)\1\s*:\s*([\s\S]*)$/.exec(part));
    if (fields.length && fields.every(Boolean)) {
      const inner = fields.flatMap((m) => readableLines(m![3], m![2].trim(), name ? depth + 1 : depth));
      return head ? [head, ...inner] : inner;
    }
  }
  if (text.startsWith('[') && text.endsWith(']')) {
    const rows = splitTop(text.slice(1, -1));
    if (rows.length && rows.every((row) => row.startsWith('[') || row.startsWith('{'))) {
      const inner = rows.flatMap((row, i) => (row.startsWith('[') ? [`${pad}    ${row}`] : readableLines(row, `[${i + 1}]`, depth + 1)));
      return head ? [head, ...inner] : inner;
    }
  }
  const plain = /^"[\s\S]*"$/.test(text) ? text.slice(1, -1) : text;
  return [head ? `${head} ${plain}` : `${pad}${plain}`];
}

/** Formulas that are not valid MS code are written as readable text, never as raw LaTeX. */
function latexToPlain(latex: string): string {
  const symbols: Record<string, string> = { cdot: '·', times: '×', div: '÷', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', to: '→', rightarrow: '→', Rightarrow: '⇒', iff: '⇔', cdots: '⋯', ldots: '…', dots: '…', infty: '∞', partial: '∂', sum: 'Σ', prod: 'Π', int: '∫', oint: '∮', sqrt: '√', nabla: '∇', in: '∈', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', Sigma: 'Σ', omega: 'ω', phi: 'φ', epsilon: 'ε', rho: 'ρ', tau: 'τ' };
  let out = latex
    .replace(/\\begin\{[a-zA-Z]*matrix\}([\s\S]*?)\\end\{[a-zA-Z]*matrix\}/g, (_m, body: string) => `[${body.trim().split(/\\\\/).map((row) => row.split('&').map((c) => c.trim()).join(', ')).join('; ')}]`)
    .replace(/\\(?:begin|end)\{[^}]*\}(?:\{[lcr|]*\})?/g, ' ')
    .replace(/\\\\/g, '; ')
    .replace(/\\(?:left|right)\./g, '')
    .replace(/\\(?:left|right|big|Big|displaystyle)(?![a-zA-Z])/g, '')
    .replace(/\\[,;:!]|~|&|\\q?quad(?![a-zA-Z])/g, ' ')
    .replace(/\\([_%#$&{}])/g, (_m, c: string) => (c === '{' ? '⦃' : c === '}' ? '⦄' : c));
  // innermost groups first, so nested fractions and roots unwrap correctly
  for (let previous = ''; previous !== out;) {
    previous = out;
    out = out
      .replace(/\\(?:text|mathrm|mathbf|mathtt|mathit|operatorname|boxed|boldsymbol|mathbb|vec|hat|bar)\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:underbrace|overbrace)\{([^{}]*)\}(?:[_^]\{[^{}]*\})?/g, '$1')
      .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_m, a: string, b: string) => `${/^[\w.]+$/.test(a) ? a : `(${a})`}/${/^[\w.]+$/.test(b) ? b : `(${b})`}`)
      .replace(/\\sqrt(?:\[([^\]]*)\])?\{([^{}]*)\}/g, (_m, n: string | undefined, a: string) => `${n ?? ''}√(${a})`)
      .replace(/([_^])\{([^{}]*)\}/g, (_m, mark: string, a: string) => (/^\w+$/.test(a) ? `${mark}${a}` : `${mark}(${a})`));
  }
  return out
    .replace(/\\([A-Za-z]+)/g, (_m, word: string) => symbols[word] ?? word)
    .replace(/[{}]/g, '')
    .replace(/⦃/g, '{').replace(/⦄/g, '}')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convert displayed derivation LaTeX back into editable MS expression syntax.
 * If a formula contains unsupported LaTeX commands, preserve it as a comment
 * rather than inserting malformed executable text into the worksheet.
 */
function appendFormula(lines: string[], latex: string | undefined): void {
  const source = (latex ?? '').trim();
  if (!source) return;
  const expression = latexToMathExpr(source).trim();
  if (!expression || /\\[A-Za-z]+/.test(expression)) {
    appendComment(lines, latexToPlain(source));
    return;
  }
  lines.push(expression);
}

function appendSubStep(lines: string[], subStep: SubStep, language: UiLanguage, depth = 0): void {
  const indent = '  '.repeat(Math.min(depth, 4));
  appendComment(lines, localized(language, subStep.titleAr, subStep.titleEn), indent);
  appendComment(lines, localized(language, subStep.detailAr ?? '', subStep.detailEn ?? ''), indent);
  appendFormula(lines, subStep.latex);
  for (const child of subStep.children ?? []) appendSubStep(lines, child, language, depth + 1);
}

/**
 * Create a worksheet-ready in-depth solution. Explanatory prose is emitted as
 * MS `//` comments; every supported mathematical formula remains a normal,
 * editable MS expression line.
 */
export function buildDetailedSolutionInsertion(result: EvalLineResult, language: UiLanguage): string {
  const lines: string[] = [];
  lines.push('// ============================================================');
  appendComment(lines, localized(language, `الحل التفصيلي للسطر ${result.line}`, `In-depth solution for line ${result.line}`));
  appendComment(lines, localized(language, `المدخل الأصلي: ${result.source.trim()}`, `Original input: ${result.source.trim()}`));
  lines.push('// ------------------------------------------------------------');

  const steps = result.steps ?? [];
  // A record is listed once, field by field, under "Final result"
  // instead of being repeated inside step titles and formulas.
  const value = (result.text ?? '').trim();
  const structured = isRecord(value);
  for (const step of steps) {
    let title = localized(language, step.descriptionAr, step.descriptionEn);
    if (structured) title = title.replace(`: ${value}.`, '.');
    appendComment(lines, title, `${localized(language, `الخطوة ${step.index}: `, `Step ${step.index}: `)}`);
    if (!(structured && step === steps[steps.length - 1])) appendFormula(lines, step.afterLatex);
    for (const subStep of step.subSteps ?? []) appendSubStep(lines, subStep, language, 1);
    lines.push('//');
  }

  appendComment(lines, localized(language, 'النتيجة النهائية', 'Final result'));
  if (structured) {
    for (const line of readableLines(value)) lines.push(`// ${line}`);
  } else {
    // Prefer the final derivation step because it retains MS-specific notation
    // such as ln(...); the compact result header may use generic TeX formatting.
    appendFormula(lines, steps.length ? steps[steps.length - 1].afterLatex : result.latex);
    if (!steps.length && !result.latex && result.text) appendComment(lines, result.text);
  }
  lines.push('// ============================================================');

  return `\n\n${lines.join('\n')}\n\n`;
}
