# Zodac phase 6: proof gaps and misleading messages

From the brief `roadmap/prep/phase-6-proof-gaps-and-messages.md`.

## Summary

The first outside trial found ordinary code that compiles and does not prove, and messages that name the wrong cause. This plan closes both.

The proof changes and the new diagnostic are finished: they were written and tested at plan time and lie in `roadmap/zodac-phase-6-proof-gaps.before-run.patch`. The main session applies them before the run. The run then changes `verify`.

They cannot be steps of the run. They change what `zodac.lock` hashes, so `pnpm test` and `verify` fail until `zodac compile` has run, and the agents of a run cannot run it. Phase 5 did the same.

The highest decision class is **Migrate**, for decisions 1 to 3. The developer settled them in the brief.

### Current State

- Five common patterns compile and do not prove. Of 56 invented functions around them, 15 prove.
- One failed proof makes every function of its module "unproven" (`packages/cli/src/verify.ts:74`).
- Generated definitions that do not build are reported as unproven functions, with exit 1. With `mustProve: false` that is only a warning.
- `k.kind === 'a' && b` is rejected as an unsupported operator (S112) and as a string (S115).

### Target State

- All 56 functions prove. The two limits that remain are documented with a workaround.
- Every function has its own result. A function that calls an unproven one says which.
- Definitions that do not build give "not checked" and exit 2, and Lean's first error is the last thing printed.
- The tag comparison has a code of its own, S135, that says what to write instead.

## Architecture Overview

```
verify: lake build <every M.Equiv>
  all built ───────────────────────────────► check-statements, as today
  not all ─► lake build <every M>
               M did not build ────────────► "not checked", exit 2
               M built, M.Equiv did not ───► temporary directory:
                                               links to the project's built modules
                                               a copy of each failed M/Equiv.lean, failed proofs replaced by `sorry`
                                             lean ─► check-statements ─► one verdict per function
```

- **The copy lives in a temporary directory** and is compiled with `lean` directly. Lake never sees it, so nothing in the project's build output changes and the module never counts as built.
- **The statement checker is unchanged.** It already rejects a function whose proof rests on `sorryAx`, also through a call and through an import.
- **"depends on unproven X"** comes from the call graph of the ASTs, where X is the function whose own proof failed.
- **The tactic** gets a second attempt that runs only where the present one leaves a goal open. It splits a value where the goal reads one of its fields, and gives a fold that starts from `[]` or `null` its type.
- **The renderer** no longer splits a parameter that is passed whole to another function.

## What was checked at plan time

- With the patch, on a fresh clone: the whole Lean build, every test, lint, types, format and banned words pass, and `verify` exits 0 with all 36 approvals valid. No committed generated file changes, only the `zodac` line of `zodac.lock`.
- The 56 functions agree with Node on 200 inputs each.
- The placeholder copy, on a module with a failed proof, a caller, a caller of that caller and a sound function, and a second module that imports it: the three dependent functions and the importing caller were rejected with `unapproved axioms: sorryAx`, and the two sound functions were proven. It took about 1 second per module.
- When `Acceptance.Base` did not build, Lake's log ended with `Some required targets logged failures:` and `- Acceptance.Base`, also when only the importing module was asked for.

## Implementation Plan

### Step s1: Judge a module with a failed proof from a copy ✅ COMPLETED (2026-12-25)

The result must never be stronger than the checker's, so this step only turns "nothing is known" into the checker's own answer.

