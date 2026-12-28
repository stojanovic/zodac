# Dates, everyday TypeScript, and a sharper `compare`

From the brief `roadmap/prep/dates-and-everyday-typescript.md` (local, gitignored).

## Summary

Four parts, each with its own commit: a `compare` that also checks where both sides agree, proofs that no longer stop at a work limit when a function reads two unions, `const { a } = params` and constants, and a proven calendar.

**All of it is main-session work, without a workflow script.** The frontend and the renderer are part of what `zodac.lock` hashes, and agents of a run cannot run `zodac compile`.

The highest decision class is **Migrate**.

### Current State

- `verdictOf` stops at "equal" before it asks anything else (`packages/drt/src/port.ts`), so a mistake both sides share is never seen. A named difference that never occurs is left out of the report.
- `check-statements` runs all functions of a module with one limit (`lean/StatementCheck/Main.lean:26`). 95 functions are over it, 85 are not.
- The proof of a function starts with `cases p <;>` for each union, null or `Result` it reads (`proofStart` in `lean/Translate/Render.lean`), and all cases share Lean's limit of 200,000.
- `compileDeclared` and `compileParam` accept only plain names (`packages/frontend/src/statements.ts`, `functions.ts`). A top-level `const` is S112.
- There are no dates. The guide says to use day numbers.

### Target State

- The four parts of the brief work, and each new form proves and agrees with Node.
- The generated Lean of code that compiles today, and all 38 approvals, stay as they are.

## What was checked at plan time

- **The calendar needs nothing new from Zodac.** Written as an ordinary theorem file, with only `+ - * / %` and comparisons, all of its functions prove in 4 seconds and agree with Node.
- **It is right for every day** of the years 1 to 9999: 3,652,059 days compared with Node's `Date` in UTC, for the date, the way back and the weekday, and every seventh day for the end of the month and for adding months. 0 differences.
- **Rules about it can be proven.** The range of the weekday and of month and day within a year prove by `omega` after `Int.tmod_eq_emod` and `Int.tdiv_eq_ediv_of_nonneg`. `omega` alone does not find that the day of the year is never negative. Checking a 400-year cycle by `decide +kernel` works and uses only the standard axioms, at about half a second per year.
- **The proof limit:** the example of the trial that reads two unions fails at 200,000 and proves at 300,000.

## Implementation Plan

Each part starts with a failing test and ends with the gate for what it touched.

### Part 1: `zodac compare`

`packages/drt/src/port.ts`, `packages/cli/src/compare.ts`, their tests, `docs/comparing-a-port.md`, `packages/cli/ZODAC.md`.

1. `expected`, optional: a function of the input that gives the right result, or `undefined` where it does not know. An input where the port differs from it is `wrong`, also when both sides agree. The report shows both numbers: how many inputs it judged, and the smallest wrong one. Any wrong input fails the command.
2. A named difference that never occurs is listed with 0 and the line "never occurred: remove it, or draw inputs that reach it". It does not fail the command.
3. For results that are lists or records, the path of the first place where they differ, as `[5].value`, with both values there.
4. A difference can be a function, as today, or `{ when, because }`. The text is printed below its count.
5. The guide's example gets an `expected`, and the advice to check that the comparison can fail names it.

### Part 2: The work limits

1. **Split proofs.** Inside `translation_call`, each case of a split gets the limit for itself (`translation_own_limit` in `lean/Semantics/Splits.lean`). The plan was a `set_option maxHeartbeats` in the generated file, by the number of cases. The tactic can do it without a number to choose, and no generated file changes.
   - The example of the trial becomes a shape or a function in the acceptance fixture.
2. **`check-statements`.** `withCurrHeartbeats` around `checkFunction` in `checkModuleWith` and `checkOnBase` (`lean/StatementCheck/Check.lean:500-507`), so that each function has the limit to itself. Trusted code: a limit only decides when the checker gives up, and giving up fails. Test: a module of 150 small functions. Then the reference programs of `packages/cli/tests/programs/run.test.ts` can be one program again.
   - A review by an agent that did not write it, with one task: find an input for which the change turns a failure into "proven".

### Part 3: Everyday TypeScript

`packages/frontend/src/{statements,functions,compile,context,diagnostics}.ts`, `constructs/{name,loop,division}.ts`, `packages/lint`, the guide and `diagnostics.md`.

