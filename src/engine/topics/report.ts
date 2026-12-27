/** Shared shape of topic reports: the same `steps` tree the total-derivative report uses, plus tables and graphs. */
import type { Step } from '../../types/ide';

export interface DataTable { titleEn: string; titleAr: string; columns: string[]; rows: Array<Array<string | number>> }

export type ChartSpec =
  | { kind: 'xy'; titleEn: string; titleAr: string; xLabel: string; yLabel: string; equal?: boolean;
      series: Array<{ name: string; mode: 'line' | 'points'; points: Array<[number, number] | null> }> }
  | { kind: 'heatmap'; titleEn: string; titleAr: string; values: number[][] }
  | { kind: 'domain'; titleEn: string; titleAr: string; expression: string; variable: string; region: [number, number, number, number];
      markers: Array<{ x: number; y: number; label: string; type: 'zero' | 'pole' | 'essential' | 'branch' | 'removable' }>;
      circle?: { x: number; y: number; r: number } };

export interface MsReport {
  schema_version: 1;
  type: `ms.${string}`;
  titleEn: string;
  titleAr: string;
  headline: string;
  summary: string;
  steps: Step[];
  tables: DataTable[];
  charts: ChartSpec[];
  [field: string]: unknown;
}

export const isMsReport = (v: unknown): v is MsReport =>
  Boolean(v) && typeof v === 'object' && String((v as { type?: unknown }).type).startsWith('ms.') && Array.isArray((v as { tables?: unknown }).tables);

export interface TopicContext {
  scope: Record<string, unknown>;
  sources: Map<string, string>;
  readFile: (path: string) => string;
  readURL: (url: string) => string;
  evaluate: (expression: string) => unknown;
  toTex: (expression: string) => string;
}

/** A step (with optional sub-steps) in the form the derivation viewer already renders. */
export function stepList() {
  const steps: Step[] = [];
  return {
    steps,
    add(en: string, ar: string, before: string, after: string, subSteps?: Step['subSteps']) {
      steps.push({ index: steps.length + 1, level: 'major', ruleId: `topic-step-${steps.length + 1}`, descriptionEn: en, descriptionAr: ar, beforeLatex: before, afterLatex: after, subSteps });
    },
  };
}

export const tex = (s: string) => `\\text{${s.replace(/[\\{}%#&_$^~]/g, ' ')}}`;