```yaml step
id: s1
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  Lean writes no output for a file with an error, so one failed proof in a generated <M>/Equiv.lean hides the results of every other function in M. Build the part that gets them: it compiles a copy in which the failed proofs are replaced by `sorry`, lets the unchanged statement checker judge that copy, and names the function to blame. verify does not call it yet; step s2 does.

  1. packages/cli/src/statements.ts (new). Move these out of packages/cli/src/verify.ts without changing them, and export them: class CheckError, type Target ({ module, ast }), isVerdict (stays private), parseVerdicts, brokenProofs. verify.ts imports them from there. This avoids an import cycle.

  2. packages/cli/src/lock.ts: export
       export type Calls = (key: string) => readonly string[]
       export function functionCalls(asts: ReadonlyMap<string, AstModule>): Calls
     For "<Module>.<function>" it returns the keys of the functions its body calls or uses as a value, imported ones under their own module, without itself. Use the existing resolver and exprNames, and let astHashes use the same code for its callees if that stays simple. No hash may change.

  3. packages/cli/src/placeholder.ts (new):
       export async function recheck(lean: string, failed: readonly Target[], asts: ReadonlyMap<string, AstModule>): Promise<ReadonlyMap<string, readonly Verdict[]>>
     `failed` holds modules whose definitions build and whose equivalence files do not, in config order, so an imported module comes before the ones that import it. The result has an entry for each module that could be judged; a module that could not be is left out, and the caller falls back to what it reports today.

     a. Make a temporary directory T (mkdtemp in os.tmpdir(), prefix 'zodac-placeholder-') and remove it in a finally. Never write inside `lean`.
     b. Lean takes a module from the first directory of LEAN_PATH that has the module's top-level name, so T must hold everything under that name. For each distinct first component R of the failed modules, link (symlink) R.olean, if it exists, and every *.olean below R/ from <lean>/.lake/build/lib/lean into the same place in T. Leave out the <M>/Equiv.olean of every failed module, also when it exists: Lake removes the output of the module that failed, but an importing module keeps the one of an earlier build. Decide by the list, never by whether the file is there.
     c. For each failed module in order, write its committed Equiv.lean to T/<M path>/Equiv.lean and compile it there:
          lean --json --root=T -o T/<M path>/Equiv.olean T/<M path>/Equiv.lean
        with cwd `lean` (its lean-toolchain picks the version) and LEAN_PATH = T, then toolProject(lean).leanPath from '@zodac/properties/lean-project'. Without --root Lean refuses a file outside the current directory. With --json Lean prints one JSON object per line on stdout; an error has severity "error", pos.line (1-based) and data (the message).
        Exit 0: compiled. Otherwise replace the proof of every theorem an error lies in, and compile again. The theorem is the last line starting with 'theorem ' at or above the error's line. Its statement ends at the first line from there on that ends in ' := by' or ' :='. Its proof is the lines after that up to the next empty line. Replace the first proof line with '  sorry' and the others with empty lines, so later errors keep their line numbers.
        Give the module up, leaving it out of the result, when an error lies in no theorem, when the theorem has its proof on the statement's own line, when the theorem was already replaced, or when Lean fails without an error object or cannot be started (ENOENT). A module that imports one given up will fail on its import and is given up the same way.
     d. If no module compiled, return the empty map without running anything else. Otherwise build the checker with lakeBuild(lean, ['@zodac/check-statements']), throwing CheckError with lastLines of the log if it does not build, and run <toolProject(lean).dir>/.lake/build/bin/check-statements with the pairs <lean>/<astPath(module)> <module>, the same cwd and LEAN_PATH. `lake exe` would replace LEAN_PATH, so start the program itself. Apply the rules checkStatements in verify.ts applies: exit 0 or 1 only, parseVerdicts, and exit 0 exactly when every verdict is proven. Otherwise throw CheckError.
     e. Turn the checker's verdicts into the result:
        - A function whose own theorem was replaced is { status: 'unproven', reasons: ['Lean rejected the proof: <first line of the message> (<M path>/Equiv.lean:<line>)'] }, whatever the checker said of it. brokenProofs shows how a theorem's name gives the function; the theorem g__imported of an imported g belongs to no function here.
        - A function whose reasons contain 'unapproved axioms: sorryAx' is unproven, and that reason becomes 'depends on unproven X', where X lists, separated by ', ', the functions with a replaced theorem that it reaches through functionCalls. Walk through any number of calls and through imports. Name a function of the same module as f and one of another module as Other.Module.f. When the walk finds none, the reason is 'depends on a proof Lean rejected'. Its other reasons stay.
        - A proven verdict stays, and any other status stays as it is.

  Invariant: a function is proven here only if check-statements said "proven" and none of its own theorems was replaced. The checker's allowed axioms and code are not touched.

  Tests in packages/cli/tests/placeholder.test.ts, written first, against real Lean. Make a project with leanProject('zodac-placeholder-') from tests/lean-project.ts. It has the library Fix. Write two theorem files and a zodac.config.json with sourceRoot '.', lean 'lean' and the modules Fix.Base and Fix.Above, and run the CLI's compile --config once in beforeAll. base.theorem.ts exports low(a: bigint) returning a + 1n, middle(a) returning low(a) * 2n, high(a) returning middle(a) + 1n, and sound(a) returning a - 1n. above.theorem.ts imports high and sound and exports across(a) returning high(a) + 1n and fine(a) returning sound(a) + 1n. Break a proof by editing the generated file: replace the tactic line of low__limit in lean/Fix/Base/Equiv.lean with '  fail "broken on purpose"'. Build the definitions with lakeBuild. Then recheck on both modules must give exactly:
    Fix.Base: low unproven with Lean's message, middle and high unproven with 'depends on unproven low', sound proven.
    Fix.Above: across unproven with 'depends on unproven Fix.Base.low', fine proven.
  Also test: a second broken proof in Fix.Above names both; no file under lean/ is new or changed afterwards and no zodac-placeholder- directory is left; the same results when both equivalence modules were built before the proof was broken, which leaves an old Fix/Above/Equiv.olean; an error outside any theorem (append 'def x : Int := "x"' to the Equiv file) leaves the module out. In lock.test.ts test functionCalls on the golden modules: Golden.CreditWallet.Wallet.sumAmounts calls both Golden.CreditWallet.Money.sumBy and the function it passes, Golden.CreditWallet.Wallet.spendAmount.
files:
  create:
    - packages/cli/src/statements.ts
    - packages/cli/src/placeholder.ts
    - packages/cli/tests/placeholder.test.ts
  modify:
    - packages/cli/src/verify.ts
    - packages/cli/src/lock.ts
    - packages/cli/tests/lock.test.ts
tests:
  - packages/cli/tests/placeholder.test.ts
  - packages/cli/tests/lock.test.ts
context:
  read:
    - packages/cli/src/lake.ts
    - packages/cli/src/report.ts
    - packages/cli/src/generate.ts
    - packages/cli/tests/lean-project.ts
    - packages/cli/tests/properties.test.ts
    - packages/properties/src/lean-project.ts
    - packages/properties/src/runner.ts
    - lean/Golden/CreditWallet/Wallet/Equiv.lean
  patterns: "program() in packages/properties/src/runner.ts starts one of Zodac's own programs with LEAN_PATH. runLake in lake.ts is the shape of an asynchronous spawn. writeProject in properties.test.ts makes a project with leanProject."
```

