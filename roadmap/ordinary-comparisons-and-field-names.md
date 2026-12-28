# Ordinary comparisons and field names

From the brief `roadmap/prep/ordinary-comparisons-and-field-names.md` (local, gitignored).

## Summary

Ordinary TypeScript that a trial had to rewrite will compile and prove as it is: a field of the variant that is left, `===` on a `T | null`, `includes` on a list that can hold null, and a field called `until`. The messages will name the cause.

**All of it is main-session work, and there is no workflow script.** The brief settles this. The frontend and the renderer are part of what `zodac.lock` hashes, so tests and `verify` fail until `zodac compile` has run, and the agents of a run cannot run it.

The highest decision class is **Migrate**: the subset grows, and the signing screen changes. The four decisions are made (see Key Design Decisions). **The developer looks at the signing screen (part 5) before the change is committed.**

### Current State

- `tagTest` narrows only the arm of the tested variant (`packages/frontend/src/constructs/union.ts:102`). The other branch keeps the whole union, so a field there is S112 and a `switch` is S121.
- `compileComparison` refuses a nullable operand (`constructs/comparison.ts:46-51`), and `compileIncludes` a list whose items can be null (`constructs/collections.ts:33`).
- `v ?? null` compiles to `v.getD none`, which does not build.
- `b.stock.value` is S112, because `compileField` takes only records (`constructs/field.ts:19`).
- Every Lean word is refused for every kind of name (`context.ts:122`, `types.ts:154`).
- `/` and `%` need a `NonZero`, also for a literal (`constructs/division.ts:14`).
- **A bug found while planning:** a local or a callback parameter with the name of a field every variant has gives a function that does not prove. `const value = n + 1n; return s.value * value` after a tag test is one. The arm binds the field as `value`, and the local hides it.

### Target State

- The patterns of the brief compile, prove and agree with Node.
- All 211 words of `packages/frontend/src/lean-tokens.json` work as field names, and a property about such a field can be signed.
- `a / 10000n` compiles, and a local may have the name of a field.
- The Lean of code that compiles today does not change, and all 38 approvals stay valid.

## Architecture Overview

| Written in TypeScript | In the AST | In Lean |
| --- | --- | --- |
| `if (s.kind === 'tenant') return true` then `s.workerId` | the `match` of today, with a `field` in its default | one arm per variant, as today |
| `switch` after a test, without the case ruled out | a `match` whose last case is the default | the arms of the variants that are left |
| `c === 'all'` with `c: T \| null` a variable | what `c !== null && c === 'all'` gives | `match c with \| none => … \| some c => …` |
| `row.c === id`, `f(x) === id` | a `let`, then the same check | the same |
| `a === b`, both `T \| null` | an `ifNull` on each | the same |
| `blocks.includes(v)` | `some` with that comparison as its body | `blocks.any fun …` |
| `v ?? null` | `v` | `v` |
| `b.stock.value` | `let union__read = b.stock`, then the field | the same |
| a field `until` | `"until"` | `«until»` |
| `a / 10000n` | `bin div` with an `int` | `a.tdiv 10000` |

- **`eval`, the AST version and the statement checker do not change.** The checker looks a field up as `Name.mkStr T "until"` (`lean/StatementCheck/Check.lean:176-190`), and `«until»` is that name.
- **Only what needs the new rule gets it.** A branch is narrowed by what is left only when it reads a field that some variant lacks, or has a `switch` without a default. Otherwise bindings would move and existing Lean would change.

## What was checked at plan time

A prototype in a copy of the repository, with the real renderer, prover, checker and Node:

- **The forms of the brief:** 14 functions for the variant that is left, 26 for comparisons with a `T | null`, 12 for `includes`, and all for `?? null`, `b.stock.value` and the literal divisor prove. The ones that do not are listed below.
- **Field names:** all 211 words, each as a field of a record and of a variant, in a read, a literal and a spread.
- **Nothing else moves:** 1,000 random programs give identical Lean, as do the golden modules and six of the acceptance fixtures. `tag-checks` was not compared.
- **Tests:** 20 of the 672 tests of the frontend and the lint plugin fail with it. Each expects a rejection that is now accepted, or uses one as its example of broken code.
- **The signing screen was not prototyped.**

