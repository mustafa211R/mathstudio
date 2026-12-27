# v18 — Data Lab equations, matrix export, function hints, list functions, mobile

1. Worksheet: `Y = X + 1`, `y = X[i]^2` are data assignments when X/x is a defined list (previously drawn as a graph of y(x)).
   `X^2` on a list is element-wise; sin/cos/tan/asin/acos/atan/ln/log10/log2 accept lists.
2. Data Lab > Charts: x / y / extra-series fields accept a list name OR an equation (`Y = X[i]^2`, `X + 1`, `sin(X)`, `x^2+1`).
   Engine: src/engine/seriesExpression.ts (zero-based X[i], compiled once, 20,000 points < 1 s).
3. Data Lab > Table: "+ Column" adds a computed column from an equation (table columns and worksheet lists); with no table open it builds one.
4. Data Lab > Image / worksheet matrix: Export matrix — Show in Editor, TXT, Excel, CSV, HTML.
5. Editor: autocomplete inserts `name(param, …)` with Tab placeholders; live signature tooltip highlights the current parameter
   (src/editor/functionDocs.ts — 209 functions, EN/AR). Tooltip: src/editor/signatureHelp.ts.
6. List functions: append push array_add prepend extend insert remove_at remove_value pop shift first last unique reverse
   sort_asc sort_desc index_of count_of slice take drop repeat arange linspace zip (+ contains/len on lists). `add` stays numeric.
7. Fix: `=` inside a text literal (Base64 "aGVsbG8=") is no longer treated as an equation.
8. Mobile: 16px inputs (no iOS zoom), larger touch targets, scrollable Data Lab tabs, panel fits its column, dialogs as sheets,
   completion detail panel hidden on phones, landscape header compaction, safe-area insets.

Tests: npm run validate:series-expression | validate:array-functions | validate:function-docs (+ all earlier ones).
