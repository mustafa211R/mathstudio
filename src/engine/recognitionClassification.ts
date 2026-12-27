export interface Read {
  latex: string;
  ms: string;
  confidence: number;
  review: boolean;
  kind?: 'equation' | 'note';
}

/** Distinguish a mathematical expression from a word/label returned by the math OCR model. */
export function classifyRecognition(read: Read, geometricDrawing = false): Read {
  const source = `${read.latex || ''} ${read.ms || ''}`.trim();
  const compact = (read.ms || '').replace(/\s+/g, '');
  const text = (read.ms || '').trim();
  const looksLikeWord = /^[\p{L}_][\p{L}\p{N}_ '-]{1,}$/u.test(text);
  const subtraction = /(?:^|[({\s])[a-z0-9](?:\s*-\s*[a-z0-9])+(?=$|[)}\s])/i.test(text);
  const explicitOperator = /[=+*/^<>≤≥±×÷√∫∑∏]/.test(source) || subtraction;
  const latexMathToken = /\\(frac|sqrt|sum|prod|int|lim|sin|cos|tan|log|ln|exp|theta|alpha|beta|pi|infty|pm|times|cdot|leq|geq)(?![a-z])/i.test(source);
  const functionToken = /\b(sin|cos|tan|sqrt|log|ln|exp|pi|theta|alpha|beta|gamma|delta|sum|prod|int|lim)\b/i.test(compact);
  const functionNotation = /[A-Za-z]\s*\([^)]*\)/.test(text);
  const looksLikeDateOrTime = /^(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}:\d{2}(?::\d{2})?)$/.test(text);
  const plainNumericLabel = /^[+-]?\d+(?:[.,]\d+)?$/.test(text);
  const hasNumericExpression = /\d/.test(source) && !looksLikeWord;
  const hasMathSignal = explicitOperator || latexMathToken || functionToken || functionNotation || hasNumericExpression;
  // A primitive-looking ink group (single straight line, closed outline, or a few straight segments)
  // is a drawing/note even when OCR hallucinates a lone digit, variable, or operator from it.
  const simpleGeometryGlyph = /^(?:[0-9]+|[A-Za-z]|[α-ωΑ-Ω]|[+\-−=|/\\<>×÷])$/.test(compact);
  const geometricPrimitive = geometricDrawing && (simpleGeometryGlyph || (!explicitOperator && !latexMathToken && !functionToken && !functionNotation));
  const oneSymbol = /^[a-zA-Z](?:[_^]\{?[a-zA-Z0-9]+\}?)*$/.test(compact) || /^[α-ωΑ-Ω]$/.test(compact);
  const isNote = geometricPrimitive || looksLikeDateOrTime || (looksLikeWord && !explicitOperator && !latexMathToken && !functionToken && !functionNotation && !oneSymbol) || (!hasMathSignal && !oneSymbol);
  if (!isNote) return { ...read, kind: 'equation' };

  const plain = (read.ms || read.latex || '')
    .replace(/\\(?:text|mathrm|operatorname|mathbf|mathit)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { ...read, ms: plain || 'Drawing / note', kind: 'note', review: false };
}

/** Notes are inserted as comments and therefore never become executable worksheet expressions. */
export const asLine = (r: Read) => r.kind === 'note'
  ? `# ${r.ms || 'Note'}`
  : (r.review ? (r.ms || r.latex).split('\n').map(l => `# ${l}   (review / راجع)`).join('\n') : r.ms);