### Step s2: Report "not checked", exit 2, and one result per function ✅ COMPLETED (2026-12-25)

```yaml step
id: s2
wave: 2
complexity: complex
class: undo
dependsOn: [s1]
goal: |
  Make verify tell three cases apart: generated definitions that do not build (not checked, exit 2), a failed proof (unproven, exit 1 when the module must prove), and a function that depends on a failed proof (unproven, naming it). The decisions are settled; this step carries them out.

  1. verdicts in packages/cli/src/verify.ts. Export it with this signature:
       export type Found = { readonly verdicts: ReadonlyMap<string, readonly Verdict[]>; readonly unbuilt: ReadonlyMap<string, string>; readonly firstError: string | undefined }
       export async function verdicts(lean: string, targets: readonly Target[], typesOnly: readonly string[] = []): Promise<Found>
     `typesOnly` names the configured modules without functions, which have no equivalence module to build. The check that every target has functions stays first.
     a. Build <M>.Equiv of every target and <M> of every typesOnly module together. If that succeeds, run checkStatements on all targets as today. This path must stay one build and one checker process.
     b. Otherwise print lastLines of the log to stderr, as today, and build all the definitions modules together: <M> of every target and typesOnly module. If that fails, build each alone. A module that does not build goes into `unbuilt` with its reason: '<names> did not build', where the names are the lines '- <Module>' of its own log, joined with ', '. Lake names the module that failed, so an importing module names the imported one. Without such lines use the first line of the log that starts with 'error: ' without that prefix, or 'lake gave no error'.
        firstError is the first error of the build of all definitions modules: from the first line that starts with 'error: ' up to, not including, the next line that starts with 'error: ', 'warning: ', 'info: ', 'trace: ', 'Some required ', '✖', '⚠', '✔' or 'ℹ'.
     c. Each target that is not in `unbuilt` is built alone as <M>.Equiv, as today. Those that build go to checkStatements. The others go to recheck(lean, failed, asts) of placeholder.ts together, in config order, with the ASTs of all targets. Call recheck only when each name in their logs' '- ' lines is the Equiv module of a target; otherwise, and for each module recheck leaves out, report what notBuilt reports today.
     d. Every function of a target in `unbuilt` gets the verdict { status: 'not-checked', reasons: [reason] }.

  2. packages/cli/src/report.ts. translation.status becomes 'proven' | 'unproven' | 'not-checked'. moduleReport passes 'not-checked' on; a function without a verdict stays unproven. ModuleReport gets no new key and Report.version stays 1: nothing has been released, and a property's proof already has this value.
     The summary prints, for a module with not-checked functions, one line '    not checked: <reason>' in place of a line per function. The construct table counts neither those functions nor their proofs. In attention(), a property whose proof is not checked gets 'Next: correct what does not build, then run zodac verify --config <config>'.

  3. Properties. A property file that covers a module in `unbuilt` is not built, judged or searched for helpers. GateInput in packages/cli/src/properties.ts gets `readonly unbuilt?: ReadonlyMap<string, string>`, and JudgedFile in report.ts gets `readonly notChecked?: string`, the reason of the first covered module in `unbuilt`. Such a file has empty proofs and approvals, helpers null and no problems. propertyFileReport then reports proof { status: 'not-checked', reasons: [reason] } and approval { status: 'not-checked' } for each of its properties. No approval may be called awaiting because of this. The other property files are judged as today, and the base is still read. property.ts does not pass `unbuilt` and does not change.

  4. verifyProject. moduleReports passes the modules without functions as typesOnly and also returns `unbuilt` and `firstError`. For each unbuilt module print one line to stderr, whatever mustProve says:
       error: <Module> was not checked (<reason>)
     and no line per function for it. The lines for unproven functions stay as they are. The exit code is 2 if `unbuilt` is not empty, else 1 if fails(report), else 0. With exit 2, after the summary or the JSON, write to stderr as the very last output: a line 'The first error Lean reported:' and firstError.
     The report files of the modules are still written.

  5. The single-module form, verify --module. Its only target is the module. When its definitions do not build it prints '<f>: translation from AST not checked (<reason>) | Node comparison: not run | properties: not tracked' per function, or status 'not-checked' in the JSON of toReport, then firstError last on stderr as above, and exits 2. When its equivalence module does not build, it shows the results of recheck. When the proofs of a module it imports do not build, the message stays as it is today, because only the config names the other modules.

  6. packages/cli/src/main.ts: in the help of verify --config, say that it exits with 2 when the base cannot be read or a generated module does not build. In the comment above the try at the end of the file, say that 1 means a rejected theorem file or an unproven translation, as now, and 2 also means generated Lean that does not build.

  Invariant: nothing is reported proven that check-statements did not call proven, an unbuilt module never gives exit 0 or 1, and a run in which everything builds starts the same processes and prints the same text as before.

  Tests, first. In cli.test.ts the stand-in lake gets FAKE_FAIL: a space-separated list of '<target>=<cause>'. A build that names such a target exits 1 and prints 'error: <Cause/Path>.lean:3:7: broken on purpose', the detail line '  on purpose', 'Some required targets logged failures:' and '- <Cause>'. FAKE_BUILD_CODE is then no longer needed. Its PATH has no lean, so recheck finds nothing there and today's reasons remain. The table 'verify with $label exits $exit' gets one row per cause: the equivalence module does not build (exit 1) and the definitions do not build (exit 2). New tests with configProject: definitions that do not build give exit 2 with mustProve false, 'not checked' in the summary and the report file, and the error block as the last text of stderr; with two modules, the second one is still proven and reported; a module importing the broken one is not checked and its reason names the broken one; a types-only module that does not build gives exit 2; a failed proof in one mustProve module and unbuilt definitions in another give exit 2.
  In packages/cli/tests/verify.test.ts, against real Lean with leanProject: the two theorem files of placeholder.test.ts, one proof broken in the generated file, and verdicts() called with both ASTs, as verify --config would stop at the edited file. It gives the per-function results. Then the same for a definitions file broken by hand, through verify --module: exit 2.
  In properties.test.ts: propertyGate with `unbuilt` for Fix.Small leaves both files unjudged, and the report says not-checked for proof and approval with the reason.
  Two existing tests change on purpose: the row at cli.test.ts:337, and any that names FAKE_BUILD_CODE.
files:
  create:
    - packages/cli/tests/verify.test.ts
  modify:
    - packages/cli/src/verify.ts
    - packages/cli/src/report.ts
    - packages/cli/src/properties.ts
    - packages/cli/src/main.ts
    - packages/cli/tests/cli.test.ts
    - packages/cli/tests/properties.test.ts
tests:
  - packages/cli/tests/verify.test.ts
  - packages/cli/tests/cli.test.ts
  - packages/cli/tests/properties.test.ts
context:
  read:
    - packages/cli/src/statements.ts
    - packages/cli/src/placeholder.ts
    - packages/cli/tests/placeholder.test.ts
    - packages/cli/src/lake.ts
    - packages/cli/src/property.ts
    - packages/cli/src/results.ts
    - packages/cli/src/generate.ts
    - packages/cli/tests/lean-project.ts
    - packages/cli/tests/property.test.ts
  patterns: "proofReport and approvalReport in report.ts already have a not-checked status. fakeProject and configProject in cli.test.ts are the stand-ins to extend."
```

