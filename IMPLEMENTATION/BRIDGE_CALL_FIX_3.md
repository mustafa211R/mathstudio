# MS → JavaScript bridge call fix 3

## Correct two-file example

`app.js` must contain JavaScript module code only:

```js
export function add(a, b) {
  return a + b;
}
```

`run.ms` contains the Math Studio import and call:

```ms
import js "./app.js" as app
answer = app.add(2, 40)
```

Expected worksheet result: `answer = 42`.

Do not put the MS `import js` statement inside `app.js`. If `app.js` contains only the MS code, the bridge correctly reports that the module has no named synchronous function exports.

## Code changes

1. The evaluator identifies the null-prototype JavaScript bridge namespace using a private `WeakSet`.
2. Before MathJS parses a call such as `app.add(2, 40)`, the evaluator binds the already validated bridge function to a private, non-enumerable worksheet-scope identifier and rewrites the call to that identifier. This avoids MathJS object-member accessor handling on the restricted namespace Proxy.
3. The binding is created in both planner and execution scopes. The existing bridge replay queue continues to prevent the planner from invoking a side-effecting export twice.
4. Execution-trace formatting now uses the safe scope formatter for arbitrary values instead of `String(value)`. This prevents imported null-prototype namespaces from causing implicit `toString` failures in control-flow traces.
5. The JavaScript starter library now includes a matched `app.js` / `run.ms` pair with the exact two-file example.
6. The direct-bridge validation script checks the example and also checks a bridge call inside an `if` block, where execution-trace formatting is exercised.

## Validation status

- TypeScript/TSX source syntax parsed with the globally available TypeScript parser: passed (80 files, zero parse errors).
- The call-rewrite logic was independently smoke-tested with a null-prototype namespace and returned 42.
- Full `evaluateWorksheet()` integration and browser Worker execution require the project dependencies (`mathjs`, `tsx`, Vite); those dependencies are not installed in this environment, so those runtime checks remain unexecuted here.

## Local checks performed in this build session

- Parsed all 80 TypeScript/TSX files with the installed TypeScript parser: zero syntax diagnostics.
- Parsed the exact MS import/call sample with the project's actual `parseMathScript()` implementation: first statement is `jsImport`, second is the expected worksheet line.
- Executed a focused Node smoke test of the new member-call lowering algorithm using a null-prototype Proxy namespace: `app.add(2, 40)` lowered to a private scope function and returned 42.
- Verified the seeded `app.js` and `run.ms` source examples are distinct and match the documented two-file contract.
- Did not execute the full `evaluateWorksheet()` regression or browser Worker because project runtime dependencies are not installed in this environment.