Three designs that look right and are not:

1. **Narrowing the other branch as an arm is narrowed.** `declareLocal` would then refuse a local named like the field, which compiles and proves today.
2. **Compiling the branches once and placing them inside the null check.** A second test of the same variable then does not build, because the branch was compiled where the variable is a `T | null`. Each branch is compiled at the site it stands in.
3. **`c === 'all'` as a plain boolean in a condition.** `c === 'x' && d !== null ? … : …` then does not prove, although the form written by hand does.

What does not prove, and does not prove written by hand on `main` either:

- a second condition on a `T | null` already tested in an earlier `if`: `if (c === 'all') return n`, then `if (c === 'in-progress' && d !== null) …`;
- `includes` with a value that is or was a `T | null`, on a list that can hold null, inside a condition, `!` or `&&`.

And one that does prove by hand: `row.c === 'all' && d !== null ? … : …`, once `row.c` is in a `const`.

## Implementation Plan

Each part starts with a failing test. Parts 1 to 4 change the lock, so run `pnpm zodac compile --config zodac.config.json` after each.

### Part 1: The renderer (`lean/Translate/Render.lean`)

1. **Locals.** In `Scope.arm`, a field's binder is `<x>__<f>` when a name bound in the arm's body would hide it where it is read. Names bound by `let`, by a callback and by a fold count. Everywhere else the binder stays as it is.
2. **Known variants.** Before a body is rendered, a pass follows which variant each name holds. A nested `match` on a name whose variant is known becomes that variant's body, only when another variant's body reads a field that variant does not have. The pass looks through further matches on the same name. The AST in `f__ast` stays as it was: only the definition is rendered from the result.
3. **Field names.** `writeName` around every field: the structure, its encoder, `encode__mk`, the constructors of a union, record literals, updates and reads. A binder for a field that is a token is `<x>__<f>`.
4. Tests in `lean/Translate/Tests.lean` for each, with one that pins that a `match` which needs none of this renders as before.

### Part 2: The variant that is left (`packages/frontend`)

1. `context.ts`: a narrowing can also be the tags that are left, `{ left: [...] }`. `boundFields` and its use in `declareLocal` go.
2. `constructs/union.ts`:
   - `tagTest` gets the code each side leads to, and narrows the side where the test failed when that code needs it.
   - `compileVariantField` accepts a field that every variant left has with one type.
   - A tag test on a name with tags left still gives a `match` over the whole union, so chains of tests keep their Lean.
   - `compileSwitch`: a missing case counts only when its tag is left. When others are missing, the last case becomes the default. With one case, its body is the result. A `default` is narrowed by the cases beside it, wherever it stands.
   - The same for fixed text in a variable.
3. `constructs/null-checks.ts` and `constructs/conditional.ts`: the same through `&&`, `||` and `!`, also after a null check on the union.
4. Check that a lambda still starts without a variant, and that a loop body follows the same rules (`loop.ts` calls `compileTest` too).

### Part 3: Comparisons, `includes`, `??`, fields and division (`packages/frontend`)

1. `===` and `!==` with a variable of type `T | null` and a side that is never null are treated as `c !== null && c === v`, also by `copiesOf`, so S138 still limits the paths. Inside the branch, `c` is a `T`, as in TypeScript.
2. A side that is no variable is bound first, the left one before the right one, and evaluated once. Bind a field before the condition, so that `row.c === 'all' && d !== null` proves as its hand-written form does.
3. Fixed text compared with a literal gives a `match`, not a `cmp`: Lean cannot decide a `match` that returns a proposition.
4. Whole numbers, booleans, ids and fixed text. An id with a literal stays S140, also when it can be null. Records and lists stay S107.
5. `includes`: the same comparison as the body. The value may be `null`, a `T` or a `T | null`, and is bound before the list is read unless it is a variable or a literal.
6. `v ?? null` gives `v`.
7. `x.a.f`, where `x.a` is a union and every variant has `f`: bind `x.a`, then read.
8. `/` and `%` accept a `bigint` literal other than zero, written in place. `0n`, a `const` and a call stay S110.