### Step s3: Say the same in the docs ✅ COMPLETED (2026-12-25)

It has no scoped test. It describes what s2 builds, with the exact words given here, so it does not wait for it.

```yaml step
id: s3
wave: 2
complexity: standard
class: undo
dependsOn: [s1]
goal: |
  The docs describe verify as it was. Change these places, in plain words and short sentences, and nothing else. This step has no test of its own.

  The new behavior: when generated definitions do not build, their functions are "not checked", with the reason '<Module> did not build'. So are the functions of a module that imports them, and the properties of a file that covers either. verify still checks everything else, exits 2 whatever mustProve says, and prints Lean's first error last. When only a proof fails, every other function of the module keeps its own result. A function that reaches the failed one through calls is unproven with the reason 'depends on unproven f', or 'depends on unproven Other.Module.f' across modules.

  - docs/config.md, "zodac verify": step 2 of the numbered list ("A module that does not build is unproven ...") says the above. To get the other results, verify compiles a copy of the equivalence file in a temporary directory, with a placeholder for the failed proofs, and check-statements judges it; the copy is deleted and nothing in the project changes. In the exit table, row 2 also names a generated module that does not build, and says that 2 wins over 1. Row 1 stays. In "The report", translation also has 'not-checked' when the module did not build, and proof and approval of a property have it when a covered module did not. `version` stays 1. The sentence on the printed summary near the end of the section also says that a module that was not checked is one line.
  - docs/properties.md: after "When a property file does not build, all its properties are unproven ...", add that properties are not checked, and verify exits 2, when a module the file covers does not build.
  - packages/cli/ZODAC.md: step 4 of the numbered list, on an unproven function: also say that with 'depends on unproven f' it is f to correct, and that 'was not checked' means the generated Lean does not build, which is a fault in Zodac to report with the error printed last. In the exit code table, row 2 already covers it; leave it.
  - docs/writing-theorem-files.md, "When a file compiles and a function does not prove": the sentence "One such function also stops the proofs of others in its file, so correct it first." is no longer true. Write that functions that call it are reported as "depends on unproven" with its name, so correct it first. Leave the table.
  - README.md, item 2 of the three results: say that differential random testing runs the original TypeScript in Node and the same function in Zodac's Lean interpreter, which follows the formal semantics, on generated inputs, and compares the results. It does not run the readable definition: only the proof covers that.
files:
  create: []
  modify:
    - docs/config.md
    - docs/properties.md
    - docs/writing-theorem-files.md
    - packages/cli/ZODAC.md
    - README.md
tests: []
context:
  read: []
  patterns: "The tone of docs/properties.md. Banned words are checked by make step-check."
```

