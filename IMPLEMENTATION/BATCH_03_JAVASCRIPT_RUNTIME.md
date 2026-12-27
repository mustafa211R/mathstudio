# Batch 03 — JavaScript IDE, runtime, and one-way MS bridge

## Implemented in this batch

- `.js` and `.mjs` are recognized as JavaScript in `LanguageId`, file detection, language labels, Explorer icons, and CodeMirror mode. TypeScript and JSX are not claimed.
- CodeMirror uses `@codemirror/lang-javascript`, parser-based syntax diagnostics, bracket matching/auto-close, folding, history, indentation, search keymaps, and JavaScript-specific offline completion/snippets. Suggestions include standard globals, workspace declarations/import paths, and language snippets. Math Studio completion and Math Tree/debug tools remain confined to MS files.
- JavaScript starter files are additively seeded under `Learning Library/12 - JavaScript Programming/`. Seeding is idempotent and does not overwrite learner files. Existing `.js`/`.mjs` files from older workspaces have their language metadata upgraded to JavaScript without changing IDs, content, saved content, timestamps, or parent relationships.
- JavaScript runs in a fresh dedicated module Worker. Opening a file does not execute it. The Run action executes its module; exported `main()` or `default()` is awaited where provided. Stop and the host's 8-second timeout terminate the Worker.
- The browser's native ECMAScript engine performs JIT execution. This is not Node.js and does not provide filesystem, process, child-process, or operating-system APIs. No separate native JS compiler is claimed.
- Static relative `.js`/`.mjs` workspace imports are linked to disposable Blob module URLs. Explicit `.js` and `.mjs` paths and extensionless relative paths are supported; `.js` is preferred when both extension candidates exist. Circular imports, workspace path traversal, missing modules, dynamic `import()`, unapproved bare packages, module-count overflow, and source-size overflow are rejected.
- Dynamic import detection also scans executable `${...}` template-literal expressions. Object/class methods named `import()` are not mistaken for dynamic imports.
- The Worker blocks common network APIs (`fetch`, WebSocket/WebSocketStream, WebTransport, XMLHttpRequest, EventSource, WebRTC peer connections, and `importScripts`). It also disables `eval`/Function-based dynamic code generation. Worker transport and storage APIs are shadowed on the worker global and prototype chain where browser descriptors permit it, and worker message event-handler properties are disabled. These controls are defense-in-depth for the browser Worker; deployment CSP and browser-specific verification are still recommended before treating the sandbox as a hardened multi-tenant security boundary.
- `mathjs` is the only third-party package in the v1 build-time allowlist. No learner-supplied remote package URL is downloaded. The package is made available through a host-owned module wrapper.
- Standalone JavaScript supports native Promise/async functions and awaits the exported `main()`/`default()` entry point. The JS-only async challenge calls and awaits its named export directly.
- MS uses `import js "./module.js" as tools`. By default, workspace-direct policy exposes named synchronous function exports from any relative `.js`/`.mjs` file inside the active workspace; no per-file manifest edit is required. Published/classroom builds can set `VITE_MS_JS_BRIDGE_POLICY=strict-manifest` to require the host-owned `src/data/javascriptBridgeManifest.ts` allowlist. `ms-js-bridge.json` remains informational only. JS modules cannot expose capabilities by editing that file.
- MS and bridge-enabled JS execution run inside the same disposable Worker realm. A postMessage bridge would not be synchronous and would block the UI if made synchronous. The Worker returns only completed data/results to React.
- The synchronous bridge validates arguments and return values. It supports primitive values, arrays, plain objects, typed arrays, and Math.js matrices normalized to arrays. It rejects cycles, functions, symbols, BigInt, arbitrary class instances, and unit objects. Promise/thenable returns produce: `Async JavaScript exports are not supported by the v1 MS bridge. Use a synchronous exported function.`
- The MS evaluator's planning pass evaluates simple lines to prepare loop/branch expansion. Bridge invocation results/errors are queued and replayed during final evaluation, preventing a synchronous JS export with side effects from being invoked twice for the same planned worksheet line.
- JavaScript runtime exceptions are returned to Problems/Output with source file mapping and best-effort line/column information from browser Blob-module stack locations. CodeMirror parser syntax diagnostics are separate from runtime errors.
- Challenge tasks 23 and 24 execute their companion MS worksheets against the selected JS modules under the configured workspace-direct or strict-manifest policy. Task 25 awaits JavaScript async/Promise behavior without requiring async MS interop.

## Intentionally not complete / runtime boundary

The requested interactive JavaScript debugger is **not implemented**. This batch provides Run, Stop/timeout, parser diagnostics, runtime errors, and best-effort stack locations only. It does not provide deterministic source breakpoints, Pause/Continue, Step Over/Into/Out, call-stack/local-scope inspection, or watch expressions. The existing Math Studio `DebugModal` remains an MS error explainer and is not relabeled as a JS debugger. A genuine debugger requires a dedicated instrumented runtime protocol or a runtime exposing debugger hooks; this work does not simulate one with a console dialog.

There is no full JavaScript language server/type service, TypeScript support, JSX compilation, automatic code formatter, or generated source maps. Completion is an offline fallback based on language keywords, editor/workspace symbols, import paths, snippets, and a curated set of standard globals. Module error locations use best-effort Blob URL stack mapping rather than full source maps.

The Worker has a hard 8-second host timeout and can be terminated. This limits CPU-bound infinite loops but is not a strict memory quota; extremely large allocations remain subject to browser Worker/process limits.