### Part 4: Field names (`packages/frontend`, `packages/lint`, `packages/cli`)

1. `compileField` in `types.ts` accepts a word of `lean-tokens.json`. `admit extend lemma mk rec`, the exports of `@zodac/stdlib` and the names of `Semantics` stay refused, and so does every other kind of name.
2. `packages/lint/src/plugin.mjs`: `checkFields` follows. The plugin has only the joined list in `reserved-names.json`, so it needs the tokens as well.
3. `acceptedLeanWords` (`packages/cli/src/programs/run.ts:221`) tests each word as a field, and `pnpm programs check` fails when one is accepted. Test each word as a function name instead, and add a test that all words build as fields.

### Part 5: The signing screen (`lean/PropertyCheck/Print.lean`)

Trusted code. `quotedValues` explains only constructors, so a quoted field gets the note that blocks the approval.

1. A name in quotes is accepted as a field only when all of these hold: it is a word of Lean's token table, the type is generated from the TypeScript, and the name resolves to that type's own projection. That covers the line of the field in the type, `x.«until»`, a record literal and an update.
2. When a variable, a definition or a field of a hand-written type has the same name, the note stays.
3. Say on the screen what the quotes mean, as for values: `«until» is the field "until"`.
4. Fixtures in `lean/PropertyFixtures/Fields.lean` and `FieldsByHand.lean`, and tests in `lean/PropertyCheck/Tests.lean`: a field shown in each of the four places, a hand-written structure with the same field, a variable, a definition, and a type that has both a field and a value in quotes.
5. Check that `zodac test`, `mutate` and `property examples` read and print such a field.

Then a review by an agent that did not write it, with one task: get a misleading statement printed without a note. **Stop here for the developer.**

### Part 6: Messages (`packages/frontend`, `packages/cli`)

1. `reject` takes an optional reason and rewrite for the place, so that a code can say more than its table. The codes stay the same.
   - S112 on a field some variants lack: "`scope` is not known to be a worker here", with the check to add. With several variants, it names them.
   - S112 on a field whose type differs between the variants: use a `switch`.
   - S112 on a top-level `const`: write a function without parameters.
   - S107 on `===`, `!==` and `includes`: name the types that cannot be compared, and do not mention loose equality.
   - S116 on a name already in scope says so, and does not list the reserved words.
2. An unproven function is reported with the file and line of its TypeScript. The AST holds no positions and does not get any: `verify` looks the function up in the source by its name. `--json` gets the place as a field of its own.
3. `summary` (`packages/cli/src/report.ts`) prints one line per module when every comparison is stale because Zodac changed, with `Next: zodac drt --config <config>`. A function that is stale for another reason keeps its line.
4. Single-file `compile` reports a missing Lean project before a wrong module name. `parseArgs` checks the name first today (`args.ts:86`), so that check moves behind `checkInstall` for this command.

### Part 7: Fixtures, random programs and documents

1. A fixture `examples/golden/fixtures/ordinary-comparisons.theorem.ts` with the module `Acceptance.OrdinaryComparisons`, every row of the table above. Add it to `examples/golden/tests/patterns.test.ts` and `lean/Acceptance/Tests.lean`. The names are invented.
2. Shapes for the random programs, each at 100%: `variant-left`, `variant-left-joined`, `variant-left-switched`, `nullable-compared`, `nullables-compared`, `nullable-included`, `union-field-read`, `keyword-field`, `literal-divisor` and `local-named-as-field`. Each also in `packages/cli/tests/programs/shapes.theorem.ts.txt`. Then `pnpm programs update`: a new shape deals out other programs, so compare every share, and stop if one falls.
3. `docs/writing-theorem-files.md`:
   - what can be read after a comparison: the variant in its branch, and what is left after it;
   - comparing a `T | null`, and `includes` on such a list; the line "Test a `State | null` for `null` before you compare it" goes;
   - a literal divisor; the examples of S110, S107 and S116; `until` as a field;
   - a brand does not stop `days + hours`: it protects only what is passed to a function.
