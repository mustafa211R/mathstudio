# Math Studio implementation status

- [x] Batch 00 — project source audit and shared implementation baseline.
- [x] Batch 00 — corrected unsafe workspace migration behavior and restored localStorage file/settings fallback reads.
- [x] Batch 01 — generated MS learning library, source-backed manifest, all palette-symbol lessons, selected callable function lessons, core/math/geometry/topic lessons, and MS language lessons.
- [x] Batch 01 — additive/idempotent seeding and preservation check for learner edits.
- [x] Batch 01 — parser and catalog coverage scripts.
- [ ] Batch 01 — real `evaluateWorksheet()` execution and full build/lint validation (not executed because dependencies could not be installed in this environment).
- [x] Batch 02 — typed challenge catalog with 30 stable tasks (27 MS, 3 JavaScript locked until Batch 03).
- [x] Batch 02 — in-app Tests tab, challenge selection, hints, current-editor execution, assertion details, retry, progress UI, and command-palette entry.
- [x] Batch 02 — result-based grader, worker isolation, fresh evaluator scope, trusted assertion predicates, and hard timeout.
- [x] Batch 02 — Dexie progress store migration and localStorage fallback mirroring/merge.
- [x] Batch 02 — 30 task files, 2 MS bridge companion files and a reusable MS import helper are additively seeded under the learning-library challenge folders.
- [ ] Batch 02 — evaluator-backed reference submissions, browser Worker/IndexedDB validation, production build and full TypeScript check (not executed because dependencies are unavailable; see `CHALLENGE_VALIDATION_REPORT.md`).
- [x] Batch 03 — `.js`/`.mjs` recognition, CodeMirror JavaScript mode, parser diagnostics, offline completions/snippets, and Explorer icon/language labels.
- [x] Batch 03 — isolated module Worker runner, JS module linking, async/Promise entry points, output/diagnostics, Stop and 8-second timeout.
- [x] Batch 03 — one-way synchronous MS-to-JS bridge with default workspace-direct named-function exposure, optional strict-manifest build policy, relative module resolution, structured value validation, Promise rejection, non-function export diagnostics, and single-invocation replay during evaluator planning.
- [x] Batch 03 follow-up — added a manifest-free Personal Helper example, bridge policy information in English/Arabic, and `npm run validate:direct-js-bridge` for runtime export filtering and Promise rejection checks.
- [x] Bridge regression fix — preserve callable JS namespace member calls during MS normalization, format undefined/null returns safely, and add an `evaluateWorksheet()` regression fixture for `app.add(2, 40)`; execution remains pending dependencies. See `BRIDGE_TO_STRING_ERROR_FIX.md`.
- [x] Batch 03 — JS challenge tasks 23–25 connected to the Worker runtime.
- [ ] Batch 03 — interactive JS debugger (breakpoints, pause/continue, stepping, scope/watch) is not implemented; see `BATCH_03_JAVASCRIPT_RUNTIME.md`.
- [ ] Batch 03 — full browser Worker/evaluator tests, complete type-check, lint and production build not executed because dependencies are unavailable.
- [ ] Batch 04 — integration, regression tests, and final acceptance.

Read `BATCH_00_SOURCE_AUDIT.md`, `BATCH_01_LEARNING_LIBRARY.md`, and `BATCH_02_CHALLENGES.md` for verified findings. The complete specification is at the project root in `math.txt`; staged instruction files are in `batches/`.

**Batch 01 validation:** `parseMathScript()` parsed 503 generated worksheet files with 0 parse failures. The source-backed coverage check passed for the v16 symbol palette, `DATA_FUNCTIONS`, native `math.*` items, Function Reference entries, and Formula Templates; no catalog paths were missing. Actual `evaluateWorksheet()` execution and build/lint remain unverified due unavailable dependencies.

**Batch 02 validation:** 73 TypeScript/TSX files transpiled with zero syntax errors; 30 `.ms` challenge/helper/companion files parsed successfully using the actual `parseMathScript()` function; 30 challenge IDs and file paths are unique; all 30 challenge file paths, both MS bridge companions and the reusable module exist in generated workspace nodes; all 27 MS challenge IDs have validation fixtures; and required English/Arabic translation keys are present. `evaluateWorksheet()` fixtures, browser Worker/IndexedDB, build and full type-check remain unexecuted because `tsx`/`mathjs`/`vite`/React/Dexie dependencies are not installed. See `CHALLENGE_VALIDATION_REPORT.md`.

**Batch 03 validation:** 80 TypeScript/TSX files passed syntax transpilation; after the direct-import sample was added, the materialized workspace contains 536 MS/math files and 12 JS/MJS files, all passing the actual MathScript parser or Node `--check`; the optional strict manifest still contains 4 host-approved modules/5 exports and all 3 JavaScript challenge paths are present; sibling import resolution and workspace traversal rejection passed. The direct sample is intentionally absent from the strict manifest. This is static/source validation only. Browser Worker execution, MathJS evaluator bridge fixtures, full type-check, lint and build remain unverified because dependencies are missing and `npm ci` timed out. The in-app JavaScript debugger is explicitly incomplete. See `BATCH_03_JAVASCRIPT_RUNTIME.md`.


### Direct MS-to-JavaScript workspace imports
- Default policy: `workspace-direct`; any relative in-workspace `.js`/`.mjs` module can expose named synchronous function exports to MS without a manifest entry.
- Optional strict build policy: `VITE_MS_JS_BRIDGE_POLICY=strict-manifest`.
- The bridge remains one-way and synchronous; Promise/thenable returns, unsafe values, remote imports, and workspace path traversal are rejected.

**Workspace-direct bridge error follow-up:** The expression normalizer previously rewrote callable namespace member paths through `tensorGet`; it now preserves function-valued members such as `app.add(...)`. The formatter also handles undefined/null explicitly. An evaluator-level regression fixture asserts the exact reported worksheet produces `answer = 42`; this fixture is added but not executed here because dependencies are not installed. See `BRIDGE_TO_STRING_ERROR_FIX.md`.

- Bridge call fix 3: namespace member calls are bound to private MathJS scope functions; trace formatting no longer coerces arbitrary objects. See `IMPLEMENTATION/BRIDGE_CALL_FIX_3.md`.
