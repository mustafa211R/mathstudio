# Batch 02 — Result-based challenges and tests

## Scope delivered

Batch 02 adds the first interactive challenge runner to the existing Math Studio workbench. It uses the existing `evaluateWorksheet()` implementation and does not create a second evaluator.

### In-app experience

- Added a `Tests` tab to the existing BottomPanel; all existing tabs remain available.
- Added the `view.tests` command-palette action.
- The Challenges panel lists all challenges by progression folder, displays localized English/Arabic prompts, topic, difficulty, hints, progress, execution state, and individual assertion outcomes.
- Selecting an MS challenge opens its normal workspace `.ms` file. The grader only runs when that challenge worksheet is the active editor file, and it reads the current editor contents.
- Running tests does not replace or reset the learner's editor buffer. Re-running is the retry flow.
- The seven category labels are localized in Arabic; the challenge prompts, instructions, hints, button labels, assertion labels and status strings have English/Arabic text.

### Challenge catalog

`src/data/challenges.ts` defines 30 stable task IDs:

- 27 executable Math Studio challenges.
- 3 JavaScript challenges with the requested stable IDs (`js-bridge-sync-basic`, `js-bridge-allowed-package`, `js-async-promises`). They are visible but intentionally locked until Batch 03 delivers the JavaScript runtime and one-way bridge.
- 30 task files are seeded under `Learning Library/13 - Challenges and Tests/`: 27 `.ms` tasks and 3 `.js` tasks. Two extra `.ms` companion worksheets are created for the synchronous bridge tasks, along with the reusable `Reusable Module.ms` helper.
- `mergeChallengeFiles()` adds missing challenge files without overwriting existing learner files and is idempotent by workspace path.

The challenges cover variable/expression output, multi-input functions, a 3×5 matrix, list type/length, conditions, loops, unit/magnitude physics, sigmoid, list transforms, 3D tensor shape/indexing, filtering/counting, statistics, kinematics, imports, quoted Arabic CSV, 2D matrix filtering, deterministic train/test split, confusion-matrix orientation, regression, image-matrix processing, Base64 round-trip, dictionaries, ideal-gas formula, NPV, normalization, invalid-domain errors, and the three deferred JavaScript tasks.

### Result grader

`src/engine/challengeRunner.ts` implements trusted application-owned assertions:

- `deepEqual` with canonical object-key ordering;
- `approxEqual` with default `absTol = 1e-9` and `relTol = 1e-7`;
- `type`, `length`, `shape`, `rectangular`, `rank`, `keys`, and `contains`;
- named, application-authored `predicate` checks;
- `errorExpected` for a required runtime error.

Math.js matrices, typed arrays and unit values are normalized safely for comparison. The grader compares actual values and shapes from `WorksheetEvalSummary.scope`; it does not search source text or grade the method used. Required public function names are checked only on tasks that state them, and the grader calls the evaluated worksheet function with application-owned input cases.

Every call to `runChallenge()` invokes `evaluateWorksheet()` with a fresh scope (`initialScope` is not reused). A new Web Worker executes each attempt and the UI terminates it after an 8-second hard time limit. Errors are collected from evaluator diagnostics and error result rows. JavaScript challenges return a locked state in this batch and cannot accidentally pass.

### Persistence and preservation

- Dexie database version 2 adds a separate `challengeProgress` table keyed by stable task ID; existing file, commit and settings tables are retained.
- Progress records store only pass state, assertion counts, attempts and timestamp; candidate source and secrets are not stored.
- The localStorage progress mirror is merged with IndexedDB records so attempts made during an IndexedDB outage are not discarded when IndexedDB becomes available again.
- Batch 00 storage safeguards and Batch 01 learning-library files are preserved.

## Source files changed or added

- `src/data/challenges.ts`
- `src/engine/challengeRunner.ts`
- `src/workers/challengeEvaluation.worker.ts`
- `src/components/ChallengesPanel.tsx`
- `src/components/BottomPanel.tsx`
- `src/App.tsx`
- `src/types/ide.ts`
- `src/utils/storage.ts`
- `src/i18n/en.ts`
- `src/i18n/ar.ts`
- `scripts/validate-challenges.ts`
- `package.json` (`validate:challenges` script)

## Validation status

See `CHALLENGE_VALIDATION_REPORT.md`. Source transpilation, MS parser, challenge manifest uniqueness, challenge/companion-file coverage, reference-fixture inventory and English/Arabic translation-key checks ran successfully. Full `evaluateWorksheet()` fixture execution and production build/type-check remain NOT EXECUTED because dependencies are not installed in this environment (`tsx`, `mathjs`, `vite`, React and Dexie are unavailable). The command `npm run validate:challenges` was attempted and stopped with `tsx: not found`. An offline dependency installation attempt could not retrieve an uncached package; no `node_modules` directory was left in the archive.
