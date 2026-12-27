import { assignmentResultLatex } from '../utils/resultLatex';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Printer, FileCode2, X, Lightbulb, Bug, AlertTriangle, Settings2 } from 'lucide-react';
import { DiagnosticItem, EvalLineResult, FileNode } from '../types/ide';
import { MathTex } from './MathTex';
import { useI18n } from '../i18n';
import { exportLatexDocument } from '../utils/fileSystem';
import { InlineEditorGraphCard } from './InlineEditorGraphCard';
import { reportBlockElement } from '../editor/reportBlocks';
import { getNodePath } from '../utils/fileSystem';
import type { ChartSpec, DataTable } from '../engine/topics/report';

/** Most table rows copied to paper (the editor itself shows 100). */
const PRINT_MAX_ROWS = 1000;

/** The same tables and graphs the editor shows under a line. */
const ReportBlock: React.FC<{ tables: DataTable[]; charts: ChartSpec[]; arabic: boolean }> = ({ tables, charts, arabic }) => {
  const host = useRef<HTMLDivElement>(null);
  const key = JSON.stringify([tables, charts, arabic]);
  useLayoutEffect(() => {
    host.current?.replaceChildren(reportBlockElement(tables, charts, arabic, PRINT_MAX_ROWS));
  }, [key]);
  return <div ref={host} />;
};

/** Canvases (especially 3D ones) can come out blank on paper, so print a picture of each instead. */
async function snapshotCanvases(root: HTMLElement) {
  const loading: Promise<unknown>[] = [];
  root.querySelectorAll('canvas').forEach((canvas) => {
    try {
      const img = document.createElement('img');
      img.src = canvas.toDataURL('image/png');
      img.className = `${canvas.className} print-snapshot`;
      img.style.cssText = canvas.style.cssText;
      canvas.after(img);
      canvas.classList.add('print-snapped');
      loading.push(img.decode().catch(() => undefined));
    } catch { /* keep the canvas itself */ }
  });
  await Promise.all(loading);
}

function removeSnapshots(root: HTMLElement) {
  root.querySelectorAll('img.print-snapshot').forEach((img) => img.remove());
  root.querySelectorAll('canvas.print-snapped').forEach((c) => c.classList.remove('print-snapped'));
}

interface PreviewPaneProps {
  file: FileNode | undefined;
  files?: FileNode[];
  results: EvalLineResult[];
  diagnostics?: DiagnosticItem[];
  onClose: () => void;
  onJumpToLine: (line: number) => void;
  onOpenDerivation?: (line: number) => void;
  onOpenDebug?: (line: number) => void;
  scope?: Record<string, unknown>;
}

type PageOrientation = 'portrait' | 'landscape';
type PageSize = 'A4' | 'Letter';
type ResultPlacement = 'before' | 'bottom' | 'none';