4. `docs/render-rules.md` (the forms, and the proof limits that remain), `docs/diagnostics.md`, `docs/properties.md`, and `packages/lint/README.md` if its rules change.
5. `packages/cli/ZODAC.md`: git ignores `lean/Scratch/`, so it is for trials only. Proofs written by hand go in a module beside the property file, which is committed.

### Part 8: The two proof limits

At most three attempts each, in `lean/Semantics/Tactic.lean`, `Splits.lean` or the hints of the renderer. One that proves gets a shape. One that does not goes into "Known proof limits" in `docs/render-rules.md` and into the table of the guide, with its workaround. Neither may lower a share or change the Lean of a golden module.

## Success Criteria

1. Every form in the table of the Architecture Overview proves, and agrees with Node.
2. `git diff` shows no change to the generated Lean of the golden modules or of the acceptance fixtures that exist today.
3. All 38 approvals stay valid: `pnpm zodac verify --config zodac.config.json`.
4. No share falls, and the new shapes prove at 100%.
5. A property about a field called `until` can be shown without a note, and every imitation in the fixtures keeps its note.
6. Each message in the brief has a test with its text.
7. The gate passes: `pnpm test`, `lint`, `typecheck`, `format:check`, `check:words`, `build`, `lean:build`, `decision verify`, `programs check` and `node scripts/install-test.mjs`.

## Out of scope

- Everything under Antigoals in the brief: dates, `includes` on a list written in place, reading a record by a key, constant sets, `===` on records and lists, an id compared with a literal, and a diagnostic for arithmetic between brands.
- Names of `@zodac/stdlib` and `Semantics` as fields, such as `size` and `limit`. They are no Lean keywords.
- A divisor held in a `const` or returned by a function.
- A list of 60 records written out, and a sum of 30 calls, which do not prove.

## Key Design Decisions

1. **The three patterns and the smaller forms are accepted.** [Migrate, B13] Settled in the brief. Two `T | null` compared with each other are accepted too, by the brief's own rule: they follow from the same translation.
   **Options**: (a) translate to the null check or tag check one would write by hand; (b) new forms in the evaluator. **Chose** (a): the trusted base stays as it is.
   **Pulls in**: everyone who writes theorem files.
2. **A field that is a Lean keyword is written in quotes, and the signing screen accepts it.** [Migrate, B12+B21] Decided by the developer.
   **Options**: (a) quotes; (b) another name by a rule, which changes the statement checker, as it compares field names; (c) leave it out. **Chose** (a): the reader sees the name the TypeScript has.
   **Pulls in**: everyone who signs properties.
3. **A literal divisor other than zero is accepted.** [Migrate, B13] Decided by the developer.
   **Options**: (a) accept it in place; (b) leave it for the step on dates. **Chose** (a): scaled amounts need it often.
   **Pulls in**: everyone who writes theorem files.
4. **A local may have the name of a field.** [Migrate, B13] Decided by the developer.
   **Options**: (a) everywhere; (b) only in the branches this step narrows. **Chose** (a): with (b) one line is accepted in one branch and refused in the other.
   **Pulls in**: everyone who writes theorem files.
5. **Order of evaluation.** [Undo] The left side is bound before the right one, each once. Nothing in the subset throws or changes a value, so no result depends on it.
6. **No run of agents.** [Undo] Settled in the brief.

## Open risks for the end-of-run review