## Success Criteria

1. The 29 functions of `examples/golden/fixtures/patterns.theorem.ts` and the 27 of `pattern-variants.theorem.ts` are proven by `check-statements`, in `lean/Acceptance/Tests.lean`.
2. In a module with one failed proof, every function that does not reach it keeps its own result, and each one that does names it: a caller, a caller of a caller, and a caller in another module.
3. Generated definitions that do not build give "not checked" and exit 2, whatever `mustProve` says. Lean's first error is the last text, and the other modules are still verified.
4. A tag comparison inside an expression gives S135 and nothing else.
5. Every existing verdict and all 36 approvals stand, and no committed Lean file contains a `sorry`.
6. The README, the config guide, the properties guide, the writing guide and `ZODAC.md` describe this behavior.

## Out of scope

- **Proving random programs.** A second generator that writes natural TypeScript and sends it through compile, build, proof and Node is the next plan. It needs the separate results this one adds. To measure the progress this plan makes, it can run its programs against the Lean library of commit `2e803a1` too.
- Tag comparisons inside expressions, text ids, lists inside unions, publishing.
- Any change to what the theorems claim, to the semantics or to the statement checker.
- The two proof limits that remain: a `map` inside a larger expression whose callback branches on a value it computes, and a filtered array passed to a generic function. Both are in "Known proof limits" of `docs/render-rules.md` with a workaround.
- The results of modules `verify --module` does not name.

