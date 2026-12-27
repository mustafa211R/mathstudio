# Workspace-direct bridge `toString` runtime error — confirmed step-formatting fix

## User-reported behavior

The JS runner listed `add` as an export and the MS Worker reported that it evaluated the worksheet, but the worksheet still emitted `Cannot read properties of undefined (reading 'toString')`. The earlier fix preserved callable member syntax but did not address all post-evaluation formatting paths.

## Root cause fixed in this revision

`buildGenericSteps()` collects identifiers used by an expression. For `answer = app.add(2, 40)`, the alias `app` is a value in the worksheet scope and was included in the substitution summary. The step builder attempted implicit string coercion on arbitrary scope objects. Bridge namespaces deliberately use a null-prototype Proxy, so they do not inherit `toString` or other ambient object methods. Converting that namespace as though it were a normal object can throw during explanatory-step generation, after the expression value itself has already been computed.

## Changes

- Added `formatStepScopeValue()` to format primitives, functions, arrays, and known Math Studio values without implicit coercion of arbitrary objects. Null-prototype namespaces and unknown objects display as `[Object]`.
- Added `buildGenericStepsSafely()`. Step explanations are supplementary metadata; a formatting failure now omits the explanation rather than converting a successful calculation into an error.
- Routed all three evaluator call sites (assignment, sequence assignment, and bare expression) through the safe step builder.
- Expanded `scripts/validate-direct-js-bridge.ts` with a null-prototype Proxy formatter regression and the exact end-to-end evaluator case. It now checks the worksheet scope (`answer === 42`), visible line result (`status === ok`, text `42`), absence of error diagnostics, and generated substitution detail (`app = [Object]`).

## Exact reproduction

`app.js`:

```js
export function add(a, b) {
  return a + b;
}
```

`abb.ms`:

```ms
import js "./app.js" as app
answer = app.add(2, 40)
```

Expected: line 2 is a successful visible result of `42`, no `.toString()` error appears, and step generation cannot invalidate the computation.

## Validation status

The expanded regression is included in `scripts/validate-direct-js-bridge.ts` and can be run with `npm run validate:direct-js-bridge`. TypeScript syntax transpilation and source assertions can be checked without dependencies. The actual MathJS-backed test and browser Worker behavior are not claimed as executed in this packaging environment because `mathjs` and `tsx` are not installed.