1. **`const { a, b: c } = value`.** One `let` per name, in the written order, each reading a field. A value that is no variable is bound first, once. Fields that a test of a union gives access to follow the rules of a normal read. Defaults, `...rest` and nested patterns stay S112, with a message that says what to write.
2. **Parameters:** `function f({ a, b }: Params)` and arrows. The parameter gets a generated name, and the body starts with those `let`s. The parameter's name appears in the theorem, so it comes from a fixed rule: `params`, or `params__1` when that is taken.
3. **`const [a, b] = pair`** stays rejected: Zodac has no lists of a fixed length. The message names `elementAt`.
4. **A top-level `const` with a literal,** exported or not, for whole numbers, booleans and fixed text with a type. The frontend puts the literal in place of the name, so the AST does not change, and `a / SCALE` divides by a literal. An imported constant is read from the file it comes from. Records, lists and computed values stay rejected with the text that names a function.
5. **Messages:** S108 for `.sort`, `.toSorted`, `forEach`, and S112 for `reduce` with an index. S112 for a tag used as a value.
6. New shapes for the random programs, each at 100%: `const-destructured`, `parameter-destructured`, `constant`.

### Part 4: The calendar

1. **`calendar.theorem.ts`,** a theorem file that ships with Zodac:

   | Function | Gives |
   | --- | --- |
   | `dayOf(year, month, day)` | The day, or null when there is no such date |
   | `dateOf(day)` | `{ year, month, day }` |
   | `weekdayOf(day)` | 0 for Sunday to 6, as `getUTCDay` |
   | `startOfMonth`, `endOfMonth`, `daysInMonth(year, month)` | |
   | `addMonths(day, n)`, `addYears(day, n)` | The last day of the month when it is shorter |

   A day is `Brand<bigint, 'Day'>`. The code is the one tested at plan time.
2. **How a project gets it:** `import { addMonths, type Day } from '@zodac/stdlib'`, like `min`. See Key Design Decision 1.
   - The file lives in `packages/stdlib/src/`, and `index.ts` exports it. Its generated Lean and proofs are a library of their own in this repository's Lean project, `Zodac`, which a project gets with Zodac. The module is `Zodac.Calendar`, so that a project can have a `Calendar` of its own.
   - The frontend turns the import into an `AstImport` of the module `Zodac.Calendar`, only when a file uses one of its names, so other modules keep their Lean. The names are taken only in files that import from it.
   - Everything that reads an import's AST from the project has to find this one in Zodac's own Lean package: `config.ts:169`, `lock.ts:95` and `:123`, `e2e.ts:74`, `properties/src/project.ts:16`, `mutation.ts:304`, and `sources.ts`, which describes the released libraries.
   - The random programs, the generator and the lint plugin learn the names.
3. **Rules proven in this repository** about the same file, beside it as `lean/Zodac/CalendarRules.lean`: the way there and back gives the same day, every weekday is 0 to 6 and the next day has the next one, every date has a month from 1 to 12 and a day that exists in it, and `addMonths` gives the date the rule says. They are proven and not registered as properties, because `verify` would then fail until the developer has signed them. Registering them is open.
4. **Converters** in `@zodac/stdlib/edge`, for code outside theorem files: `dayFromText('2026-12-28')`, `textFromDay`, `dayFromDate(date, timeZone)`, `dateFromDay`. Tested against `Intl` in several zones, and not proven.
5. **Two imports side by side (S134).** This comes first in the part, as the calendar is not worth much without it. A module's table is today the last import's table and then its own functions (`lean/StatementCheck/Check.lean:436-450`, `Table.extends_append` in `lean/Semantics/Fuel.lean:311`).
   - The table becomes: the last import's table, then the functions of the other imports it does not hold, in their order, then the module's own. Where every import is held already, that is the table of today, so existing Lean does not change.
   - The checker computes the expected table from the ASTs, as now, and compares. A new lemma shows that an import's table extends the joined one: a name found in it is found with the same body.
   - Two imports that declare the same name stay S116.
   - At most three attempts. If it fails, stop and show the developer, as decision 2 was made for it.
6. **The guide** gets a section on dates: days, instants, where the time zone is decided, business days with `range`, `filter` and `weekdayOf`, and an example with pay periods.
7. A random test over the years 1 to 9999 against `Date`, and the fixture `pay-periods.theorem.ts`: monthly, half-monthly, weekly and bi-weekly.

## Success Criteria

1. Each item of the brief has a test, and each new form proves and agrees with Node.
2. `git diff` shows no change to the generated definitions of existing modules, and `zodac verify` reports 38 valid approvals.
3. The pay periods of the fixture compile, prove and agree with Node, without a calendar written by hand.
4. No share falls, and the new shapes prove at 100%.
5. The full gate passes, and after the commit `pnpm build` and the install test.