## Key Design Decisions

| # | Decision | Class | Decided by |
| --- | --- | --- | --- |
| 1 | Definitions that do not build are "not checked" and give exit 2 whatever `mustProve` says; the worst code wins; importing modules and covering properties follow | Migrate (B14) | Developer, in the brief |
| 2 | Failed proofs are replaced by a placeholder in a copy, and the unchanged statement checker judges it | Migrate (B21) | Developer, in the brief |
| 3 | The fixed tactic gets a second attempt, and the renderer does not split a parameter passed whole. Lean's kernel still checks every proof | Migrate (B21) | Developer, in the brief |
| 4 | A tag comparison inside an expression gets the code S135 and stays rejected | Repair (B2) | Developer, in the brief |
| 5 | The report keeps `version: 1` with the added status. Nothing is released, and a property's proof already has the same value | Repair (B2) | Planning session |

Settled here, each a plain revert:

- The copy is compiled in a temporary directory with `lean` directly, not in a second Lake project. That would have built the tool's libraries again.
- X in "depends on unproven X" is the function whose own proof failed, not the nearest caller: it is the one to correct.
- S135 also covers `rule.scope.kind === 'a'`, where the union is read through a field, even as the whole condition of an `if`. The advice is the same.
- The linter does not report S135: it has no types.

## Open risks for the end-of-run review

1. **A misleading S106 the brief does not cover.** A `filter` or `some` whose callback has a block body with a tag test, and `.map(...).filter((n) => n > 1n)`, are rejected as "not a boolean" although they return one (`packages/frontend/src/constructs/collections.ts:25`, `:43`). Options: fix it as a small change of its own, or let the random programs find how common it is.
2. **Four more reserved names**: `binop_ne_null_option`, `decide_eq_none`, `foldValues_encode_start` and `tacticTranslation_split_read`. Nobody is likely to use them.
3. **Verify is slower when a proof fails**: about one second more per module with a failed proof. Nothing changes when everything proves.

## Wave Plan

| Wave | Steps | Why they are independent |
| --- | --- | --- |
| 1 | s1 | Everything else builds on it |
| 2 | s2, s3 | Code and tests against documentation: they share no file, and s3 has the exact words |

Three steps, so there is no wave check before the final gate.

## Affected Files Summary