## Files added or changed

- `src/types/ide.ts`
- `src/utils/fileSystem.ts`
- `src/components/CodeEditorPane.tsx`
- `src/components/FileIcon.tsx`
- `src/editor/javascriptAutocomplete.ts`
- `src/editor/mathEquationView.ts`
- `src/editor/mathLanguage.ts`
- `src/data/javascriptWorkspace.ts`
- `src/data/javascriptBridgeManifest.ts` (optional strict-manifest policy)
- `src/engine/mathScript.ts`
- `src/engine/evaluate.ts`
- `src/workers/jsModuleRuntime.ts`
- `src/workers/javascriptRuntime.worker.ts`
- `src/components/RunSidebar.tsx`
- `src/i18n/en.ts` and `src/i18n/ar.ts`
- `src/components/ChallengesPanel.tsx`
- `src/App.tsx`
- `scripts/validate-javascript-runtime.ts`
- `scripts/validate-direct-js-bridge.ts`
- `package.json`
- `.env.example`
- `README.md`
- `IMPLEMENTATION/STATUS.md`
- `IMPLEMENTATION/BATCH_03_JAVASCRIPT_RUNTIME.md`

## Validation performed in this environment

- 80 TypeScript/TSX files passed global TypeScript syntax transpilation with zero syntax errors. This is not a full type-check.
- The combined generated workspace contains 644 nodes (549 files), including 536 `.ms`/`.math` files and 12 `.js`/`.mjs` files. All 536 worksheets passed the actual `parseMathScript()` parser; all 12 JS/MJS files passed Node `--check`.
- The optional strict manifest fixture contains 4 host-approved JS module paths and 5 named bridge exports. The direct-import `Personal Helper.js` sample is deliberately absent from this list.
- All 3 JavaScript challenge definitions have corresponding candidate files.
- Relative JS import resolution passed for a sibling module; absolute paths, remote URLs, and a root-escaping traversal attempt were rejected.
- A Node smoke test exercised the actual `JavaScriptWorkspaceRuntime` loader using data-URL module URLs in place of browser Blob URLs. Direct `add`, `multiply`, and a class-wrapper function returned 42, 42, and 81; class/constant exports were classified as non-callable; Promise-returning exports were rejected with the v1 diagnostic; and a value-only module produced a clear no-callable-export error. This is a module-loader smoke test, not a browser Worker or full evaluator test.
- The direct MS import sample was parsed with the actual MathScript parser, preserving the quoted filename with spaces and its alias.
- The source seeding validator used no-op stubs only for the two noble crypto imports while materializing the lesson catalog; no cryptographic functions were executed.
- `package.json` parses as valid JSON.

Not executed: actual browser Worker behavior, full `evaluateWorksheet()` + Math.js end-to-end fixtures, IndexedDB interaction, complete TypeScript type-check, lint, and production build. `node_modules` is absent in this working environment; `npm ci` previously timed out. A global `tsc --noEmit` stops at missing `vite/client` type definitions. Do not mark these checks as passed until they run in a dependency-complete browser/project environment.

After installing the lockfile dependencies, run `npm run validate:javascript-runtime` and `npm run validate:direct-js-bridge`, then run the lint/build commands and test the Worker and bridge in supported browsers.

## Direct workspace imports update

- Default bridge policy is `workspace-direct`; a newly created `.js`/`.mjs` file can be called from an `.ms` worksheet using `import js "./file.js" as alias` without adding it to a manifest.
- Only named synchronous function exports are exposed. Default exports, constants, and ES classes are not exposed as callable bridge functions; use a named wrapper function for class methods.
- Promise/thenable results are rejected by the synchronous v1 bridge.
- Relative workspace paths are resolved from the importing worksheet and cannot traverse above the workspace root. JS internal imports remain constrained to relative workspace modules or build-time allowlisted packages.
- Strict published mode is selected at build time with `VITE_MS_JS_BRIDGE_POLICY=strict-manifest`; it requires entries in the compiled host-owned `javascriptBridgeManifest.ts`. Editing the workspace JSON does not grant access.
- The personal helper starter file is deliberately absent from the strict manifest and demonstrates default direct mode.


### Direct-bridge follow-up validation

- The final source tree contains 80 TypeScript/TSX files, all passing syntax transpilation.
- The combined generated workspace contains 644 nodes, 536 `.ms`/`.math` files, and 12 `.js`/`.mjs` files. All 536 worksheets passed the actual `parseMathScript()` parser; all 12 JavaScript files passed Node `--check`.
- To materialize the full catalog in this dependency-limited environment, no-op stubs were used only for the two imported crypto package entry points while loading the catalog definitions; no crypto function was executed by this validation.
- The actual MathScript parser accepted the new `import js "./Personal Helper.js" as helper` sample with its filename spaces and alias intact.
- The actual workspace path resolver found the sibling JS file and rejected absolute paths, remote URLs, and a `../../../outside.js` traversal attempt.
- The newly seeded JS example was deliberately confirmed absent from `MS_VISIBLE_JAVASCRIPT_EXPORTS`; the actual `JavaScriptWorkspaceRuntime` loader exposed only its named synchronous functions, wrapped class methods returned expected values, and the async/value-only cases produced the expected diagnostics.
- Browser Worker execution and the real MathJS-backed evaluateWorksheet bridge remain unverified in this environment because project dependencies are not installed.
