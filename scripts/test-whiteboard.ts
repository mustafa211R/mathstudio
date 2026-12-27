const assert = {
  equal(actual: unknown, expected: unknown, message = '') { if (actual !== expected) throw new Error(`${message} expected ${String(expected)}, got ${String(actual)}`); },
  ok(value: unknown, message = '') { if (!value) throw new Error(message || 'assertion failed'); },
  deepEqual(actual: unknown, expected: unknown, message = '') { if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${message} deep equality failed`); },
};
import { enhanceStroke, isLikelyGeometricInk, parsePen, type Stroke } from '../src/engine/whiteboard';
import { asLine, classifyRecognition } from '../src/engine/recognitionClassification';

const read = (ms: string, latex = ms) => ({ latex, ms, confidence: 0.99, review: false });
const lineStroke: Stroke = {
  id: 'diagonal-line', pen: 'math', color: '#000000', width: 3, brush: 'watercolor',
  points: [[10, 10, 0.5], [25, 25, 0.5], [40, 40, 0.5], [55, 55, 0.5]],
};

assert.equal(classifyRecognition(read('A handwritten note')).kind, 'note');
assert.equal(classifyRecognition(read('Page 2')).kind, 'note');
assert.equal(classifyRecognition(read('2026-12-25')).kind, 'note');
assert.equal(classifyRecognition(read('12:30')).kind, 'note');
assert.equal(classifyRecognition(read('42')).kind, 'equation');
assert.equal(classifyRecognition(read('well-known')).kind, 'note');
assert.equal(asLine(classifyRecognition(read('plain text'))), '# plain text');
assert.equal(classifyRecognition(read('x+2=5')).kind, 'equation');
assert.equal(classifyRecognition(read('a-b')).kind, 'equation');
assert.equal(classifyRecognition(read('f(x)')).kind, 'equation');
assert.equal(isLikelyGeometricInk([lineStroke]), true, 'diagonal straight strokes should be recognized as geometry');
assert.equal(classifyRecognition(read('1'), true).kind, 'note', 'a geometric line misread as a digit should remain a note');
assert.equal(classifyRecognition(read('/'), true).kind, 'note', 'a diagonal line misread as an operator should remain a note');
assert.equal(classifyRecognition(read('x+1=2'), true).kind, 'equation', 'explicit mathematical operators must retain equation classification');

const smoothed = enhanceStroke(lineStroke);
assert.ok(smoothed.points.length > lineStroke.points.length, 'smoothing should add interpolated points');
assert.deepEqual(smoothed.points[0], lineStroke.points[0], 'smoothing should preserve the start point');
assert.deepEqual(smoothed.points.at(-1), lineStroke.points.at(-1), 'smoothing should preserve the end point');

const persisted = parsePen(JSON.stringify({
  pen: 1,
  strokes: [{ ...lineStroke, brush: 'watercolor' }],
  pens: { math: { color: '#000000', width: 5, brush: 'airbrush' }, note: { color: '#ff0000', width: 4, brush: 'crayon' } },
}));
assert.ok(persisted, "pen document should parse");
assert.equal(persisted!.strokes[0].brush, 'watercolor');
assert.equal(persisted!.pens?.math.brush, 'airbrush');
assert.equal(persisted!.pens?.note.brush, 'crayon');

console.log('whiteboard classification, geometry, brush persistence, and smoothing tests passed');

{
  const { toMs } = await import('../src/engine/toMs');
  assert.equal(toMs('\\begin{array} { c } { x + 2 = 5 } \\\\ { y = 3 } \\end{array}').ms, 'x + 2 = 5\ny = 3');
  assert.equal(toMs('\\begin { array } { l l } { x } & { = 4 } \\end { array }').ms, 'x = 4');
  const { lines } = await import('../src/engine/whiteboard');
  const s = (id: string, x0: number, y0: number, x1: number, y1: number): any => ({ id, pen: 'math', width: 2, color: '#000', points: [[x0, y0, .5], [x1, y1, .5]] });
  assert.equal(lines([s('a', 0, 0, 30, 60), s('b', 0, 85, 30, 145)]).length, 2);
  assert.equal(lines([s('n', 20, 0, 50, 50), s('bar', 0, 75, 90, 76), s('d', 20, 100, 50, 150)]).length, 1);
}
assert.equal((await import('../src/engine/toMs')).toMs('1 \\, 2 + 7 = 1 \\; 9').ms, '12 + 7 = 19');

{
  const { matrixCells } = await import('../src/engine/whiteboard');
  const s = (id: string, x0: number, y0: number, x1: number, y1: number): any => ({ id, pen: 'math', width: 2, color: '#000', points: [[x0, y0, .5], [x1, y1, .5]] });
  const m = matrixCells([s('l', 0, 0, 8, 180), s('a', 30, 20, 50, 80), s('b', 110, 20, 130, 80), s('c', 30, 110, 50, 170), s('d', 110, 110, 130, 170), s('r', 170, 0, 178, 180)]);
  assert.deepEqual(m!.map(r => r.map(c => c[0].id)), [['a', 'b'], ['c', 'd']]);
  assert.equal(matrixCells([s('a', 0, 0, 20, 60), s('b', 40, 30, 70, 31), s('c', 90, 0, 110, 60), s('d', 130, 0, 150, 60)]), null);
}