- **S138 comes sooner.** A comparison with a `T | null` counts as a null check, so the code it leads to when it is false is written twice. Five of them joined by `||` prove, and six are over the limit of 32 paths. Conditions in a row multiply. The message already says to move the code into a function.
- **Diagnostic texts change for current users.** The codes and the JSON keys stay.
- **`check-statements` has one limit of work for all functions of a module.** The 95 functions of the reference file of the random programs are over it, and 85 are not, so the test runs them as two programs. A project with a module of that size gets "check-statements failed", never a wrong verdict. This is older than the plan. Options: (a) a limit per function, a small change in the statement checker, which is trusted code and which this plan leaves alone; (b) leave it, and say in the guide to split such a module.

## Affected Files Summary

| Area | Files |
| --- | --- |
| Renderer | `lean/Translate/Render.lean`, `lean/Translate/Tests.lean` |
| Frontend | `context.ts`, `types.ts`, `diagnostics.ts`, `compile.ts`, `constructs/{union,null-checks,conditional,comparison,collections,nullable,field,division}.ts` and their tests |
| Lint | `packages/lint/src/plugin.mjs`, its reserved names and tests |
| Signing screen (trusted) | `lean/PropertyCheck/Print.lean`, `Tests.lean`, `lean/PropertyFixtures/Fields.lean`, `FieldsByHand.lean` |
| CLI | `args.ts`, `compile.ts`, `report.ts`, `verify.ts`, `programs/run.ts`, the shapes, `programs/shares.json`, `ZODAC.md` |
| Generated | `lean/Acceptance/OrdinaryComparisons*`, `zodac.lock` |
| Documents | `docs/writing-theorem-files.md`, `render-rules.md`, `diagnostics.md`, `properties.md` |

## Runbook

1. The developer approves this plan. Decisions 1 to 4 are in `roadmap/decision-log.csv`.
2. Parts 1 to 4, in order. After each: the tests of the package, `zodac compile`, and the check that no existing Lean changed.
3. Part 5 and its review. Stop for the developer.
4. Parts 6 to 8.
5. The gate. Parts that do not depend on each other run at the same time.
6. `/simplify`, then the review in the two passes of `.claude/REVIEW-RISKS.md`. Correct what matters, and list what was skipped.
7. Record every decision above Undo that came up, write the Progress section, and give the Final report. The developer stages and commits.
8. After the commit, move this plan to `roadmap/archive/`. Then the outside trials can run again with their code unchanged.

## Progress

All eight parts are done. The developer approved the signing screen after part 5.

**What went differently from the plan**

- Both proof limits of part 8 are closed, with lemmas in `lean/Semantics/Core.lean` and two additions to `Tactic.lean`.
- `pnpm programs check` runs 325 programs instead of fewer, so that each new shape appears at least 20 times. No share fell.
- A field that a test has found not to be null, but that is still a `T | null` in Lean, is S105 with the `const` to write. TypeScript accepts it, and before this it gave Lean that did not build.
- A tag test or `switch` is decided where the tests around it leave no doubt. Only the branch that runs is compiled.
- The place of an unproven function comes from the TypeScript parser, not from a search by name.
- The examples of the reference file for the ten new shapes are proven as a program of their own: see the open risks.

**Checked**

- 2,850 tests, lint, types, format, the banned words and the decision log pass, and the whole Lean project builds.
- `zodac verify` passes with all 38 approvals valid, 1,000 cases per function agree with Node, and all 38 properties pass their tests.
- `pnpm programs check` passes, and the ten new shapes are at 100%.
- The generated Lean of the existing modules is the same as before, and so is that of 1,000 random programs with the final code.

**Not checked:** `pnpm build` and `node scripts/install-test.mjs`. Both pack the commit, and refuse while Lean files differ from it.

**Older problems found on the way, not corrected**

- A generic union used with a type, such as `Box<bigint>`, compiles to Lean that does not build.
- `equals` on two `T | null` or on two `Result` values does not prove.
- The two gaps of the signing screen that decision D-20261228-abaac8 leaves open. Besides those, a `match` whose variables have the names of ordinary fields can swap two of them without a note.