export const PreviewPane: React.FC<PreviewPaneProps> = ({
  file,
  files = [],
  results,
  diagnostics = [],
  onClose,
  onJumpToLine,
  onOpenDerivation,
  onOpenDebug,
  scope = {},
}) => {
  const { t, lang, fd } = useI18n();
  const [orientation, setOrientation] = useState<PageOrientation>('portrait');
  const [pageSize, setPageSize] = useState<PageSize>('A4');
  const [lineNumbers, setLineNumbers] = useState(true);
  const [resultPlacement, setResultPlacement] = useState<ResultPlacement>('before');
  const [mathFormatting, setMathFormatting] = useState(true);
  const [combineScenes, setCombineScenes] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [printGraphs, setPrintGraphs] = useState(true);
  const [printTables, setPrintTables] = useState(true);
  const [printImages, setPrintImages] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const worksheet = useRef<HTMLDivElement>(null);

  // Canvases are measured at screen width. Just before printing, give each graph frame the
  // exact printable width and redraw, so the plot fills its card on paper.
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => {
      if (worksheet.current) removeSnapshots(worksheet.current);
      setPrinting(false);
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
  const paperWidthMm = pageSize === 'A4' ? (orientation === 'portrait' ? 210 : 297) : (orientation === 'portrait' ? 215.9 : 279.4);
  const printableCardPx = Math.min(580, Math.floor(((paperWidthMm - 24) / 25.4) * 96) - 8);
  const frameStyle: React.CSSProperties | undefined = printing ? { width: printableCardPx } : undefined;

  // Redraw graphs at paper width and turn them into pictures BEFORE opening the print dialog.
  // Android's print service sends no beforeprint/afterprint events, so this cannot rely on them.
  const printWorksheet = async () => {
    const root = worksheet.current;
    if (!root || preparing) return;
    setPreparing(true);
    try {
      removeSnapshots(root);
      flushSync(() => setPrinting(true));
      const has3D = results.some((r) => r.geometry3d?.length);
      await new Promise((done) => window.setTimeout(done, has3D ? 900 : 200));
      await snapshotCanvases(root);
      // Restore the screen view on the first touch or key after the dialog is closed.
      const restore = () => {
        window.removeEventListener('pointerdown', restore, true);
        window.removeEventListener('keydown', restore, true);
        removeSnapshots(root);
        setPrinting(false);
      };
      window.addEventListener('pointerdown', restore, true);
      window.addEventListener('keydown', restore, true);
      window.print();
    } finally {
      setPreparing(false);
    }
  };

  const printCss = useMemo(() => `
    .print-worksheet .ms-block { position: static; margin: 4px 0 8px;
      --ide-text-primary: #1f2937; --ide-text-muted: #4b5563; --ide-border: #d4d4d8; --ide-border-subtle: #e4e4e7; --ide-bg-panel: #fff; --ide-accent: #0369a1; }
    .print-worksheet .ms-block-button { display: none; }
    .print-worksheet .ms-block-scroll { max-height: none; overflow-x: auto; overflow-y: visible; }
    .print-worksheet .ms-block th { position: static; background: #f4f4f5; }
    .print-worksheet .print-snapped { display: none !important; }
    .print-worksheet img.print-snapshot { display: block; max-width: 100%; }
    .print-image { display: block; max-width: 100%; max-height: 420px; margin: 4px auto; object-fit: contain; }
    /* On narrow phones keep the whole toolbar (and its Print button) on screen. */
    @media screen and (max-width: 600px) { .print-preview-host { max-width: calc(100vw - 42px); } }
    @media print {
      @page { size: ${pageSize} ${orientation}; margin: 12mm; }
      html, body, #root { width: auto !important; height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important; }
      body *:has(.print-worksheet) { display: block !important; height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important; }
      body *:has(.print-worksheet) > *:not(:has(.print-worksheet)):not(.print-worksheet) { display: none !important; }
      html, body, #root, #root > div, .app-shell, .print-preview-shell { background: #fff !important; }
      .app-shell { display: block !important; width: auto !important; height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important; }
      .print-preview-host { position: static !important; width: 100% !important; height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important; display: block !important; }
      .print-preview-host > * { height: auto !important; min-height: 0 !important; overflow: visible !important; display: block !important; }
      .print-preview-shell { display: block !important; width: 100% !important; height: auto !important; min-height: 0 !important; overflow: visible !important; border: 0 !important; }
      .print-worksheet { position: static !important; inset: auto !important; display: block !important; width: 100% !important; height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important; padding: 0 !important; margin: 0 !important; background: #fff !important; color: #111 !important; }
      .print-article { display: block !important; width: 100% !important; max-width: none !important; margin: 0 !important; overflow: visible !important; }
      .print-row { display: flex !important; break-inside: avoid; page-break-inside: avoid; orphans: 3; widows: 3; margin: 0 0 5pt 0 !important; }
      .print-source-row, .print-math-line, .print-diagnostic { break-inside: avoid !important; page-break-inside: avoid !important; }
      .print-scene-row { break-inside: avoid !important; page-break-inside: avoid !important; }
      .print-scene-caption { font-size: 9pt !important; color: #555 !important; }
      .print-article > * { break-inside: avoid; page-break-inside: avoid; }
      .print-article { gap: 6pt !important; }
      .print-warning-banner { break-inside: avoid; page-break-inside: avoid; }
      * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .print-source-row { border: 0 !important; border-radius: 0 !important; background: transparent !important; padding: 0 0 3pt 0 !important; cursor: default !important; }
      .print-results-list { display: block !important; }
      .print-result-entry { display: flex !important; break-inside: avoid; page-break-inside: avoid; margin: 0 0 7pt 0 !important; }
      .print-row .print-code-block { white-space: pre-wrap !important; overflow-wrap: anywhere !important; }
      .print-line-number { display: ${lineNumbers ? 'block' : 'none'} !important; }
      .print-results-bottom { break-before: auto !important; page-break-before: auto !important; break-inside: auto !important; page-break-inside: auto !important; margin-top: 12pt !important; }
      .print-result { color: #0f4c81 !important; }
      .print-math-line { display: block !important; direction: ltr !important; text-align: left !important; padding: 2pt 0 !important; font-size: 13pt !important; }
      .print-graph-frame { position: relative !important; display: block !important; max-width: 100% !important; height: ${combineScenes ? 260 : 220}px !important; min-height: ${combineScenes ? 260 : 220}px !important; margin: 7pt 0 10pt !important; break-inside: avoid !important; page-break-inside: avoid !important; overflow: visible !important; }
      .print-graph-frame .inline-editor-graph-card { position: relative !important; inset: auto !important; left: auto !important; right: auto !important; top: auto !important; width: 100% !important; max-width: none !important; height: 220px !important; margin: 0 !important; box-shadow: none !important; }
      .print-graph-frame canvas { max-width: 100% !important; print-color-adjust: exact !important; -webkit-print-color-adjust: exact !important; }
      .print-graph-frame .inline-editor-graph-card button { display: none !important; }
      .print-diagnostic { display: inline-flex !important; visibility: visible !important; print-color-adjust: exact !important; -webkit-print-color-adjust: exact !important; }
      .print-source-line, .print-comment-text { direction: ltr !important; unicode-bidi: isolate !important; text-align: left !important; font-family: "JetBrains Mono", "IBM Plex Sans Arabic", ui-monospace, monospace !important; font-variant-ligatures: none !important; }
      .print-code-block { direction: ltr !important; unicode-bidi: isolate !important; text-align: left !important; overflow: visible !important; white-space: pre-wrap !important; overflow-wrap: anywhere !important; }
      .print-derivation-mark { display: inline-flex !important; visibility: visible !important; }
      .print-preview-controls, .print-preview-toolbar { display: none !important; }
      .print-article { display: block !important; }
      .print-article > * + * { margin-top: 6pt !important; }
      .print-article > .print-report { break-inside: auto !important; page-break-inside: auto !important; }
      .print-report .ms-block { display: block !important; }
      .print-report .ms-block-chart { display: inline-block; vertical-align: top; width: 48%; margin: 0 1% 6pt 0 !important; break-inside: avoid; page-break-inside: avoid; }
      .print-report .ms-block-table { margin: 0 0 6pt !important; }
      .print-report .ms-block-scroll { overflow: visible !important; }
      .print-report .ms-block table { font-size: 8.5pt; }
      .print-report .ms-block th, .print-report .ms-block td { white-space: normal; overflow-wrap: anywhere; padding: 2px 5px; }
      .print-report tr { break-inside: avoid; page-break-inside: avoid; }
      .print-figure { break-inside: avoid; page-break-inside: avoid; }
      .print-image { max-height: 160mm; }
    }
  `, [pageSize, orientation, lineNumbers, combineScenes]);

  const outputContent = (r: EvalLineResult) => {
    if (r.status === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-red-700">
          <Bug size={12} /> {r.error}
        </span>
      );
    }
    if (r.status === 'unresolved') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-amber-700">
          <AlertTriangle size={12} />
          {r.latex ? <MathTex latex={r.latex} className="text-amber-800" /> : (r.text || (lang === 'ar' ? 'تعبير رمزي غير محسوم' : 'Unresolved symbolic expression'))}
          <span className="text-[10px]">({lang === 'ar' ? 'غير محسومة' : 'unresolved'})</span>
        </span>
      );
    }
    if (r.kind === 'chemistry') return null;
    if (r.latex) {
      return (
        <MathTex
          latex={r.kind === 'assignment' ? assignmentResultLatex(r.latex) : r.latex}
          className="text-[16px] text-sky-800"
        />
      );
    }
    if (r.text) return <span className="font-mono-code text-[12.5px] text-sky-700">{fd(r.text)}</span>;
    return null;
  };

  const renderResult = (r: EvalLineResult) => (
    <div className="print-result flex flex-wrap items-center gap-2 min-w-0" key={`result-${r.line}`}>
      {outputContent(r)}

      {onOpenDerivation && ((r.steps && r.steps.length > 0) || r.plot) && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpenDerivation(r.line); }}
          className="print-derivation-mark w-6 h-6 inline-flex items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-amber-600 cursor-pointer hover:bg-amber-100"
          title={lang === 'ar' ? 'عرض خطوات الحل التفصيلية' : 'Show step-by-step derivation'}
        >
          <Lightbulb size={13} />
        </button>
      )}
      {r.executionTrace && r.executionTrace.length > 0 && (
        <span className="text-[10px] rounded px-1.5 py-0.5 bg-sky-50 text-sky-700 border border-sky-100">
          {r.executionTrace.length} {lang === 'ar' ? 'خطوة تنفيذ' : 'execution steps'}
        </span>
      )}
    </div>
  );

  const diagnosticsByLine = new Map<number, DiagnosticItem[]>();
  diagnostics
    .filter((item) => !file || item.fileId === file.id)
    .forEach((item) => {
      const current = diagnosticsByLine.get(item.line) ?? [];
      current.push(item);
      diagnosticsByLine.set(item.line, current);
    });

  const renderLineDiagnostic = (r: EvalLineResult | undefined, line: number) => {
    const lineItems = diagnosticsByLine.get(line) ?? [];
    const errorItem = lineItems.find((item) => item.severity === 'error');
    const warningItem = lineItems.find((item) => item.severity === 'warning');
    const infoItem = lineItems.find((item) => item.severity === 'info');
    const hasError = r?.status === 'error' || Boolean(errorItem);
    const hasWarning = Boolean(r?.unresolvedVars?.length) || Boolean(warningItem) || r?.status === 'unresolved';
    if (!hasError && !hasWarning && !infoItem) return null;

    return (
      <span className="print-line-diagnostics inline-flex shrink-0 items-center gap-1" aria-label={lang === 'ar' ? 'مؤشرات السطر' : 'Line diagnostics'}>
        {hasError && (
          <span className="print-diagnostic inline-flex w-4 h-4 shrink-0 items-center justify-center rounded-full border border-red-500 bg-red-50 text-red-700 text-[11px] font-extrabold" title={r?.status === 'error' ? (r.error || (lang === 'ar' ? 'خطأ' : 'Error')) : (errorItem?.message || (lang === 'ar' ? 'خطأ' : 'Error'))} aria-label={lang === 'ar' ? 'خطأ' : 'Error'}>×</span>
        )}
        {hasWarning && (
          <span className="print-diagnostic inline-flex w-4 h-4 shrink-0 items-center justify-center rounded-full border border-amber-500 bg-amber-50 text-amber-700 text-[10px] font-extrabold" title={r?.warning || warningItem?.message || (r?.unresolvedVars?.length ? `${lang === 'ar' ? 'متغيرات غير معرّفة' : 'Unbound variables'}: ${r.unresolvedVars.join(', ')}` : (lang === 'ar' ? 'تحذير' : 'Warning'))} aria-label={lang === 'ar' ? 'تحذير' : 'Warning'}>!</span>
        )}
        {infoItem && (
          <span className="print-diagnostic inline-flex w-4 h-4 shrink-0 items-center justify-center rounded-full border border-sky-500 bg-sky-50 text-sky-700 text-[10px] font-extrabold" title={infoItem.message} aria-label={lang === 'ar' ? 'معلومات' : 'Information'}>i</span>
        )}
      </span>
    );
  };

  const isGraphArtifact = (r: EvalLineResult) => r.kind === 'plot' || Boolean(r.plot || r.geometry2d?.length || r.geometry3d?.length);
  const ordinaryResults = results.filter((r) => r.kind !== 'empty' && r.kind !== 'heading' && r.kind !== 'comment');
  const sourceLines = (file?.content ?? '').split(/\r?\n/);
  const resultsByLine = new Map(results.map((result) => [result.line, result]));
  const renderMathematicalSource = (r: EvalLineResult | undefined, sourceText: string) => {
    if (!mathFormatting || !r?.inputLatex) {
      return <code dir="ltr" className="print-source-line print-code-block block w-full text-[12.5px] text-neutral-800 whitespace-pre-wrap">{sourceText}</code>;
    }
    const latex = r.kind === 'plot' && r.latex ? r.latex : r.inputLatex;
    return <div className="print-math-line w-full text-neutral-900"><MathTex latex={latex} /></div>;
  };
  // Unified scenes: consecutive 2D-geometry-only lines (blank/comment lines between
  // them allowed) are drawn on ONE shared coordinate canvas, shown after the last member.
  const isGeometry2DOnly = (r?: EvalLineResult) => Boolean(r && r.geometry2d?.length && !r.plot && !r.geometry3d?.length);
  const { sceneByLastLine, sceneMemberLines } = useMemo(() => {
    const byLast = new Map<number, EvalLineResult>();
    const members = new Set<number>();
    if (!combineScenes) return { sceneByLastLine: byLast, sceneMemberLines: members };
    let group: EvalLineResult[] = [];
    const flush = () => {
      if (group.length > 1) {
        const seen = new Set<string>();
        const shapes = group.flatMap((g) => g.geometry2d ?? []).filter((shape) => {
          if (seen.has(shape.id)) return false;
          seen.add(shape.id);
          return true;
        });
        const last = group[group.length - 1];
        byLast.set(last.line, { ...last, geometry2d: shapes });
        group.forEach((g) => members.add(g.line));
      }
      group = [];
    };
    const lines = (file?.content ?? '').split(/\r?\n/);
    const byLine = new Map(results.map((r) => [r.line, r]));
    lines.forEach((text, i) => {
      const r = byLine.get(i + 1);
      const trimmed = text.trim();
      if (isGeometry2DOnly(r)) group.push(r as EvalLineResult);
      else if (trimmed && !trimmed.startsWith('//') && !trimmed.startsWith('#')) flush();
    });
    flush();
    return { sceneByLastLine: byLast, sceneMemberLines: members };
  }, [results, file?.content, combineScenes]);

  // Symbols redefined with different geometry/values are flagged so the printout is not ambiguous.
  const redefinedSymbols = useMemo(() => {
    const seen = new Map<string, { line: number; rhs: string }>();
    const flagged: { name: string; first: number; again: number }[] = [];
    let depth = 0;
    (file?.content ?? '').split(/\r?\n/).forEach((text, i) => {
      const code = text.replace(/\/\/.*$/, '').trim();
      const m = depth === 0 ? code.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)\s*(.+)$/) : null;
      if (m) {
        const rhs = m[2].replace(/\s+/g, '');
        const prev = seen.get(m[1]);
        if (prev && prev.rhs !== rhs && !new RegExp(`\\b${m[1]}\\b`).test(m[2])) flagged.push({ name: m[1], first: prev.line, again: i + 1 });
        seen.set(m[1], { line: i + 1, rhs });
      }
      for (const ch of code) { if (ch === '{') depth++; else if (ch === '}') depth = Math.max(0, depth - 1); }
    });
    return flagged;
  }, [file?.content]);

  // Imported pictures named on a line, e.g. scan("page.png").
  const imagesOnLine = (text: string) => {
    const found: FileNode[] = [];
    for (const m of text.matchAll(/["']([^"'\n]+\.(?:png|jpe?g|gif|webp|bmp|svg))["']/gi)) {
      const wanted = m[1].replace(/^(\.\/|\/)+/, '').toLowerCase();
      const asset = files.find((f) => f.assetDataUrl && getNodePath(f.id, files).replace(/^\/+/, '').toLowerCase() === wanted)
        || files.find((f) => f.assetDataUrl && f.name.toLowerCase() === wanted);
      if (asset && !found.includes(asset)) found.push(asset);
    }
    return found;
  };
  const renderImage = (asset: FileNode) => (
    <figure key={asset.id} className="print-figure my-2">
      <img className="print-image" src={asset.assetDataUrl} alt={asset.name} />
      <figcaption className="text-center text-[10px] text-neutral-500">{asset.name}</figcaption>
    </figure>
  );
  const renderReport = (r: EvalLineResult | undefined) => {
    if (!r || r.status !== 'ok') return null;
    const tables = printTables ? r.tables ?? [] : [];
    const charts = printGraphs ? r.charts ?? [] : [];
    if (!tables.length && !charts.length) return null;
    return <ReportBlock tables={tables} charts={charts} arabic={lang === 'ar'} />;
  };

  const renderGraphArtifact = (r: EvalLineResult | undefined) => {
    if (!printGraphs) return null;
    if (r && sceneMemberLines.has(r.line)) {
      const scene = sceneByLastLine.get(r.line);
      if (!scene) return null;
      return (
        <div className="print-graph-frame print-scene-row relative w-full h-[260px] my-2" style={frameStyle} data-graph-line={r.line} data-scene="true">
          <InlineEditorGraphCard result={scene} topPx={0} heightPx={260} scope={scope} allowLive3D lightPalette redrawKey={printing ? 1 : 0} />
        </div>
      );
    }
    return renderSingleGraphArtifact(r);
  };
  const renderSingleGraphArtifact = (r: EvalLineResult | undefined) => r && isGraphArtifact(r) ? (
    <div className="print-graph-frame relative w-full h-[220px] my-2" style={frameStyle} data-graph-line={r.line}>
      <InlineEditorGraphCard result={r} topPx={0} heightPx={220} scope={scope} allowLive3D lightPalette redrawKey={printing ? 1 : 0} />
    </div>
  ) : null;

  return (
    <div className="print-preview-shell h-full flex flex-col min-w-0 min-h-0 overflow-hidden border-s" style={{ backgroundColor: 'var(--ide-bg-sidebar)', borderColor: 'var(--ide-border)' }}>
      <style>{printCss}</style>
      <div className="print-preview-toolbar shrink-0 border-b" style={{ backgroundColor: 'var(--ide-bg-tab-bar)', borderColor: 'var(--ide-border-subtle)', color: 'var(--ide-text-primary)' }}>
        <div className="print-preview-controls min-h-[36px] flex items-center justify-between gap-2 px-3 py-1">
          <span className="text-[11.5px] font-semibold truncate" title={lang === 'ar' ? 'لطباعة نظيفة: في نافذة الطباعة ألغِ خيار «الرؤوس والتذييلات» (Headers and footers) وفعّل «رسومات الخلفية».' : 'For a clean printout: in the print dialog turn off "Headers and footers" and turn on "Background graphics".'}>{lang === 'ar' ? 'معاينة وطباعة ورقة العمل' : 'Worksheet Preview & Print'}</span>
          <div className="flex items-center gap-1 shrink-0">
            {file && (
              <>
                <button type="button" onClick={() => exportLatexDocument(file)} className="flex items-center gap-1 px-2 py-1 rounded text-[11px] hover:bg-white/10 cursor-pointer" title={t('btn_exportLatex')}>
                  <FileCode2 size={12} /><span>.tex</span>
                </button>
                <button type="button" onClick={() => void printWorksheet()} disabled={preparing} className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-60 cursor-pointer" title={t('btn_exportPdf')}>
                  <Printer size={12} /><span>{preparing ? (lang === 'ar' ? 'جارٍ التجهيز…' : 'Preparing…') : (lang === 'ar' ? 'طباعة / PDF' : 'Print / PDF')}</span>
                </button>
              </>
            )}
            <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/10 cursor-pointer" title={t('btn_close')} aria-label={t('btn_close')}><X size={14} /></button>
          </div>
        </div>
        <div className="print-preview-controls flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2 text-[10.5px]">
          <span className="inline-flex items-center gap-1 opacity-70"><Settings2 size={12} />{lang === 'ar' ? 'خيارات الطباعة' : 'Print options'}</span>
          <label className="inline-flex items-center gap-1.5">
            <span>{lang === 'ar' ? 'اتجاه الصفحة' : 'Orientation'}</span>
            <select value={orientation} onChange={(e) => setOrientation(e.target.value as PageOrientation)} className="rounded border px-1.5 py-1 outline-none" style={{ color: 'var(--ide-text-primary)', background: 'var(--ide-bg-input)', borderColor: 'var(--ide-border)' }}>
              <option value="portrait">{lang === 'ar' ? 'عمودي' : 'Portrait'}</option>
              <option value="landscape">{lang === 'ar' ? 'أفقي' : 'Landscape'}</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>{lang === 'ar' ? 'حجم الورق' : 'Paper'}</span>
            <select value={pageSize} onChange={(e) => setPageSize(e.target.value as PageSize)} className="rounded border px-1.5 py-1 outline-none" style={{ color: 'var(--ide-text-primary)', background: 'var(--ide-bg-input)', borderColor: 'var(--ide-border)' }}>
              <option value="A4">A4</option><option value="Letter">Letter</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={lineNumbers} onChange={(e) => setLineNumbers(e.target.checked)} />
            {lang === 'ar' ? 'أرقام الأسطر' : 'Line numbers'}
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={mathFormatting} onChange={(e) => setMathFormatting(e.target.checked)} />
            {lang === 'ar' ? 'تنسيق رياضي' : 'Mathematical formatting'}
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={combineScenes} onChange={(e) => setCombineScenes(e.target.checked)} />
            {lang === 'ar' ? 'دمج الأشكال في مشهد واحد' : 'Combine geometry in one scene'}
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={printGraphs} onChange={(e) => setPrintGraphs(e.target.checked)} />
            {lang === 'ar' ? 'طباعة الرسوم البيانية' : 'Print graphs'}
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={printTables} onChange={(e) => setPrintTables(e.target.checked)} />
            {lang === 'ar' ? 'طباعة الجداول (CSV)' : 'Print tables (CSV)'}
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={printImages} onChange={(e) => setPrintImages(e.target.checked)} />
            {lang === 'ar' ? 'طباعة الصور' : 'Print images'}
          </label>
          <span className="basis-full opacity-70">{lang === 'ar' ? 'نصيحة: في نافذة الطباعة ألغِ «الرؤوس والتذييلات» وفعّل «رسومات الخلفية».' : 'Tip: in the print dialog, turn off "Headers and footers" and turn on "Background graphics".'}</span>
          <label className="inline-flex items-center gap-1.5">
            <span>{lang === 'ar' ? 'مكان النتائج' : 'Results'}</span>
            <select value={resultPlacement} onChange={(e) => setResultPlacement(e.target.value as ResultPlacement)} className="rounded border px-1.5 py-1 outline-none" style={{ color: 'var(--ide-text-primary)', background: 'var(--ide-bg-input)', borderColor: 'var(--ide-border)' }}>
              <option value="before">{lang === 'ar' ? 'قبل كل سطر' : 'Before each line'}</option>
              <option value="bottom">{lang === 'ar' ? 'قائمة أسفل الصفحة' : 'Results list at bottom'}</option>
              <option value="none">{lang === 'ar' ? 'بدون نتائج' : 'No results'}</option>
            </select>
          </label>
        </div>
      </div>

      <div ref={worksheet} className="print-worksheet flex-1 overflow-y-auto px-6 py-5" style={{ backgroundColor: '#ffffff', color: '#1a1a1d' }}>
        {!file ? (
          <div className="text-[13px] text-neutral-500">{t('empty_noFile')}</div>
        ) : (
          <article className="print-article max-w-[760px] mx-auto flex flex-col gap-3">
            {redefinedSymbols.length > 0 && (
              <div className="print-warning-banner rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
                <AlertTriangle size={12} className="inline me-1" />
                {lang === 'ar' ? 'تنبيه: أُعيد تعريف الرموز التالية بقيم مختلفة: ' : 'Note: these symbols are redefined with different values: '}
                {redefinedSymbols.map((x) => `${x.name} (${lang === 'ar' ? 'سطر' : 'line'} ${x.first} → ${x.again})`).join('، ')}
              </div>
            )}
            {sourceLines.map((sourceText, index) => {
              const line = index + 1;
              const r = resultsByLine.get(line);
              const lineNo = <span className="print-line-number w-8 shrink-0 text-right pr-2 text-[10px] font-mono-code text-neutral-400 select-none">{fd(line)}</span>;
              if (!sourceText.trim()) return <div key={line} className="print-row min-h-2 flex" data-line={line} dir="ltr">{lineNumbers && lineNo}{renderLineDiagnostic(r, line)}<div /></div>;
              // The canvas already captions geometry; skip the duplicate text summary.
              const hasGeometryCard = Boolean(r && r.kind === 'geometry' && isGraphArtifact(r));
              const showPerLineResult = resultPlacement === 'before' && Boolean(r) && !hasGeometryCard;
              const report = renderReport(r);
              const images = printImages ? imagesOnLine(sourceText) : [];
              return (
                <React.Fragment key={line}>
                <div className="print-row print-source-row flex gap-1.5 items-start px-3 py-2 rounded border border-neutral-200 bg-neutral-50/80 cursor-pointer" data-line={line} dir="ltr" onClick={() => onJumpToLine(line)}>
                  {lineNumbers && lineNo}
                  {renderLineDiagnostic(r, line)}
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5" dir="ltr">
                    {showPerLineResult && r && <div className="min-w-0">{renderResult(r)}</div>}
                    <div className="min-w-0 overflow-x-auto">
                      {renderMathematicalSource(r, sourceText)}
                    </div>
                    {renderGraphArtifact(r)}
                  </div>
                </div>
                {report && <div className="print-report" data-line={line}>{report}</div>}
                {images.map(renderImage)}
                </React.Fragment>
              );
            })}
            {printImages && file.assetDataUrl && file.assetMimeType?.startsWith('image/') && renderImage(file)}
            {resultPlacement === 'bottom' && ordinaryResults.length > 0 && (
              <section className="print-results-bottom mt-5 pt-4 border-t border-neutral-300">
                <h2 className="text-[17px] font-semibold mb-3 text-neutral-900">{lang === 'ar' ? 'قائمة النتائج' : 'Results'}</h2>
                <div className="print-results-list flex flex-col gap-2">
                  {ordinaryResults.filter((r) => !(r.kind === 'geometry' && isGraphArtifact(r))).map((r) => (
                    <div key={`bottom-${r.line}`} className="print-result-entry flex items-start gap-2 border-b border-neutral-100 pb-2">
                      {lineNumbers && <span className="w-8 shrink-0 text-[10px] font-mono-code text-neutral-400">L{fd(r.line)}</span>}
                      {renderLineDiagnostic(r, r.line)}
                      <div className="min-w-0 flex-1">{renderResult(r)}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </article>
        )}
      </div>
    </div>
  );
};
