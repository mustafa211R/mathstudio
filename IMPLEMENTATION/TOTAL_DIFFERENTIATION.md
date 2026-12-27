# Total Differentiation in MS

The Advanced Mathematics total-differentiation workflow is now invoked from the MS worksheet. It is not a separate calculator form: the worksheet keeps the original expressions assigned to variables, and the MS function uses those definitions to build a symbolic chain-rule report.

## Syntax

The positional form is:

```ms
sol = total_derivative(f, [x, y, z], t)
```

The named-parameter form is:

```ms
sol = total_derivative(
  function=f,
  variables=[x, y, z],
  differentiate_with_respect_to=t
)
```

The optional `at` parameter selects a point explicitly. When omitted, MS uses the current value of the independent variable if it has been assigned:

```ms
sol = total_derivative(function=f, variables=[x, y, z], differentiate_with_respect_to=t, at=0)
```

The `variables` argument is a list of names whose definitions have already been written in the worksheet. An inline definition is also accepted in the list, for example `[x=sin(t), y=exp(t)]`. The dependency list is dynamic and is not limited to a fixed number of parameters.

## Worked example

```ms
t = 0
x = 3*t^2
y = sin(t)
z = exp(2^t)
f = x^2 + 4y*ln(z)
sol = total_derivative(f, [x, y, z], t)
json(sol)
```

For

\[
f=x^2+4y\ln(z),\quad x=3t^2,\quad y=\sin(t),\quad z=e^{2^t},
\]

the chain rule gives

\[
\frac{df}{dt}
=2x\frac{dx}{dt}+4\ln(z)\frac{dy}{dt}+\frac{4y}{z}\frac{dz}{dt}
=36t^3+4\,2^t\cos(t)+4\,2^t\ln(2)\sin(t).
\]

At `t = 0`, the numerical result is **4**. (`z(0) = e`, not 1.)

## What `json()` displays

`total_derivative()` places a serializable object in `sol`. Its fields include:

- The original expression and independent variable.
- Each dependent variable's original and expanded definition.
- Its partial derivative, derivative with respect to the independent variable, and chain-rule contribution.
- The assembled chain-rule expression and optional point evaluation/substitutions.
- A hierarchical `trace_tree` and localized derivation steps.

`json(sol)` recognizes this report and sends it to the Results/Steps interface as mathematical notation. It does not print a raw JSON string. The trace expands from the overall chain rule to each variable's contribution, then to that variable's partial derivative and dependency rate. The `sol` object remains in the MS scope, so later worksheet expressions can inspect its fields.

For another structured object, `json(value)` shows a field-by-field readable view. It still avoids dumping the raw JSON serialization.

## Natural logarithm support

The MS spelling `ln(expression)` is accepted by the total-derivative engine. At the MathJS boundary it is normalized to MathJS's natural-log function, then the report and displayed TeX retain the MS `ln` spelling. This is local to the Advanced Mathematics engine; it does not rewrite `log10(...)` or `log2(...)`.

## Insert the in-depth solution into the worksheet

Open the lightbulb on a result. Enable **Insert In-depth Solution and Details**, then choose **Insert into Editor**. The setting is also available in Settings and the Workbench Features sidebar, and it is saved with the editor preferences.

- Explanations, titles, and instructional prose are inserted as MS `//` comments.
- Derivation formulas are converted from displayed LaTeX into ordinary editable MS expression lines.
- Nested sub-steps are included, not only the top-level steps.
- The whole block is inserted as plain worksheet text at the current editor cursor; it does not open the visual formula editor or execute the inserted lines automatically.

## Exercises

1. **Polynomial and exponential:** Define `x = t^2 + 1`, `y = exp(t)`, and `f = x^2*y`. Find `df/dt` and evaluate it at `t = 0`. Check that the result is 1.
2. **Logarithm and trigonometry:** Define `x = 1 + t^2`, `z = cos(t)`, and `f = ln(x) + z^2`. Derive `df/dt` and evaluate at `t = pi/4`.
3. **Three dependent variables:** Define `a = sin(t)`, `b = exp(t)`, `c = 1 + t^2`, and `f = a^2*b + ln(c)`. Use the named-parameter form and compare the point result at `t = 0.5` with a numerical approximation.

## Practical challenge: changing cone volume

A cone has radius `r = 2t + 1` and height `h = t^2 + 3`. Its volume is

\[
V=\frac{\pi r^2h}{3}.
\]

Encode `r` and `h` as dependent variables, use `V` as the outer function, and evaluate the total rate of change at `t = 2`. The expected result is \(80\pi\) cubic-units per unit of time.

## Verification

Run:

```bash
npm run test:advanced-math
npm run lint
npm run build
```

The automated test suite checks the exact MS worksheet example in both named and positional forms, including `ln(...)`. It also compares three more demanding symbolic derivatives—including nested dependencies and an explicit independent-variable term—against central finite-difference estimates, checks that circular dependency definitions are rejected, and checks that solution insertion separates comments from mathematical formula lines.

## Scope of this increment

This increment implements total differentiation and a general human-readable `json()` result view. File-backed functions (`file=...`) and file export switches (`export=true/false`) are not needed by this topic and are not introduced by this increment; they should be added with the corresponding future function that consumes those files or arrays.

## Delivery validation note

The modified TypeScript/TSX files passed a TypeScript transpilation syntax check. The solution-insertion formatter also passed a focused Node runtime check. The full MathJS test suite, TypeScript project check, and production build were **not executed in this environment** because dependency installation (`npm ci`) did not complete before the environment timeout. Run the commands above after installing dependencies locally to complete full runtime and build validation.
