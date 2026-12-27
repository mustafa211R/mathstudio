/** Topic functions of the Advanced Mathematics module: one file per topic, one entry here. */
import { readArgs, asBool, unquote } from './args';
import { isMsReport, type DataTable, type MsReport, type TopicContext } from './report';
import { externalTable, toCsv, valueToTable } from './table';
import { symbolicRegression, SR_PARAMS } from './symbolicRegression';
import { complexAnalysis, CA_PARAMS } from './complexAnalysis';
import { matrixDecomposition, MD_PARAMS } from './matrixDecomposition';
import { eigenDecomposition, EIG_PARAMS } from './eigen';
import { fourierTransform, FOURIER_PARAMS } from './fourier';
import { laplaceTransform, LAPLACE_PARAMS } from './laplace';
import { odeSolver, ODE_PARAMS } from './ode';
import { optimization, OPT_PARAMS } from './optimization';
import { monteCarlo, MC_PARAMS } from './montecarlo';
import { pdeSolver, PDE_PARAMS } from './pde';
import { advancedStatistics, STATS_PARAMS } from './statistics';

const TOPICS = {
  symbolic_regression: { run: symbolicRegression, params: SR_PARAMS },
  complex_analysis: { run: complexAnalysis, params: CA_PARAMS },
  matrix_decomposition: { run: matrixDecomposition, params: MD_PARAMS },
  eigen_decomposition: { run: eigenDecomposition, params: EIG_PARAMS },
  fourier_transform: { run: fourierTransform, params: FOURIER_PARAMS },
  laplace_transform: { run: laplaceTransform, params: LAPLACE_PARAMS },
  ode_solver: { run: odeSolver, params: ODE_PARAMS },
  optimization: { run: optimization, params: OPT_PARAMS },
  monte_carlo_simulation: { run: monteCarlo, params: MC_PARAMS },
  pde_solver: { run: pdeSolver, params: PDE_PARAMS },
  advanced_statistics: { run: advancedStatistics, params: STATS_PARAMS },
};
export const TOPIC_NAMES = [...Object.keys(TOPICS), 'csv'];

export interface TopicOutcome { report?: MsReport; tables?: DataTable[]; exports: Array<{ name: string; content: string }> }

export function runTopic(name: string, raw: string[], target: string | null, ctx: TopicContext): TopicOutcome {
  if (name === 'csv') {
    const args = readArgs('csv', raw, ['value', 'title'], ['file', 'fileURL', 'export']);
    let tables: DataTable[];
    const external = externalTable(args, ctx);
    const valueRaw = args.get('value');
    if (external) {
      if (valueRaw) throw new Error('Use either a value or file=/fileURL= in csv(), not both.');
      tables = [external];
    } else {
      if (!valueRaw) throw new Error('Syntax: csv(sol)  or  csv(matrix)  or  csv(file="data.csv")  or  csv(fileURL="https://…")');
      const value = ctx.evaluate(valueRaw);
      const derivativeReport = value as { type?: string; dependencies?: unknown };
      if (isMsReport(value)) tables = value.tables;
      else if (derivativeReport?.type === 'ms.total-derivative') tables = [valueToTable(derivativeReport.dependencies, 'dependencies')];
      else tables = [valueToTable(value, /^[A-Za-z_]\w*$/.test(valueRaw) ? valueRaw : 'data')];
    }
    if (args.get('title')) tables = tables.map((t) => ({ ...t, titleEn: unquote(args.get('title')!), titleAr: unquote(args.get('title')!) }));
    const base = target ?? (/^[A-Za-z_]\w*$/.test(valueRaw ?? '') ? valueRaw! : 'table');
    const exports = asBool(args.get('export'), 'export') ? tables.map((t, i) => ({ name: `${base}${tables.length > 1 ? `_${i + 1}` : ''}.csv`, content: toCsv(t) })) : [];
    return { tables, exports };
  }
  const topic = TOPICS[name as keyof typeof TOPICS];
  // mathjs reads a lone t or s as a unit and sets it upright; here they are variables.
  const toTex = (e: string) => ctx.toTex(e).replace(/\\mathrm\{([ts])\}/g, '{$1}');
  const report = topic.run(readArgs(name, raw, topic.params.order, topic.params.named), { ...ctx, toTex });
  const base = target ?? name;
  const exports = report.export ? [{ name: `${base}.json`, content: `${JSON.stringify(report, null, 2)}\n` }, ...report.tables.map((t, i) => ({ name: `${base}_${i + 1}.csv`, content: toCsv(t) }))] : [];
  return { report, exports };
}