| File | | Where |
| --- | --- | --- |
| `README.md` | changed | s3 |
| `docs/config.md`, `docs/properties.md` | changed | s3 |
| `docs/writing-theorem-files.md` | changed | before the run, s3 |
| `docs/diagnostics.md`, `docs/render-rules.md` | changed | before the run |
| `examples/golden/fixtures/patterns.theorem.ts`, `pattern-variants.theorem.ts` | new | before the run |
| `examples/golden/tests/patterns.test.ts` | new | before the run |
| `lean/Acceptance/Patterns*`, `lean/Acceptance/PatternVariants*` | new, generated | before the run |
| `lean/Acceptance/Tests.lean`, `lean/Translate/Tests.lean` | changed | before the run |
| `lean/Semantics/Splits.lean` | new | before the run |
| `lean/Semantics.lean`, `lean/Semantics/Core.lean` (two lemmas), `lean/Semantics/Tactic.lean` | changed | before the run |
| `lean/Translate/Render.lean` | changed | before the run |
| `packages/frontend/src/constructs/comparison.ts`, `constructs/union.ts`, `diagnostics.ts`, `semantics-names.json` | changed | before the run |
| `packages/frontend/tests/diagnostics.test.ts`, `subset.test.ts` | changed | before the run |
| `packages/lint/src/reserved-names.json` | changed | before the run |
| `zodac.lock` | changed, one line, by `zodac compile` | before the run |
| `packages/cli/ZODAC.md` | changed | s3 |
| `packages/cli/src/statements.ts`, `placeholder.ts` | new | s1 |
| `packages/cli/src/lock.ts` | changed | s1 |
| `packages/cli/src/verify.ts` | changed | s1, s2 |
| `packages/cli/src/main.ts`, `properties.ts`, `report.ts` | changed | s2 |
| `packages/cli/tests/placeholder.test.ts` | new | s1 |
| `packages/cli/tests/lock.test.ts` | changed | s1 |
| `packages/cli/tests/verify.test.ts` | new | s2 |
| `packages/cli/tests/cli.test.ts`, `properties.test.ts` | changed | s2 |

Not touched: `lean/StatementCheck`, every file under `lean/Golden`, the registries and `approvers`.

## Runbook (main session)

### Before the run

1. The developer commits this plan, its patch and its script together.
2. Apply the finished part: `git apply roadmap/zodac-phase-6-proof-gaps.before-run.patch`.
3. Generate the two pattern modules, then the lock:
   - `pnpm zodac compile examples/golden/fixtures/patterns.theorem.ts --module Acceptance.Patterns`
   - `pnpm zodac compile examples/golden/fixtures/pattern-variants.theorem.ts --module Acceptance.PatternVariants`
   - `pnpm zodac compile --config zodac.config.json`, which must write only `zodac.lock`.
4. Run `pnpm lean:build`, then `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm check:words` and `pnpm zodac verify --config zodac.config.json`. Do not run `pnpm typecheck` while the tests run: they write temporary theorem files that `tsc` then looks for. All must pass. If one does not, stop: the run needs a green tree.
5. Record decisions 1 to 5 with `pnpm decision add --plan roadmap/zodac-phase-6-proof-gaps.md`, 1 to 4 decided by the developer. Then run `pnpm decision verify`.

### The run

1. The developer asks to run it: Workflow with `scriptPath: roadmap/workflows/zodac-phase-6-proof-gaps.mjs`. It goes from the first wave to the result without stopping.
2. On green, the scribe has written the Progress section. Check it against `results`.
3. If `status` is `blocked`: fix the plan for the blocked steps and the code for the red ones, regenerate the script, and run it again with `args: { completed: <the returned results> }` and no `resumeFromRunId`. If it is `red`: fix what remains in the main session or plan again. Read the `acceptance` report even on green.

### After the run

