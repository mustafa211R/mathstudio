# Math Studio v16 — Batch 01: MS Learning Library

**Target:** `mathStudio_v16_batch00_modified.zip`  
**Scope:** Build the folder/catalog/per-function/per-symbol Math Studio worksheet library.  
**Status:** Implemented; source-parser and catalog/preservation checks passed. Real evaluator execution is pending dependency installation.

## What was added

### Workspace and catalog

- Added `src/data/learningCatalog.ts` as the single machine-readable manifest and generator for the library.
- Catalog items include a stable ID, category/folder ID, item kind, canonical name, aliases, source location, signature/argument text where applicable, example path, related exercise IDs, support status, and English/Arabic title fields.
- Palette symbols, Function Reference entries, Formula Templates, and `DATA_FUNCTIONS` entries are imported from their existing source definitions instead of re-copying their inventories.
- The catalog includes intentionally exposed native `math.*` properties and evaluator aliases; the coverage check compares it to the current JavaScript `Math` property list.
- `createDefaultFiles()` seeds the library into a first-run workspace.
- `App.tsx` merges newly generated library files into an existing workspace without overwriting existing files or lesson edits. Path-aware merging also handles old workspace nodes with different IDs.
- The proposed JavaScript and challenge folder trees are present as explicitly reserved placeholder folders/readmes. No JavaScript runtime or challenge grader is claimed in Batch 01.

### Generated library coverage

| Area | Coverage |
|---|---:|
| Source symbol palette | 13 categories / 160 dedicated symbol lessons |
| `DATA_FUNCTIONS` | 98 export keys / 98 dedicated lessons |
| Core Math/evaluator functions | 77 dedicated lessons |
| Geometry commands | 19 dedicated lessons |
| Symbolic helper commands | 7 dedicated lessons |
| Worksheet constants | 11 dedicated lessons |
| Native `math.*` members and evaluator aliases | 45 dedicated lessons |
| Domain/topic lessons | 15 (physics, chemistry, Arabic/Unicode, CSV, and UI-helper counterparts) |
| MS language-feature lessons | 14 |
| Reusable imported MS module | 1 (`Modules/geometry.ms`) |
| Existing Function Reference entries | 32 dedicated reference lessons |
| Existing Formula Templates | 2 dedicated lessons |
| **Manifest entries** | **490** |

The generated virtual workspace currently contains **95 folders and 503 `.ms` files**. The file count includes two reserved root readmes plus the JavaScript/challenge subfolder readmes; the 490 manifest entries are the lesson/catalog items. A separate imported geometry module is included as a reusable module lesson.

### Content and accuracy decisions

- The `sigmoid.ms` lesson includes the built-in vector example and a scalar MS `func sigmoidFromScratch(x)` implementation.
- Notation-only or partially supported palette entries are identified as such; lesson files show palette meaning/insertion text and avoid inventing evaluator support.
- Trigonometric lesson notes distinguish the editor's DEG/RAD/GRAD angle mode from native `math.*` methods, which use radians.
- Matrix/tensor lessons preserve dimensions and explain zero-based bracket indexing versus one-based sequence subscripts.
- Statistics, economics, chemistry, physics, geometry, image/matrix, text/CSV, and crypto lessons include source-grounded conventions or limitation notes where verified.
- Classical ciphers, toy RSA, and the worksheet AES-GCM example are labelled educational-only. Worksheet AES demonstration nonce/key derivation is described as implemented, not as production security.
- The camelCase UI helpers `parseCsv` and `toCsv` are documented as UI-only and are paired with the actual worksheet-facing `parse_csv` / `to_csv` names; they are not falsely exposed as MS globals.
- `sqrt(-1)` is described as a complex-number result under Math.js rather than incorrectly described as necessarily invalid.

## Validation performed

| Check | Result |
|---|---|
| TypeScript source transpilation for changed `.ts` files | PASS — 0 syntax diagnostics |
| `package.json` parse | PASS |
| `parseMathScript()` over generated worksheet files | PASS — 503/503 parsed, 0 parse failures |
| Source-backed inventory/coverage check | PASS — 160 symbols, 98 data-function exports, 32 reference entries, 2 formula templates, 45 native Math properties/aliases; no missing catalog paths |
| Duplicate catalog IDs/paths | PASS — none |
| Additive workspace merge preserves an edited existing lesson | PASS |
| Repeated merge is idempotent | PASS |
| `evaluateWorksheet()` execution | **NOT EXECUTED** — dependencies unavailable; see `LEARNING_VALIDATION_REPORT.md` |
| Full `npm run lint` / `npm run build` | **NOT EXECUTED** — dependency installation timed out |

The source-parser check exercises the actual `parseMathScript()` implementation. The source-backed catalog check reads actual source inventory keys; its temporary harness stubs function bodies only for catalog construction. Neither check is represented as running the worksheet evaluator.

## Files changed or added

- `src/data/learningCatalog.ts` — catalog types, source-backed inventories, lesson contents, folder generation, coverage metrics, additive merge.
- `src/data/defaultWorkspace.ts` — first-run library seeding.
- `scripts/check-learning-coverage.ts` — catalog completeness, exact Math namespace, duplicate-path, and merge-preservation checks.
- `scripts/check-learning-parser.ts` — batch parse check for generated `.ms` files.
- `scripts/validate-learning-worksheets.ts` — real `evaluateWorksheet()` runner that logs each error/unresolved line and observed variable values when dependencies are installed.
- `package.json` — scripts: `check:learning-coverage`, `check:learning-syntax`, `validate:learning-worksheets`.
- `IMPLEMENTATION/LEARNING_VALIDATION_REPORT.md` — evaluator execution status.

## Commands to run in a dependency-installed environment

```bash
npm ci
npm run check:learning-coverage
npm run check:learning-syntax
npm run validate:learning-worksheets
npm run lint
npm run build
```

Batches 02–04 remain outstanding. This batch does not implement a result-based challenge runner or JavaScript IDE/runtime/bridge.
