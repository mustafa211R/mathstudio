# Math Studio v16 — Batch 00 Source Audit

**Audit target:** supplied `mathStudio_v16_(1).zip` archive  
**Source root:** `mathStoudi/`  
**Scope:** Batch 00 only — baseline verification, implementation plan, and data-preservation prerequisite.  
**Audit date:** 2026-12-20

## Executive result

The supplied ZIP contains the actual project source, not merely a file listing. The extracted project has 168 archive entries and 65 files under `src/`. The source assertions in Batch 00 are substantially accurate. The key confirmed inventory is **13 symbol categories / 160 palette items**, **32 `FUNCTION_REFERENCE` entries**, **2 `FORMULA_TEMPLATES`**, and **98 `DATA_FUNCTIONS` export keys** (including the `loss_curve` alias to `training_trace`).

No lesson library, challenge runner, or JavaScript runtime/editor integration has been implemented in this batch. One narrow persistence safeguard was applied because the existing migration path could delete a user's workspace, directly conflicting with the global requirement to preserve user data.

## Verified architecture and source map

| Area | Source | Verified role / baseline |
|---|---|---|
| App shell and lifecycle | `src/App.tsx` | React app shell; workspace hydration/persistence; active panes/tabs; evaluator calls; commands; dialogs; panels. |
| Shared IDE types | `src/types/ide.ts` | `FileNode` includes id/name/type/parent/content/savedContent/language/updatedAt/styles/lineStyles. `LanguageId` currently has `mathstudio`, `latex`, `csv`, `markdown`, `json`, `plaintext`; no JS/TS. |
| Default workspace | `src/data/defaultWorkspace.ts` | `createDefaultFiles()` seeds exactly one file: `project.ms`. |
| Symbol inventory | `src/data/symbols.ts` | Canonical symbol/formula palette and function reference. Verified inventory below. |
| Evaluator | `src/engine/evaluate.ts` | `evaluateWorksheet()` is synchronous; Math.js is configured with `create(all, ...)`; worksheet scope merges `DATA_FUNCTIONS`; physics constants are registered. |
| MS parser/imports | `src/engine/mathScript.ts` | Parses block-oriented MS statements; resolves only MS/math worksheet files in the workspace. |
| Extended functions | `src/engine/dataFunctions.ts` | `DATA_FUNCTIONS` object exposes 98 keys; `loss_curve` aliases `training_trace`. |
| Math language editor | `src/editor/mathLanguage.ts`, `src/editor/mathAutocomplete.ts` | Existing MS syntax highlighting and completions. |
| Code editor | `src/components/CodeEditorPane.tsx` | CodeMirror language extension switch currently wires Math Studio, JSON, and Markdown; JavaScript extension is not imported or activated. |
| File explorer | `src/components/ExplorerSidebar.tsx` | Existing virtual explorer supports create file/folder, rename, delete, move, duplicate, upload/download, and ZIP export through callbacks. Extend this; do not create another explorer. |
| Persistence | `src/utils/storage.ts` | Dexie/IndexedDB for files, commits, and settings; localStorage fallbacks for files/settings. Batch 00 includes a narrow fix described below. |
| Language/file utilities | `src/utils/fileSystem.ts` | `detectLanguage()` recognizes MS/math, TeX, CSV/TSV, JSON/JSONC, Markdown; JS/TS are not detected. |
| Existing debug helper | `src/components/DebugModal.tsx`, `src/engine/debugHelper.ts` | Explains and offers quick fixes for MS line errors. It is not a JavaScript source debugger. |
| Localization | `src/i18n/en.ts`, `src/i18n/ar.ts` | English and Arabic translation dictionaries already exist; future UI additions must update both. |
| Data Lab | `src/components/DataLabPanel.tsx`, `src/utils/dataTable.ts`, `src/utils/charts.ts` | Existing data table/chart/export and image/matrix-related UI utilities to reuse. |

## Verified symbol/function inventory

### Symbol palette — `src/data/symbols.ts`

The source has 13 categories and 160 palette entries:

1. `powers` — Powers & Roots
2. `operators` — Arithmetic & Equality Operators
3. `grouping` — Grouping & Parentheses
4. `division` — Fractions, Algebra & Complex
5. `calculus` — Calculus
6. `logs-trig` — Logs & Trig
7. `sets` — Sets & Logic
8. `geometry` — Geometry 2D & 3D
9. `matrices` — Matrices & Arrays
10. `physics` — Physics
11. `chemistry` — Chemistry
12. `relations-greek` — Relations & Greek
13. `arabic` — Arabic

`FUNCTION_REFERENCE` contains 32 entries. `FORMULA_TEMPLATES` contains 2 entries. Treat these source arrays as the authoritative inventory in later implementation; do not regenerate an approximate list from prose.

### Extended functions — `src/engine/dataFunctions.ts`

The `DATA_FUNCTIONS` object contains 98 export keys in these groups: ML/AI; statistics; economics; text; cryptography; CSV; BLAKE3/AES-GCM/toy RSA; image/matrix. The object explicitly maps `loss_curve: training_trace`, so the count is 98 names/keys, not 98 distinct underlying function implementations.

## Math Studio evaluator and language baseline