1. Check that `pnpm zodac compile --config zodac.config.json --check` exits 0: the run changes nothing the lock hashes.
2. Run `/simplify`, then review in the two passes of `.claude/REVIEW-RISKS.md`: `/code-review` at medium effort by a `model: sonnet` general-purpose agent, then one agent per risk category with changed files. Verify each finding, fix what matters, list the rest, run the touched checks again, and repeat the second pass over the files the fixes changed.
3. Record every decision an agent reports with `pnpm decision add`.
4. End with the Final report: Commit, Changes, Review first, Decisions, Problems. Never `git add` or `git commit`.
5. After the developer's commit, run `pnpm build`, so the packages for the next trial hold the fixes.
6. Once the plan is complete and the developer agrees, move it to `roadmap/archive/`, and delete its script and its patch.

## Progress

---
**Progress Update - Step s1** (2026-12-25)

✅ Completed
- The placeholder copy, the call graph and the shared checker code. Files: `packages/cli/src/statements.ts`, `packages/cli/src/placeholder.ts`, `packages/cli/src/verify.ts`, `packages/cli/src/lock.ts`, `packages/cli/tests/placeholder.test.ts`, `packages/cli/tests/lock.test.ts`
- Verify: 34 passed. Check: all PASS

📝 Important notes:
- `checkedVerdicts` in `statements.ts` holds the exit code rules that `verify.ts` and `placeholder.ts` share.
- When a function reaches several failed proofs, their names come in module order, then declaration order.

🔍 Considerations for next steps:
- The copy is compiled without the Lean options of the project's lakefile. See the review below.
---

---
**Progress Update - Step s2** (2026-12-25)

✅ Completed
- "Not checked", exit 2 and one result per function. Files: `packages/cli/src/verify.ts`, `packages/cli/src/report.ts`, `packages/cli/src/properties.ts`, `packages/cli/src/main.ts`, `packages/cli/tests/cli.test.ts`, `packages/cli/tests/properties.test.ts`, `packages/cli/tests/verify.test.ts`
- Verify: 140 passed. Check: all PASS

📝 Important notes:
- The property line of the summary counts awaiting approvals by status, and adds `N not checked` only when there are any.

🔍 Considerations for next steps:
- A property file that imports an unbuilt module without covering it is still built, and its approvals are called awaiting. The exit code is 2 anyway.
---

---
**Progress Update - Step s3** (2026-12-25)

✅ Completed
- The docs and the README. Files: `docs/config.md`, `docs/properties.md`, `docs/writing-theorem-files.md`, `packages/cli/ZODAC.md`, `README.md`
- Check: all PASS. The step has no test of its own.

📝 Important notes:
- None.

🔍 Considerations for next steps:
- None reported.
---

---
**Progress Update - The run and its review** (2026-12-25)

✅ Completed
- The gate was red on `pnpm build` alone. It refuses to pack Lean files that differ from the last commit, and the plan leaves that commit to the developer. Every other check passed, and acceptance found no blocking gap. There was no repair round, and the main session wrote this section because the scribe runs only on green.
- Simplify: one process runner and one log parser in `lake.ts`, and one test project for both files that run real Lean.
- Fixed after the review, each with a test:
  - A module that Lake rejected only because of the project's Lean options was reported proven. The copy now starts from the errors Lake logged, and is given up when Lean stopped at its error limit.
  - Naming the function to blame failed with exit 2 when an imported module had no AST at hand.
  - "Was not checked" and Lean's first error were lost when the property gate failed after them.
  - A tag read through a union variant's field or a generic record's field gave S112 and S115 instead of S135.
- The pattern fixtures were rewritten around another invented example, because one function followed a rule of the trial's project. As before, 15 of the 56 functions prove without the fix and all 56 with it.

📝 Important notes:
- `recheck` takes Lake's log with each module, and `verdicts` takes the modules without functions with their ASTs. Both differ from the step texts.

🔍 Considerations for next steps:
- A module that Lake never compiled, because the proofs of a module it imports failed, is judged from the copy alone.
- A types-only module that does not build shows as `0/0` in the report. Only stderr and the exit code say that it was not checked, because the plan allows no new report key.
- When the checker itself fails after a module did not build, `verify` exits 2 with the checker's error and without the "was not checked" lines.
- S135's reason does not fit a tag comparison on a variable that is already narrowed. Its advice still works.
- `pnpm build` cannot pass in a gate that runs before the commit when a plan changes Lean files.
---
