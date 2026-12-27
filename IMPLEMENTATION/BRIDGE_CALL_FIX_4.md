# MS → JS bridge fix 4 — real root cause

Error: `Cannot read properties of undefined (reading 'toString')`

1. `javascriptRuntime.worker.ts` replaced global `Function` with an arrow function (no `prototype`) to block dynamic code.
   `jsModuleRuntime.loadBridgeExports` used `Function.prototype.toString.call(value)` -> `Function.prototype` was undefined in the Worker only
   (Node tests never applied the hardening, so all earlier "fixes" passed tests but failed in the browser).
   Fix: capture `Function.prototype.toString` at module load (`isClassConstructor`).
2. Same replacement also broke mathjs (`isSafeMethod` reads `Function.prototype` at run time): any operator (`+`, `*`) failed inside the Worker.
   Fix: the replacement keeps the native `Function.prototype` (still throws when called/constructed).

Regression: `npm run validate:worker-sandbox-bridge` (applies the same hardening, 26 cases).