- `evaluateWorksheet(content, options)` is a synchronous exported function.
- The parser's statement union includes `line`, `return`, `break`, `continue`, `if`, `while`, `doWhile`, `for`, `func`, and `import`.
- The evaluator enforces a 10,000-iteration safety limit for loops and captures execution traces.
- Worksheet imports are resolved by `resolveMathImport()` against workspace files whose language/name is Math Studio or `.ms`/`.math`; it is not a JavaScript import resolver.
- Math.js, the current built-in scope, math extensions, symbolic routines, and `DATA_FUNCTIONS` must remain the source of truth for MS execution. Do not create a parallel MS evaluator.
- README documents arrays, matrices, multidimensional tensors, zero-based bracket indexing, one-based sequence subscripts, dictionaries, and trace semantics. Reuse actual evaluator behavior when preparing teaching examples; validate examples later rather than assuming README examples all compile unchanged.

## JavaScript readiness — packages versus working features

The package manifest includes `@codemirror/lang-javascript`, TypeScript, and esbuild. Their presence is dependency readiness only; no end-to-end JavaScript feature is wired up in this source version.

Verified gaps:

- `LanguageId` has no `javascript` or `typescript` value.
- `detectLanguage()` does not recognize `.js`, `.mjs`, `.cjs`, or `.ts`/`.tsx`.
- `getLanguageLabel()` has no JavaScript/TypeScript label.
- `CodeEditorPane.getLanguageExtension()` wires MS, JSON, and Markdown, but not the installed JavaScript CodeMirror extension.
- `App.tsx` routes non-MS files to workspace diagnostics and an empty evaluation summary; it does not call a JavaScript runtime.
- Math autocomplete is MS-oriented; there is no JS completion provider/runtime compiler/debugger connection in this app.
- The MS `import` resolver only loads `.ms`/`.math` workspace modules.
- `DebugModal` is tied to `EvalLineResult` and `diagnoseMathError`; keep it distinct from any future JS debugger.
- No npm test script, test runner configuration, or test/spec files were found in the project source tree.

The first JS bridge should remain a distinct, typed, one-way interface: only explicitly host-exposed named synchronous JS exports callable from MS; no JavaScript-to-MS API/callback. JS source itself can support async/await, but the initial MS bridge must reject Promise/thenable returns with a clear diagnostic because the MS evaluator is synchronous. Network access is denied by default; external packages must be explicitly build-time allowlisted. Do not promise Node.js, filesystem, process, or unrestricted VS Code capabilities in this browser app.

## Important persistence finding and Batch 00 code change

### Original risk

Before this batch, `loadPersistedFiles()` in `src/utils/storage.ts` cleared `db.files` and returned `null` when it encountered an existing workspace without a `project.ms` file and no migration marker. This could erase real user files merely because the workspace did not match the expected starter layout.

The same module wrote a fallback snapshot to `localStorage['mathstudio.files.v1']` when IndexedDB writes failed but did not attempt to read that fallback on startup. `loadPersistedSettings()` also placed its localStorage read inside the same `try` as the IndexedDB read, so an IndexedDB exception skipped the localStorage fallback.

### Applied narrow safeguard

- Removed the destructive workspace-clearing migration behavior. Existing IndexedDB files are now returned as-is even when no `project.ms` exists.
- Added validated restoration of the `mathstudio.files.v1` localStorage fallback when IndexedDB has no records or is unavailable.
- Separated settings fallback loading so `mathstudio.settings.v1` is attempted even when the IndexedDB settings read throws.
- Kept the storage schema and normal Dexie write path unchanged. No existing records are intentionally deleted by load/migration code.

This is a preservation fix, not a new feature implementation. Do not reintroduce the prior destructive migration in later batches. Library seeding must be additive/idempotent and must never overwrite user-created files or user settings.

## Build/runtime metadata and validation status

- Package identity in `package.json`: `react-example`, version `0.0.0`.
- Key declared versions: React/React DOM `^19.0.1`; Vite `^8.3.0`; TypeScript `^7.0.2`; Math.js `^15.3.0`; CodeMirror JavaScript language `^6.2.5`; esbuild `^0.25.0`; Dexie `^4.4.7`; JSZip `^3.10.2`; Three.js `^0.187.0`; KaTeX `^0.19.1`; MathLive `^0.111.4`.
- Scripts: `dev`, `build`, `preview`, `clean`, `lint` (`tsc --noEmit`). There is no `test` script.
- The supplied archive includes `dist/` build output, but that output is not proof that the current TypeScript source compiles.
- `node_modules/` is absent from the supplied archive. `npm ci --ignore-scripts --no-audit --no-fund` was attempted for validation but timed out before installing dependencies; no `npm run lint`, `npm run build`, or test suite could be run. Do not claim the project has been build-verified after this batch.
- ZIP integrity and source presence are verified separately when the deliverable archive is packaged.

## Batch 00 closeout and next implementation order

**Batch 00 complete:** source baseline inspected; actual inventories recorded; JavaScript readiness gaps and the synchronous bridge boundary documented; false `readSimple()` report checked; destructive persistence behavior removed and fallback reads restored; implementation files packaged with the project.

**Not implemented yet:**

- Batch 01: executable MS lesson/example library organized in virtual folders.
- Batch 02: in-app result-based challenge/test runner and graded exercises.
- Batch 03: JavaScript file types, CodeMirror language support, runtime/build pipeline, diagnostics/debugger, and one-way MS bridge.
- Batch 04: end-to-end integration, translations, migration/seeding tests, regression tests, build/lint, and acceptance verification.

Keep one project workspace across batches. At the start of each future batch, inspect the current working tree and retain completed changes. Run dependency installation and validations in the target environment; report failures honestly.