## Out of scope

- `Date`, `Temporal`, time zones and formatting inside a theorem file.
- `number`, fixed-length lists, destructuring with defaults or `...rest`.
- Constants that are records, lists or computed.
- Publishing. That is the next step, together with a getting-started page.

## Key Design Decisions

1. **The calendar is part of `@zodac/stdlib`, as a Lean module that ships proven.** [Migrate] The developer chose the import over a file that a project copies.
   **Options**: (a) a file the project copies; (b) an import from the library, with a place for each function in the AST and `eval`; (c) the same import, resolved to a module `Zodac.Calendar` in Zodac's Lean package. **Chose** (c): the user sees what (b) gives, and `eval` stays as it is.
   **Pulls in**: everyone who uses dates.
2. **The statement checker gets a limit per function, and accepts a table that joins two imports.** [Migrate] Decided by the developer, with one review for both.
   **Options**: (a) both; (b) only the limit, with imports ordered in a chain; (c) neither. **Chose** (a): the calendar can be imported beside any module.
   **Pulls in**: everyone who relies on a verdict.
3. **A constant appears as its value in Lean.** [Migrate] Decided by the developer.
   **Options**: (a) `boxes ≥ 12`: no change to the AST, and it can be a divisor; (b) `boxes ≥ MAX_BOXES`, with a definition of its own and a new part in the AST. **Chose** (a): a function without parameters still shows a name.
   **Pulls in**: everyone who writes theorem files.
4. **31 January plus one month is the last day of February.** [Migrate] Decided by the developer.
5. **Time zones stay outside the theorem file.** [Migrate] Settled in the brief.
6. **The statement checker looks up every imported and own function in the table a module calls through.** [Migrate] Decided by the developer after the review.
   **Options**: (a) the lookup in the checker; (b) rely on `verify`, which generates the files again and compares them. **Chose** (a): the checker then holds on its own, and it only rejects more.
   **Pulls in**: everyone who relies on a verdict.

## Open risks for the end-of-run review

- **A destructured parameter has a name the TypeScript does not have,** and it is visible in the theorem.
- **The rules about the calendar may take longer than the calendar.** The way back is the hard one. The fallback is to compute one cycle of 400 years, about four minutes in this repository's build and none in a project.

## Runbook

1. The developer approves this plan. Decisions 1 to 4 are in `roadmap/decision-log.csv`.
2. The staged proof fix is committed first.
3. Parts 1 to 4 in order. After each, its checks and a stop for the developer to commit.
4. The review of the statement checker comes after item 5 of part 4, over both changes, before the developer commits part 4.
5. `/simplify`, then the review in the two passes of `.claude/REVIEW-RISKS.md` over the whole change.
6. The full gate, the Progress section and the Final report.

## Progress

All four parts are built. The full gate passed on 2026-12-28, except the build and the install test, which pack committed Lean files and so run after the commit.

- **Proofs:** every function of the configured modules is proven, the calendar with 11 of 11 and the pay periods with 8 of 8. `lean/Golden` is unchanged and all 38 approvals are valid.
- **Random programs:** 350 instead of 325, so that every shape occurs at least 20 times. No share fell, and the three new shapes are at 100%.
- **Calendar:** the same as `Date` for all 3,652,059 days of the years 1 to 9999. Its rules are proven for every day.

Changed from the plan:

- **Limits (part 2):** the tactic gives each case its own limit, in place of an option in the generated file.
- **S134 (part 4)** is retired. Two imports whose module names end the same get lemmas with their whole names.
- **The calendar's rules** are proven, not registered as properties.
- **The parts were built without a stop between them,** as the developer asked, so they are not separate commits.

Found by the reviews:

- **`check-statements` alone could be deceived,** also before this plan: by a module that declares its own copy of an import's table, or by an AST that leaves out a function of an import. The checker now looks up every name (`lookupReason` in `lean/StatementCheck/Check.lean`). Six attacks are refused, and a second reviewer found no way past it.
- **Corrected:** mutation stopped at a constant such as `10_000n`; map entries could not be taken apart; a constant did not count in the guard of a recursion; a rejected constant was reported again wherever it was read.

Still open:

- A constant that another file imports is not mutated.
- A generic record or union declaration such as `Box<T>`, a lambda in a lambda that reads a field of its parameter, and a record with a function field can compile to Lean that does not build. A review found these in code this plan did not change; they were not run on the earlier version.
- `equals` on two `T | null` or two `Result` does not prove.
