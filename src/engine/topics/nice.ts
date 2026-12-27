/** Recognise numbers such as 3/4, 4/pi, pi^2/6 so results read like textbook answers. */
export function niceNumber(v: number): string {
  if (Math.abs(v) < 1e-10) return '0';
  const sign = v < 0 ? '-' : '';
  const x = Math.abs(v);
  const units: Array<[number, string, 'top' | 'bottom']> = [[1, '', 'top'], [Math.PI, 'pi', 'top'], [1 / Math.PI, 'pi', 'bottom'], [1 / Math.PI ** 2, 'pi^2', 'bottom'], [Math.PI ** 2, 'pi^2', 'top'], [Math.SQRT2, 'sqrt(2)', 'top'], [Math.sqrt(3), 'sqrt(3)', 'top']];
  for (const [unit, label, side] of units) {
    for (let d = 1; d <= 360; d++) {
      const n = Math.round((x / unit) * d);
      if (n === 0 || n > 2000) continue;
      if (Math.abs(x - (n * unit) / d) > 2e-10 * Math.max(1, x)) continue;
      if (!label) return `${sign}${d === 1 ? n : `${n}/${d}`}`;
      if (side === 'top') return `${sign}${n === 1 ? '' : `${n}*`}${label}${d === 1 ? '' : `/${d}`}`;
      return `${sign}${n}/${d === 1 ? label : `(${d}*${label})`}`;
    }
  }
  return String(Number(v.toPrecision(8)));
}
export function niceTex(v: number): string {
  return niceNumber(v).replace(/^(-?)(\d+)\/\((\d+)\*(pi(\^2)?)\)$/, '$1\\frac{$2}{$3 $4}').replace(/^(-?)(\d+)\/(pi(\^2)?)$/, '$1\\frac{$2}{$3}')
    .replace(/^(-?)((?:\d+\*)?(?:pi(?:\^2)?|sqrt\(\d\))|\d+)\/(\d+)$/, '$1\\frac{$2}{$3}').replace(/\*/g, ' ').replace(/sqrt\((\d)\)/g, '\\sqrt{$1}').replace(/\bpi\b/g, '\\pi').replace(/e\+?(-?\d+)$/, '\\times 10^{$1}');
}
