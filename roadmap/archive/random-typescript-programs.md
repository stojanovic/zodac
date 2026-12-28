# Random TypeScript programs, part 1: the generator, the numbers and CI

From the brief `roadmap/prep/random-typescript-programs.md`. This is the first of two plans: fixing the proof limits needs the numbers this one produces.

## Summary

Random programs written like ordinary TypeScript go through every step, from compiling to the checked proof. The share proven per shape is committed, and CI fails when one falls. Two smaller problems found on the way are fixed too.

The highest decision class is **Migrate** (decision 1), which the developer settled in the brief.

### Current State

- Random programs are written as a syntax tree and only compare Node with the interpreter (`packages/drt/src/generate.ts:115`).
- Whether ordinary TypeScript compiles, builds and proves is checked on hand-written examples only.
- `zodac mutate --runs 1000` can run out of memory.
- The examples a person judges can give the answer away when a rule has several parts.

### Target State

- `pnpm programs check` runs 200 programs with 53 shapes, and CI and the weekly run use it.
- `packages/cli/programs/shares.json` holds the share proven per shape. It can only go down with the developer's decision.
- Drawing property inputs keeps about 26 MB instead of 487 MB for the wallet, with identical inputs.
- An example names the part of the rule it shows, and broken and correct cases show the same mix of parts.

### Measured at plan time

| What | Result |
| --- | --- |
| 51 shapes, one function each, on commit `c0eeb0a` | 13 of 53 functions rejected |
| The same on the current code | 4 rejected: three documented limits, and `every(...) && some(...)`, which is **new** |
| 60 small programs through the whole path, 4 workers | about 30 seconds, a third of them with a failed proof |

So 200 programs take about 2 minutes on this machine. CI has 10.

## Architecture Overview

```
seed ─► generateProgram ─► TypeScript source
                              │ compileFiles ────────► rejected     fails CI
                              │ renderModules
                              │ lean: definitions ───► unbuilt      fails CI
                              │ lean: proofs, with placeholders for failed ones
                              │ check-statements ────► refuses a proof Lean accepts: fails CI
                              │                        else proven / unproven / blocked, per function
                              │ Node against drt-eval ► disagrees   fails CI
                              ▼
                       tally per shape ─► shares.json ─► lower than before: fails CI
```

- **Not a `zodac` command.** Everything is in `packages/cli/src/programs/`, which the CLI's `main.ts` does not import, so the packed CLI does not contain it.
- **Lean without Lake.** `verdicts` builds each module separately, one after another, once one fails. The run starts `lean` itself, several at a time, and reuses the placeholder code of `verify`.
- **Only `check-statements` says "proven".** The run never decides that itself.
- `random-typescript-programs.contracts.md` pins every export the steps share, and `random-typescript-programs.shapes.theorem.ts.txt` has a working example of every shape.

## Implementation Plan

### Step s1: The world a random program is written in ✅ COMPLETED (2026-12-25)

Names, types and expressions, which every shape uses. Alone in its step because a mistake here would show up as a fault of every shape.

```yaml step
id: s1
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  Build the parts that write pieces of a random TypeScript program in Zodac's subset. roadmap/random-typescript-programs.contracts.md pins every export of random.ts, words.ts, program.ts and world.ts, and lists the rules of the subset that are easy to break. Implement exactly those four sections.

  1. random.ts, words.ts and program.ts as pinned. LEAN_WORDS is written out as text: copy the words of packages/frontend/src/lean-tokens.json and do not import that file. NOUNS, VERBS and ADJECTIVES hold no word that RESERVED_NAMES of @zodac/frontend has, and none that clashes with a JavaScript keyword.
  2. world.ts as pinned. A combined name such as chargeInvoice must not be reserved either: check it against RESERVED_NAMES and pick again.
  3. printProgram imports from @zodac/stdlib exactly the names the program's text uses, types with the `type` modifier, sorted. It prints no import when there are none.

  Tests (compile with compileFiles of @zodac/frontend in a temporary directory; link packages/stdlib as node_modules/@zodac/stdlib in it, which is enough for the import to resolve):
  - randomFrom gives the same sequence for the same parts, pinned by a few literal numbers, and another for other parts.
  - Every word of NOUNS, VERBS and ADJECTIVES is accepted as a field's name, and every word of LEAN_WORDS is rejected with S116.
  - For 200 seeds, a world that declares a function returning world.int, one returning world.bool and one returning world.value of a record, a nullable, an array and each kind of union, all over a scope with a record parameter, prints a program the frontend accepts without a diagnostic.
  - without removes a function, what uses it through another function, and the types nothing needs any more, and keeps the rest in order.
files:
  create:
    - packages/cli/src/programs/random.ts
    - packages/cli/src/programs/words.ts
    - packages/cli/src/programs/program.ts
    - packages/cli/src/programs/world.ts
    - packages/cli/tests/programs/random.test.ts
    - packages/cli/tests/programs/words.test.ts
    - packages/cli/tests/programs/program.test.ts
    - packages/cli/tests/programs/world.test.ts
  modify: []
tests:
  - packages/cli/tests/programs/random.test.ts
  - packages/cli/tests/programs/words.test.ts
  - packages/cli/tests/programs/program.test.ts
  - packages/cli/tests/programs/world.test.ts
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/cli/tests/programs/shapes.theorem.ts.txt
    - docs/writing-theorem-files.md
    - packages/frontend/src/lean-tokens.json
    - packages/frontend/src/diagnostics.ts
    - packages/frontend/src/index.ts
    - packages/frontend/src/compile.ts
    - packages/frontend/tests/guide.test.ts
    - packages/cli/package.json
  patterns: "guide.test.ts compiles source text with the frontend and reports formatted diagnostics."
```

### Step s2: Build and judge many programs, each on its own ✅ COMPLETED (2026-12-25)

Goes around Lake: `verdicts` builds every module on its own, one after another, once one of them fails. Starting `lean` directly took about 30 seconds for 60 programs with 4 workers at plan time, a third of them with a failed proof.

```yaml step
id: s2
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  Build packages/cli/src/programs/build.ts, whose exports roadmap/random-typescript-programs.contracts.md pins under "build.ts". It compiles the generated Lean of many independent programs with `lean` itself and judges each with Zodac's own check-statements.

  First, in packages/cli/src/placeholder.ts: export compileCopy, blame, startLean and the types Compiled and Options, and give Options an optional `timeout?: number` in milliseconds, which reaches spawn through runProgram (spawn kills the process, and the run's code is then null). In packages/cli/src/lake.ts give RunOptions the same optional field. Nothing else in those two files changes: verify gives the same results as before.

  buildPrograms, for each source, with at most `workers` programs at a time:
  1. Under options.dir make `source` and `built`. In `source` write <Module/Path>.lean, <Module/Path>/Equiv.lean and <Module/Path>.ast.json, and link lean-toolchain of options.lean into `source`, because `lean` is elan's proxy and picks the version from its working directory.
  2. Compile the definitions: `lean --json --root=<source> -o <built>/<Module/Path>.olean <source>/<Module/Path>.lean`, with cwd `source` and LEAN_PATH = `built` + the path delimiter + toolProject(options.lean).leanPath. A non-zero code is { kind: 'unbuilt', error: the first error's text with its line }.
  3. Compile the proofs with compileCopy(built, { target, log: '' }, { cwd: source, env, timeout }). With an empty log it compiles the original first, then replaces each failed proof by a placeholder until the file compiles, and returns the errors of the proofs it replaced. When it returns undefined although no time ran out, Lean stopped for something that is not one proof, such as text it cannot parse: { kind: 'unbuilt' } with the first error of compiling Equiv.lean.
  4. Run <toolProject(options.lean).dir>/.lake/build/bin/check-statements on <source>/<Module/Path>.ast.json and the module, one process per program, with the same LEAN_PATH, and read it with checkedVerdicts. brokenProofs(source, target, errors) names the rejected functions, and blame turns the checker's verdicts into the final ones. Before the first program, build the checker once with lakeBuild(options.lean, ['@zodac/check-statements']).
  5. JudgedFunction: `rejected` is the message of a function whose own proof Lean rejected. `refused` holds the checker's reasons when it refuses a proof that Lean accepts. `blockedBy` holds the names after "depends on unproven ". The checker decides `proven`; no path in this file may report a function as proven that the checker did not.
  A process that passes timeLimitMs gives { kind: 'timeout' } with its stage. A missing `lean` throws. A checker that fails for another reason than an unproven function throws CheckError.

  Tests, with real Lean and sources rendered by renderModules from small programs written in the test:
  - Of four programs in one call, one proves, one has a function with a rejected proof (sumOf(xs.filter(f), g) with a generic sumOf is a known one) and a caller of it, one has definitions that do not build (change the rendered text), and one has an Equiv.lean Lean cannot parse. Each gets its own result, the caller has blockedBy with the rejected function's name, and the first is proven.
  - A renderer that swaps the branches of an `if` is noticed: swapping them in the rendered definitions gives an unproven function.
  - timeLimitMs 1 gives a timeout for the definitions.
  - The existing cases of placeholder.test.ts and verify.test.ts pass unchanged. In placeholder.test.ts add one case: compileCopy with a timeout of 1 returns undefined.
files:
  create:
    - packages/cli/src/programs/build.ts
    - packages/cli/tests/programs/build.test.ts
  modify:
    - packages/cli/src/placeholder.ts
    - packages/cli/src/lake.ts
    - packages/cli/tests/placeholder.test.ts
tests:
  - packages/cli/tests/programs/build.test.ts
  - packages/cli/tests/placeholder.test.ts
  - packages/cli/tests/verify.test.ts
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/cli/src/placeholder.ts
    - packages/cli/src/lake.ts
    - packages/cli/src/statements.ts
    - packages/cli/src/generate.ts
    - packages/cli/src/report.ts
    - packages/cli/src/lock.ts
    - packages/cli/src/config.ts
    - packages/properties/src/lean-project.ts
    - packages/cli/tests/placeholder.test.ts
    - packages/cli/tests/verify.test.ts
    - packages/cli/tests/lean-project.ts
    - packages/frontend/src/index.ts
  patterns: "recheck in placeholder.ts does steps 3 and 4 for modules of a project, one after another."
```

### Step s3: Drawing property inputs keeps no history in memory ✅ COMPLETED (2026-12-25)

Measured at plan time: the inputs of the 28 wallet theorems keep 487 MB alive, and 26 MB after this change, with identical inputs. One mutation run of `Golden.CreditWallet.Money` at 1,000 runs peaks at 2.4 GB of live memory against a limit of 4 GB.

```yaml step
id: s3
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  `zodac mutate --runs 1000` can run out of memory. The cause is in packages/properties/src/inputs.ts: inputsFor returns fc.gen().map(...), and fast-check gives every mapped value a property fc.cloneMethod whose getter keeps the generator's whole history, so each drawn input keeps every attempt made for it. fast-check adds that property only when the mapped value has none and is extensible (valueMapper in its MapArbitrary).

  Change it so that a drawn input holds nothing but its values, and so that every input stays exactly the same for the same seed:
  1. In inputsFor, the array the mapper returns carries its own non-enumerable fc.cloneMethod, a function that returns a plain copy. All three places that return an array go through one helper.
  2. In requestsFor, each sampled array is copied with a spread, so that what callers get has no extra property.
  3. The comment above PATIENCE says that each try is kept in memory until the last input is drawn. That is no longer true: say what PATIENCE is still for, which is the time spent on hypotheses nothing meets. Its value does not change, because it decides which inputs are drawn.

  Tests:
  - The inputs of a spec with hypotheses, for one seed and 200 runs, are the same as before the change. Write this test first, against the unchanged code, with the sha256 of the inputs' JSON as a literal, then make the change.
  - What requestsFor returns has no own property fc.cloneMethod.
  - An input releases its history: hold the drawn arrays, hold the values the mapper saw only through a WeakRef, and check after a garbage collection that they are gone. If `gc` is not available in the test process, turn it on with node:v8 setFlagsFromString('--expose-gc') and node:vm runInNewContext('gc').
files:
  create: []
  modify:
    - packages/properties/src/inputs.ts
    - packages/properties/tests/inputs.test.ts
tests:
  - packages/properties/tests/inputs.test.ts
context:
  read:
    - packages/properties/src/inputs.ts
    - packages/properties/tests/inputs.test.ts
    - packages/properties/src/runner.ts
    - packages/codec/src/index.ts
  patterns: "The test \"the same seed gives the same inputs, another seed gives others\" in inputs.test.ts."
```

### Step s4: Every part of a statement reaches the saved results ✅ COMPLETED (2026-12-25)

First half of the examples fix: Lean already names the part a case shows, and that name gets lost on the way.

```yaml step
id: s4
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  A statement can be a conjunction. For a case that holds, property-run shows one conjunct only, and a mutant's kill is saved without the name of the conjunct it shows. Give both to the callers.

  1. lean/PropertyRun/Evaluate.lean, private def step: with `each`, a case with outcome "held" gets one more key, "parts": a JSON array with an object {"conjunct","sides"} for every conjunct the input reached whose sides are not empty, in the order of the statement, one per conjunct (the items of a list give the same conjunct again: keep the first). The keys "conjunct" and "sides" stay as they are, and so does every other outcome. Without `each` nothing changes.
  2. packages/properties/src/runner.ts: Case gets `readonly parts?: readonly { readonly conjunct: string; readonly sides: string }[]`.
  3. packages/properties/src/mutation.ts: Kill gets `readonly conjunct: string`, the one its counterexample already carries.

  Tests:
  - lean/PropertyRun/Tests.lean: the cases pinned there with outcome "held" get their parts, and a new one covers a statement with three conjuncts of which one shows no sides and one repeats over a list.
  - packages/properties/tests/mutation.test.ts: a kill of a property with several conjuncts names the one that is false.
  - packages/cli/tests/results.test.ts only if a saved kill is written out there.
files:
  create: []
  modify:
    - lean/PropertyRun/Evaluate.lean
    - lean/PropertyRun/Tests.lean
    - packages/properties/src/runner.ts
    - packages/properties/src/mutation.ts
    - packages/properties/tests/runner.test.ts
    - packages/properties/tests/mutation.test.ts
    - packages/cli/tests/results.test.ts
tests:
  - lean/PropertyRun/Tests.lean
  - packages/properties/tests/runner.test.ts
  - packages/properties/tests/mutation.test.ts
  - packages/cli/tests/results.test.ts
context:
  read:
    - lean/PropertyRun/Evaluate.lean
    - lean/PropertyRun/Decode.lean
    - lean/PropertyRun/Compile.lean
    - lean/PropertyRun/Tests.lean
    - packages/properties/src/runner.ts
    - packages/properties/src/mutation.ts
    - packages/properties/tests/runner.test.ts
    - packages/properties/tests/mutation.test.ts
    - packages/cli/tests/results.test.ts
    - packages/cli/src/results.ts
    - lean/Golden/CreditWallet/Properties.lean
  patterns: "failingCase and equivalence in PropertyRun/Tests.lean pin the JSON of cases."
```

### Step s5: The committed shares ✅ COMPLETED (2026-12-25)

Pure functions, so that every rule about a share that falls can be tested without Lean.

```yaml step
id: s5
wave: 1
complexity: complex
class: undo
dependsOn: []
goal: |
  Build packages/cli/src/programs/shares.ts as roadmap/random-typescript-programs.contracts.md pins it under "shares.ts". It holds the rules for the committed share of proven functions per shape. The user decided that a share may go down only with their own decision.

  - parseShares accepts exactly the documented keys and throws an Error that names the problem otherwise: another version, a negative or fractional number, more proven than judged, an unknown key.
  - renderShares sorts the shapes by name, indents by 2 and ends with a line break, and parseShares reads it back unchanged.
  - Shares are compared by cross-multiplying whole numbers. A shape with judged 0 has no share: it counts as gone.
  - fallen's text reads `union-switch: 20 of 24 proven, before 24 of 24`, or `union-switch: no longer generated, before 24 of 24`.
  - updated and undecided as pinned. undecided compares `current` with the base commit's file: a shape whose share is lower than at the base needs a `decision` that is in developerDecisions and is not the one the base has for that shape. The same decision may cover several shapes. A shape that is new needs nothing.

  Test every rule, among them: a share that falls by one function of 24, an equal share with other numbers (12 of 24 and 25 of 50), a shape that is gone with and without an entry in `removed`, a decision copied from the base, a decision no developer closed, and a share that rises and loses its old decision.
files:
  create:
    - packages/cli/src/programs/shares.ts
    - packages/cli/tests/programs/shares.test.ts
  modify: []
tests:
  - packages/cli/tests/programs/shares.test.ts
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/governance/src/registry.ts
  patterns: "parseRegistry in registry.ts: unknown keys are rejected, and each error names the path."
```

### Step s6: Shapes over values ✅ COMPLETED (2026-12-25)

The shapes the first trial ran into are here and in s7, beside ordinary ones. Split by theme so that two agents can work at the same time.

```yaml step
id: s6
wave: 2
complexity: complex
class: undo
dependsOn: [s1]
goal: |
  Write packages/cli/src/programs/shapes-values.ts with VALUE_SHAPES, one ShapeWriter for each of the 29 shapes roadmap/random-typescript-programs.contracts.md lists under it. The reference file packages/cli/tests/programs/shapes.theorem.ts.txt has one accepted example of each, under a comment with the shape's name. Keep the structure of the example, which is what the shape is about, and vary the types, the names, the number of variants and the expressions through the world. Never import a list shape: a shape that needs a function of another shape gets it with world.use.

  Tests, for each shape and 60 seeds: a world with that shape alone (its writer looks shapes up in VALUE_SHAPES) prints a program the frontend accepts without a diagnostic, compiled as in world.test.ts. The function it returns has that shape's name. Over the seeds at least 10 different texts come out. Also check that VALUE_SHAPES has exactly the 29 names, each once, and that every name has an example in the reference file.
  When a seed fails, print the program and the diagnostics, so that the cause can be read from the test's output.
files:
  create:
    - packages/cli/src/programs/shapes-values.ts
    - packages/cli/tests/programs/shapes-values.test.ts
  modify: []
tests:
  - packages/cli/tests/programs/shapes-values.test.ts
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/cli/tests/programs/shapes.theorem.ts.txt
    - docs/writing-theorem-files.md
    - packages/cli/src/programs/random.ts
    - packages/cli/src/programs/words.ts
    - packages/cli/src/programs/program.ts
    - packages/cli/src/programs/world.ts
    - packages/cli/tests/programs/world.test.ts
    - packages/frontend/src/index.ts
  patterns: "world.test.ts compiles a printed program and checks for diagnostics."
```

### Step s7: Shapes over lists, maps and calls ✅ COMPLETED (2026-12-25)

```yaml step
id: s7
wave: 2
complexity: complex
class: undo
dependsOn: [s1]
goal: |
  Write packages/cli/src/programs/shapes-lists.ts with LIST_SHAPES, one ShapeWriter for each of the 24 shapes roadmap/random-typescript-programs.contracts.md lists under it. The reference file packages/cli/tests/programs/shapes.theorem.ts.txt has one accepted example of each, under a comment with the shape's name. Keep the structure of the example, which is what the shape is about, and vary the types, the names, the number of variants and the expressions through the world.

  Some of these shapes build on a value shape, such as call-chain, or array-of-unions on union-tag-if. Another agent writes those at the same time in shapes-values.ts, so do not import that file. When a list shape needs a value shape, ask world.use for it by name, and in the test let the world's writer answer for a missing value shape with a small stand-in that writes one fixed function of that shape. The parameters world.use returns decide how the function is called, so no list shape may assume more than FunctionDecl says.

  A recursion must pass a smaller value: the tail from uncons, or n - 1n below a guard. A countdown must not multiply its accumulator by itself, because the random inputs can be large; adding it to itself is fine.

  Tests as for the value shapes: for each shape and 60 seeds, a world with that shape alone prints a program the frontend accepts without a diagnostic, the function has the shape's name, at least 10 different texts come out over the seeds, and LIST_SHAPES has exactly the 24 names, each once and each with an example in the reference file.
  When a seed fails, print the program and the diagnostics, so that the cause can be read from the test's output.
files:
  create:
    - packages/cli/src/programs/shapes-lists.ts
    - packages/cli/tests/programs/shapes-lists.test.ts
  modify: []
tests:
  - packages/cli/tests/programs/shapes-lists.test.ts
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/cli/tests/programs/shapes.theorem.ts.txt
    - docs/writing-theorem-files.md
    - packages/cli/src/programs/random.ts
    - packages/cli/src/programs/words.ts
    - packages/cli/src/programs/program.ts
    - packages/cli/src/programs/world.ts
    - packages/cli/tests/programs/world.test.ts
    - packages/frontend/src/index.ts
  patterns: "world.test.ts compiles a printed program and checks for diagnostics."
```

### Step s8: Examples name the part they show ✅ COMPLETED (2026-12-25)

Second half of the examples fix. A person who judges must not be able to tell a broken case from the part it shows.

```yaml step
id: s8
wave: 2
complexity: complex
class: undo
dependsOn: [s4]
goal: |
  `zodac property examples` prints cases for a person to judge, some from the real code and some from changed code, and nothing may tell them apart. For a statement with several parts (a conjunction), a real case always shows the first part and a broken one the part that is false, so the part gives the answer away, and it is not named.

  1. packages/governance/src/examples.ts:
     - HeldCase gets `readonly parts?: readonly { readonly part: string; readonly sides: string }[]` in place of `sides`, KilledCase gets `readonly part: string`, and Example and PrintedExamples get `readonly part: string` between input and sides. The id is the hash of the key, the part and the sides.
     - Choosing: the killed cases are picked as today. Then list the parts to show: the parts of the picked kills in their order, each once, followed by every other part of the held cases in the order they first appear. The real case for slot i shows part i of that list, starting again at the end, and is the best unused input that has this part, by the ordering of today (nearest sides first, then rank). When no unused input has the part, the slot takes the best one with any part. No input is used twice.
     - Held cases without parts are left out, as those without sides are today. Both notes stay.
  2. packages/cli/src/property.ts: heldCases passes the parts of each case (conjunct becomes part), savedKills passes the conjunct as part, and alike keeps a held case when it has parts.
  3. docs/properties.md, section "Judging examples": the JSON example and the text name `part`, the part of the statement the sides belong to.
  4. packages/governance/commands/property.md, step 6: "Show every case's input, the part it is about and its sides".

  Tests:
  - packages/governance/tests/examples.test.ts: update for the new fields. Add: with kills that all show part "b" of a, b and c, real cases show "b" first and then the others; with no kills, the parts take turns; a statement with one part behaves as before.
  - packages/cli/tests/property.test.ts: the printed keys are id, input, part, sides. Add a property with three parts to its project if there is none, and check that the parts shown by the killed cases are also shown by real ones.
files:
  create: []
  modify:
    - packages/governance/src/examples.ts
    - packages/governance/tests/examples.test.ts
    - packages/governance/commands/property.md
    - packages/cli/src/property.ts
    - packages/cli/tests/property.test.ts
    - docs/properties.md
tests:
  - packages/governance/tests/examples.test.ts
  - packages/governance/tests/agents.test.ts
  - packages/cli/tests/property.test.ts
context:
  read:
    - packages/governance/src/examples.ts
    - packages/governance/tests/examples.test.ts
    - packages/governance/commands/property.md
    - packages/governance/tests/agents.test.ts
    - packages/cli/src/property.ts
    - packages/cli/tests/property.test.ts
    - packages/properties/src/runner.ts
    - packages/properties/src/mutation.ts
    - docs/properties.md
  patterns: "exampleCases already picks by rank and by nearest sides. Keep its order of the printed cases."
```

### Step s9: A lowered share needs a decision ✅ COMPLETED (2026-12-25)

Runs in the quick CI job, because it reads two files and needs no Lean.

```yaml step
id: s9
wave: 2
complexity: complex
class: undo
dependsOn: [s5]
goal: |
  Write scripts/programs-shares.mjs, run as `node scripts/programs-shares.mjs --base <commit>`. It checks that packages/cli/programs/shares.json lowers no share compared with the base commit, unless a decision of the developer is named for it.

  - The base is read with `git show <commit>:packages/cli/programs/shares.json`. An empty base or one of zeros only (the first push of a branch) checks nothing and exits 0. A base commit without the file exits 0, and one git cannot read exits 2 with git's message: tell the two apart with `git cat-file -e <commit>^{commit}`.
  - When the base has the file and the working tree does not, that is a problem: exit 1.
  - developerDecisions are the ids in roadmap/decision-log.csv whose row has event closed and decided_by developer, and that no later row supersedes with event reversed. Read it with readRows of scripts/decision-log.mjs.
  - The comparison is undecided from packages/cli/src/programs/shares.ts, imported directly: Node runs the TypeScript, as scripts/drt-ci.test.mjs does. Print each problem on a line and exit 1, or print "no share is lower than at <commit>" and exit 0.
  - Export the pure parts for the test, and run main only when the file is the program, as scripts/drt-ci.mjs does.

  Test in scripts/programs-shares.test.mjs with a temporary git repository: a lowered share without a decision, with a decision of an agent, with one of the developer, with a reversed one, a deleted file, no base, and a base without the file.
files:
  create:
    - scripts/programs-shares.mjs
    - scripts/programs-shares.test.mjs
  modify: []
tests:
  - scripts/programs-shares.test.mjs
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/cli/src/programs/shares.ts
    - scripts/decision-log.mjs
    - scripts/drt-ci.mjs
    - scripts/drt-ci.test.mjs
    - scripts/decision-log.test.mjs
    - vitest.config.mts
  patterns: "drt-ci.mjs for the shape of a script with exported pure parts."
```

### Step s10: Whole programs, and making a failing one small ✅ COMPLETED (2026-12-25)

```yaml step
id: s10
wave: 3
complexity: complex
class: undo
dependsOn: [s6, s7]
goal: |
  Write packages/cli/src/programs/generate.ts and packages/cli/src/programs/shrink.ts as roadmap/random-typescript-programs.contracts.md pins them.

  generate.ts: SHAPES is the names of VALUE_SHAPES and then LIST_SHAPES, and the world's writer looks a shape up in both. The deck decides the shapes of a program from the seed and its index alone.
  shrink.ts: tries to remove each function with without(program, name), last first, keeps the smaller program when it still fails, and starts again until a whole round removes nothing. It never returns a program without functions.

  Tests:
  - 300 programs of one seed compile with the frontend in one compileFiles call without a diagnostic. This is the first time value and list shapes meet, so a failure is a mistake in one of them: print the program and the diagnostics. You may correct shapes-values.ts, shapes-lists.ts and world.ts for that, and the test of the file you correct has to stay green.
  - generateProgram(seed, 17) alone equals the 17th of a run, and the text of two pinned programs is the same twice.
  - In 200 programs every shape is written at least 20 times.
  - No program has a function named twice, and each function's shape is in SHAPES.
  - shrink on a program whose check fails exactly when one named function is there returns that function and what it needs, and it calls the check no more than once per function and round.
files:
  create:
    - packages/cli/src/programs/generate.ts
    - packages/cli/src/programs/shrink.ts
    - packages/cli/tests/programs/generate.test.ts
    - packages/cli/tests/programs/shrink.test.ts
  modify:
    - packages/cli/src/programs/shapes-values.ts
    - packages/cli/src/programs/shapes-lists.ts
    - packages/cli/src/programs/world.ts
    - packages/cli/tests/programs/shapes-values.test.ts
    - packages/cli/tests/programs/shapes-lists.test.ts
    - packages/cli/tests/programs/world.test.ts
tests:
  - packages/cli/tests/programs/generate.test.ts
  - packages/cli/tests/programs/shrink.test.ts
  - packages/cli/tests/programs/shapes-values.test.ts
  - packages/cli/tests/programs/shapes-lists.test.ts
  - packages/cli/tests/programs/world.test.ts
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/cli/tests/programs/shapes.theorem.ts.txt
    - docs/writing-theorem-files.md
    - packages/cli/src/programs/random.ts
    - packages/cli/src/programs/words.ts
    - packages/cli/src/programs/program.ts
    - packages/cli/src/programs/world.ts
    - packages/cli/src/programs/shapes-values.ts
    - packages/cli/src/programs/shapes-lists.ts
    - packages/cli/tests/programs/world.test.ts
    - packages/cli/tests/programs/shapes-values.test.ts
    - packages/cli/tests/programs/shapes-lists.test.ts
  patterns: "world.test.ts compiles a printed program and checks for diagnostics."
```

### Step s11: The whole path, and saved failures ✅ COMPLETED (2026-12-25)

```yaml step
id: s11
wave: 4
complexity: complex
class: undo
dependsOn: [s2, s10]
goal: |
  Write packages/cli/src/programs/run.ts and packages/cli/src/programs/regressions.ts as roadmap/random-typescript-programs.contracts.md pins them.

  runPrograms, in one temporary directory it removes afterwards:
  1. Writes each source as <id>.theorem.ts and links packages/stdlib as node_modules/@zodac/stdlib beside them.
  2. Compiles all of them with one compileFiles call. A program with diagnostics is 'rejected', with the formatted diagnostics as detail. diagnostics[].file says which program one belongs to.
  3. Renders the rest with one renderModules call, as modules named Programs.<id>. That call throws when any module cannot be rendered. Then render them one at a time, and the one that throws is 'unbuilt'.
  4. Runs buildPrograms. 'unbuilt' and 'timeout' pass through; a timeout lists the shapes of its functions.
  5. For every program whose definitions build, also after a timeout of its proofs, runs runEndToEnd of @zodac/drt with the source, the AST file, options.lean, options.runs, options.seed and options.nodes, at most options.workers at a time. Any disagreement makes the program 'disagrees', whatever its proofs say, with the function, the arguments and each side's outcome as detail.
  6. When the checker refuses a proof Lean accepts, in any function of the program, the program is 'refused', with the function and the reason. That is a fault of Zodac.
  7. Otherwise the program is 'judged'. Only functions named in `shapes` are listed. The compiler lifts an arrow function into a function of its own, named <parent>__lambda<n>: a proof rejected there counts as the parent's own. So a function is 'unproven' when its own proof or that of one of its lifted functions was rejected, 'blocked' when it only depends on another unproven function, and 'proven' otherwise.

  acceptedLeanWords compiles one type per word with that word as a field's name, all files in one compileFiles call, and returns the words without an S116. As a field's name every word is valid TypeScript, also `if` and `else`.

  regressions.ts as pinned. loadPrograms returns nothing when the directory does not exist, sorted by file name otherwise.

  Tests with real Lean, in one or two runs so that they stay under a minute:
  - The reference file packages/cli/tests/programs/shapes.theorem.ts.txt as one Runnable with a shape for each function: every function is proven except those of brand-passed, every-some, filtered-to-generic, branching-map-inside and two-empty-maps, which are unproven. Nothing is blocked.
  - 12 programs of generateProgram give no 'rejected', 'unbuilt', 'refused', 'disagrees' or 'timeout'. If one does, find out whether the generator or Zodac is wrong. A mistake of the generator means this step is blocked, with the program in your report. A fault of Zodac must not be hidden: leave that program out of the test by its seed, and report it with its source.
  - A caller of an unproven function is 'blocked', and a function whose lifted arrow has the rejected proof is 'unproven'.
  - A source with a type error is 'rejected', and the programs beside it keep their results.
  - acceptedLeanWords is empty.
  - A saved failure is read back with the same source, and saving it twice makes one file.
files:
  create:
    - packages/cli/src/programs/run.ts
    - packages/cli/src/programs/regressions.ts
    - packages/cli/tests/programs/run.test.ts
    - packages/cli/tests/programs/regressions.test.ts
  modify: []
tests:
  - packages/cli/tests/programs/run.test.ts
  - packages/cli/tests/programs/regressions.test.ts
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/cli/tests/programs/shapes.theorem.ts.txt
    - packages/cli/src/programs/build.ts
    - packages/cli/src/programs/generate.ts
    - packages/cli/src/programs/program.ts
    - packages/cli/src/programs/words.ts
    - packages/cli/tests/programs/build.test.ts
    - packages/cli/src/generate.ts
    - packages/cli/src/config.ts
    - packages/cli/src/nodes.ts
    - packages/drt/src/index.ts
    - packages/drt/src/e2e.ts
    - packages/frontend/src/index.ts
    - packages/frontend/src/compile.ts
  patterns: "build.test.ts renders sources and judges them with real Lean."
```

### Step s12: The command and its report ✅ COMPLETED (2026-12-25)

A command of this repository, not of the published CLI.

```yaml step
id: s12
wave: 5
complexity: standard
class: undo
dependsOn: [s5, s11]
goal: |
  Write packages/cli/src/programs/main.ts and packages/cli/src/programs/report.ts, and add the script "programs": "node packages/cli/src/programs/main.ts" to the root package.json. roadmap/random-typescript-programs.contracts.md has the parts it uses.

  Commands:
  - `check [--lean-project <dir>]` reads packages/cli/programs/shares.json for the seed and the number of programs, runs them, and exits 1 when a share fell compared with that file. It exits 2 when the file is missing and says to run update.
  - `sample --programs <n> --seed <n> [--lean-project <dir>]` runs without comparing shares.
  - `update [--programs <n>] [--seed <n>] [--decision <id>]` runs with the numbers of the committed file, or the given ones, and writes the file with updated from shares.ts. The first time, without a file, both numbers are required.
  Every command first runs the saved failures of packages/cli/programs/regressions and the check of the Lean words, and exits 1 when a program is 'rejected', 'unbuilt', 'refused' or 'disagrees', or when acceptedLeanWords is not empty: "'until' is a word Lean keeps for itself, and the frontend accepts it as a name". update writes nothing in that case. A usage error or a failure of the tooling exits 2.

  A failing generated program is made small with shrink, by running the smaller programs one at a time and asking for the same kind of failure, then saved with saveProgram. Print the path, the kind, the detail and the source. At most the first three failing programs are shrunk; the others are named by their index and seed.

  Fixed numbers: 50 random inputs per function, a time limit of 120 seconds per process, and as many workers as os.availableParallelism(), at most 8.

  report.ts: `programReport(run: { seed: number; programs: number; seconds: number; tally: Tally }): string` and `tallyOf(outcomes: readonly Outcome[]): Tally`. The report prints the seed, the programs and the seconds, then a table with a line per shape, sorted by share and then name: shape, written, proven, unproven, blocked, over time, share. The share is a whole percentage rounded down, so 100% is only printed when every judged function is proven. All text except the seconds is the same for two runs of one seed: print the line with the seconds last.

  Tests:
  - report.test.ts without Lean: the table, the order, the rounding, a shape with only blocked functions, and tallyOf for each kind of outcome.
  - main.test.ts: argument errors exit 2, and check without a file exits 2. One real run, `sample --programs 6 --seed 1`, exits 0, and a second one prints the same text except for the last line. Take the directory of the committed file and the saved failures from an optional environment variable ZODAC_PROGRAMS_DIR, so that the test never writes to the repository.
files:
  create:
    - packages/cli/src/programs/main.ts
    - packages/cli/src/programs/report.ts
    - packages/cli/tests/programs/main.test.ts
    - packages/cli/tests/programs/report.test.ts
  modify:
    - package.json
tests:
  - packages/cli/tests/programs/main.test.ts
  - packages/cli/tests/programs/report.test.ts
context:
  read:
    - roadmap/random-typescript-programs.contracts.md
    - packages/cli/src/programs/shares.ts
    - packages/cli/src/programs/run.ts
    - packages/cli/src/programs/regressions.ts
    - packages/cli/src/programs/generate.ts
    - packages/cli/src/programs/shrink.ts
    - packages/cli/src/programs/program.ts
    - packages/cli/src/programs/words.ts
    - packages/cli/src/args.ts
    - packages/cli/src/main.ts
    - packages/cli/src/nodes.ts
    - packages/cli/src/semantics.ts
    - package.json
  patterns: "main.ts of the CLI for the exit codes, and announcedNodes for the Node binaries."
```

### Step s13: CI, the weekly run and the documentation ✅ COMPLETED (2026-12-25)

The workflows have no test of their own; `scripts/drt-ci.test.mjs` covers the commands they run.

```yaml step
id: s13
wave: 6
complexity: standard
class: undo
dependsOn: [s9, s12]
goal: |
  Run the random programs in CI and weekly.

  1. scripts/drt-ci.mjs: after the `semantics` command add ['node', 'packages/cli/src/programs/main.ts', ...]. In CI that is `check`. With a weekly seed it is `sample --programs 2000 --seed <weeklySeed>`. Update scripts/drt-ci.test.mjs: the pinned lists, and the test that parses every command with the CLI's parseArgs, which must skip this one because it is not a zodac command.
  2. .github/workflows/ci.yml: in the step "Verify" of the job "checks", run `node scripts/programs-shares.mjs --base "$BASE"` after zodac verify in both branches of the case. Give the upload step of the DRT job a second path, packages/cli/programs/regressions/*.txt. Do the same in the upload step of .github/workflows/weekly.yml.
  3. CONTRIBUTING.md: a row for `pnpm programs check` and one for `pnpm programs update` in the table of commands. Under "Lint policy" or beside it, a short section "Shares of proven programs": what packages/cli/programs/shares.json holds, that CI fails when a share falls, that a share may go down only with a decision of the developer named with `--decision`, that an agent stops and asks, and that a saved failure in packages/cli/programs/regressions stays there after the fix. LEAN_WORDS in packages/cli/src/programs/words.ts has to be extended by hand when a new Lean version adds keywords.
  4. In the comment at the top of scripts/drt-ci.mjs, name the new command.
files:
  create: []
  modify:
    - scripts/drt-ci.mjs
    - scripts/drt-ci.test.mjs
    - .github/workflows/ci.yml
    - .github/workflows/weekly.yml
    - CONTRIBUTING.md
tests:
  - scripts/drt-ci.test.mjs
context:
  read:
    - scripts/drt-ci.mjs
    - scripts/drt-ci.test.mjs
    - scripts/programs-shares.mjs
    - .github/workflows/ci.yml
    - .github/workflows/weekly.yml
    - CONTRIBUTING.md
    - packages/cli/src/programs/main.ts
    - packages/cli/src/programs/words.ts
  patterns: "The existing commands in drt-ci.mjs, and how weeklySeed changes them."
```

## Success Criteria

1. Removing one word from `packages/frontend/src/lean-tokens.json` makes `pnpm programs check` fail and name that word.
2. Rendered Lean with the branches of an `if` swapped does not prove.
3. The shapes of the first trial are in the report, each with a count and a share: `union-passed-whole`, `union-field-switch`, `union-field-switch-after-check`, `null-check-returned`, `loop-from-empty`, `loop-from-null` and `head-and-tail-passed`.
4. The same seed gives the same report twice, except for the seconds.
5. A share that falls fails `check`, and a lowered share without a developer's decision fails the base check.
6. Every existing proof and approval stays valid, and `zodac compile --check` passes. Only decision 11 changes what `zodac.lock` hashes, and no generated file of the golden modules.
7. The inputs of a property test are the same as before for the same seed.

## Out of scope

- Fixing proof limits, also the new one. That is the second plan.
- The second outside trial, which follows the second plan.
- Text ids, lists inside unions, and a tag comparison inside an expression.
- Programs of several files, and programs that use `range`.
- The current generator of `zodac semantics` and its run.
- Any change to the semantics, the proof tactic or the statement checker, or to the renderer beyond decision 11.

## Key Design Decisions

1. **CI fails when the share proven of a shape falls, and a share may go down only with the developer's decision.** [Migrate]
   **Options**: (a) the developer decides, recorded in the decision log; (b) a written reason beside the number is enough; (c) never. **Settled by the developer**: (a), in the brief.
   **Pulls in**: everyone who changes the renderer, the semantics or the generator.
2. **Every command also fails when a program is rejected, does not build, gets different results in Node and Lean, or has a proof that Lean accepts and the checker refuses.** [Repair] Chose to fail over to count, because each of these is a fault of Zodac or the generator and never a proof limit. Commits us to correcting the generator whenever the subset changes.
3. **A function that only depends on an unproven one counts for no share.** [Repair] Chose "blocked", in a column of its own, over counting it as unproven, because one bad shape would lower the share of every shape that calls it. Commits us to reading the blocked column: a shape that is mostly blocked is hardly measured.
4. **A function over the time limit counts as not proven.** [Repair] Chose this over leaving it out, because a proof that became too slow would otherwise raise the share. The limit is 120 seconds per process, and Lean's own limit on work, which is the same on every machine, stops a proof long before.
5. **The generator says which shape it wrote.** [Undo] The syntax tree has lost the source form by the time it could be detected.
6. **A deck deals the shapes, six per program.** [Undo] Every shape appears about 23 times in 200 programs, so one function is about 4% of a share.
7. **The Lean words are written out a second time.** [Undo] Read from `lean-tokens.json`, a removed word would disappear from both sides. A new Lean version needs an edit in both places.
8. **Examples name the part they show, and correct cases show the parts of the broken ones first.** [Repair] Chose the same mix over naming the part alone, which would have made the hint clearer. The ids of all examples change, so answers written down before cannot be used again. Settled by the developer in the brief.
9. **The memory fix changes no input.** [Undo] A pinned hash of the inputs proves it. Fewer or other inputs would change what "tested" means.
10. **Commit `c0eeb0a` is measured by its Lean only.** [Undo] The current frontend, generator and runner use the old `translate`, semantics and `check-statements`, so both sides get the same programs.
11. **Several conditions of a `Checked` type render as propositions.** [Repair] Found by the first run: `{ n : Int // (0 ≤ n) && (n ≤ 100) }` made the checker refuse every function of the module, because it builds the predicate with `∧`. Chose to change the renderer over accepting both forms in the checker, which decides every "proven". Settled by the developer during the run. Commits us to `∧`, `∨` and `¬` in brands and their constructors, and to `&&`, `||` and `!` everywhere else.
12. **`f__correct` binds the parts of a function parameter together, in the parameter's own place.** [Repair] Found by the first 200 programs: with a parameter after the function value, the checker refused the theorem, because the renderer listed the function and its hypothesis last. Chose the renderer over the checker, as in decision 11. No golden file changes.
13. **Another seed or fewer programs needs a decision, and a decision has to be new.** [Repair] Found by the review: both could hide a share that fell, and any old decision of the developer was accepted. Chose to compare the log with the base commit's over checking what a decision is about. Commits us to recording the decision in the same change that lowers the share.
14. **The proof tactic, its lemmas and the renderer close the limits the programs found.** [Migrate] Approved by the developer, to be done in the main session and not in a second run. Only lemmas and proof steps were added to `Semantics`. The statement checker, the meaning of `eval` and what the theorems claim are unchanged, and the kernel checks every proof.
15. **A `Checked` condition compares its parameter with literals, and anything else is S136. A function type needs a parameter.** [Migrate] Accepted by the developer after the agent had chosen both. **Options**: (a) reject with a message; (b) teach the statement checker and the renderer these cases. Chose (a) because the checker decides every "proven", and allowing more later breaks no theorem file. A negative literal is one literal now, so a bound may be negative.
16. **A function type without parameters has its own code, S137, which says to pass the value.** [Repair] Asked for by the developer, because S112 does not say what to do. A declared function without parameters, such as `dayMs(): bigint`, stays allowed, and a test holds that.
17. **A `reduce` that starts from a narrower value than its accumulator binds the start at the accumulator's type.** [Repair] The definitions did not build before. Chose `let init__fold = start` over a type on every `fold` of the AST, which would change a format that three readers share.
18. **Null checks joined by `&&`, `||` and `!` narrow, as in TypeScript.** [Migrate] Asked for by the developer, who accepted the design and the limit after the agent had chosen them. The frontend writes one test per operand, nested, only when a later operand or a branch reads the name. **Options**: (a) this, which repeats the code several checks lead to; (b) keep one condition and add a cast to the AST for the narrowed reads, which Lean would have to be shown is safe. Chose (a) because it uses nodes that are already proven. S138 stops the repetition at 32 copies. Tag comparisons in a joined condition stay S135.
19. **A tag comparison is allowed anywhere a boolean fits.** [Migrate] Replaces the decision of phase 6 to reject it with S135 (D-20261225-ea1845). Approved by the developer, who accepted the details after the agent had chosen them: it is a `match` with `true` and `false`, a joined condition is taken apart as for null checks, with the same limit of 32 copies, and a union read through fields is bound first. S135 is retired. Chose this over a new AST node, because `match` is already proven.

## Open risks for the end-of-run review

- **CI time.** The estimate of 2 minutes is from this machine. If CI needs more than 10, lower the number of programs before the first commit of `shares.json`, or split the job.
- **A fault of Zodac found during the run.** Random programs may show a real bug. Agents report it and do not fix it. Options then: fix it first in the main session, or keep the program as a saved failure and hold back the CI step.
- **Steadiness of a share.** With about 23 functions per shape, any change to the generator moves shares by several percent, and lowering one needs a decision. If that turns out to be a burden, more programs per shape is the better answer than a tolerance.

## Wave Plan

| Wave | Steps | Why they are independent |
| --- | --- | --- |
| 1 | s1, s2, s3, s4, s5 | Five separate areas: writing source, judging Lean, drawing inputs, the parts of a statement, the rules for shares. |
| 2 | s6, s7, s8, s9 | Two halves of the shapes, the examples (needs s4), and the base check (needs s5). |
| 3 | s10 | Joins both halves of the shapes. |
| 4 | s11 | Joins the generator and the Lean part. |
| 5 | s12 | The command. |
| 6 | s13 | CI runs the command. |

Thirteen steps: 11 `complex`, because a mistake in a generator, a judge or a ratchet would go unnoticed, and 2 `standard` (s12, s13). The tree is checked after wave 2 and every later wave but the last.

## Affected Files Summary

| File | Steps |
| --- | --- |
| `.github/workflows/ci.yml` | s13 (modify) |
| `.github/workflows/weekly.yml` | s13 (modify) |
| `CONTRIBUTING.md` | s13 (modify) |
| `docs/properties.md` | s8 (modify) |
| `lean/PropertyRun/Evaluate.lean` | s4 (modify) |
| `lean/PropertyRun/Tests.lean` | s4 (modify) |
| `package.json` | s12 (modify) |
| `packages/cli/src/lake.ts` | s2 (modify) |
| `packages/cli/src/placeholder.ts` | s2 (modify) |
| `packages/cli/src/programs/build.ts` | s2 (create) |
| `packages/cli/src/programs/generate.ts` | s10 (create) |
| `packages/cli/src/programs/main.ts` | s12 (create) |
| `packages/cli/src/programs/program.ts` | s1 (create) |
| `packages/cli/src/programs/random.ts` | s1 (create) |
| `packages/cli/src/programs/regressions.ts` | s11 (create) |
| `packages/cli/src/programs/report.ts` | s12 (create) |
| `packages/cli/src/programs/run.ts` | s11 (create) |
| `packages/cli/src/programs/shapes-lists.ts` | s7 (create), s10 (modify) |
| `packages/cli/src/programs/shapes-values.ts` | s6 (create), s10 (modify) |
| `packages/cli/src/programs/shares.ts` | s5 (create) |
| `packages/cli/src/programs/shrink.ts` | s10 (create) |
| `packages/cli/src/programs/words.ts` | s1 (create) |
| `packages/cli/src/programs/world.ts` | s1 (create), s10 (modify) |
| `packages/cli/src/property.ts` | s8 (modify) |
| `packages/cli/tests/placeholder.test.ts` | s2 (modify) |
| `packages/cli/tests/programs/build.test.ts` | s2 (create) |
| `packages/cli/tests/programs/generate.test.ts` | s10 (create) |
| `packages/cli/tests/programs/main.test.ts` | s12 (create) |
| `packages/cli/tests/programs/program.test.ts` | s1 (create) |
| `packages/cli/tests/programs/random.test.ts` | s1 (create) |
| `packages/cli/tests/programs/regressions.test.ts` | s11 (create) |
| `packages/cli/tests/programs/report.test.ts` | s12 (create) |
| `packages/cli/tests/programs/run.test.ts` | s11 (create) |
| `packages/cli/tests/programs/shapes-lists.test.ts` | s7 (create), s10 (modify) |
| `packages/cli/tests/programs/shapes-values.test.ts` | s6 (create), s10 (modify) |
| `packages/cli/tests/programs/shares.test.ts` | s5 (create) |
| `packages/cli/tests/programs/shrink.test.ts` | s10 (create) |
| `packages/cli/tests/programs/words.test.ts` | s1 (create) |
| `packages/cli/tests/programs/world.test.ts` | s1 (create), s10 (modify) |
| `packages/cli/tests/property.test.ts` | s8 (modify) |
| `packages/cli/tests/results.test.ts` | s4 (modify) |
| `packages/governance/commands/property.md` | s8 (modify) |
| `packages/governance/src/examples.ts` | s8 (modify) |
| `packages/governance/tests/examples.test.ts` | s8 (modify) |
| `packages/properties/src/inputs.ts` | s3 (modify) |
| `packages/properties/src/mutation.ts` | s4 (modify) |
| `packages/properties/src/runner.ts` | s4 (modify) |
| `packages/properties/tests/inputs.test.ts` | s3 (modify) |
| `packages/properties/tests/mutation.test.ts` | s4 (modify) |
| `packages/properties/tests/runner.test.ts` | s4 (modify) |
| `scripts/drt-ci.mjs` | s13 (modify) |
| `scripts/drt-ci.test.mjs` | s13 (modify) |
| `scripts/programs-shares.mjs` | s9 (create) |
| `scripts/programs-shares.test.mjs` | s9 (create) |

The main session creates `packages/cli/programs/shares.json` after the run.

## Running the plan (main session)

Before the run:

1. Record decisions 1, 2, 3, 4 and 8 with `pnpm decision add`.
2. The developer starts the Workflow with `scriptPath: roadmap/workflows/random-typescript-programs.mjs`. No dependency has to be installed, and no permission changes.

After the run:

3. If `status` is `blocked` or `red`, fix the plan or the code, regenerate the script, and run it again with `args: { completed: <the returned results> }`. Read the `acceptance` report also on green.
4. Check that `pnpm zodac compile --config zodac.config.json --check` exits 0.
5. Copy `packages/governance/commands/property.md` over `.claude/commands/property.md`, which git ignores.
6. Try the success criteria no test covers: take `until` out of `lean-tokens.json`, run `pnpm programs sample --programs 6 --seed 1`, and put it back.
7. **The first numbers.** Run `pnpm programs update --programs 200 --seed 20261225`. If a program fails, stop: it is a fault of the generator or of Zodac.
8. **Before and after.** Extract commit `c0eeb0a` with `git archive c0eeb0a lean packages/frontend/src` into a temporary directory, build `Semantics Ast translate check-statements drt-eval` there with Lake, and run `pnpm programs sample --programs 200 --seed 20261225 --lean-project <that directory>/lean`. Write both shares per shape into the Progress section.
9. Rerun `zodac test` and `zodac mutate --runs 1000` for the golden modules, because their saved results are out of date, and run `mutate` on two modules at the same time to see that the memory holds.
10. Run `/simplify`, then review in the two passes of `.claude/REVIEW-RISKS.md`: `/code-review` at medium effort by a `model: sonnet` general-purpose agent, then one agent per risk category with changed files. Verify each finding, fix what matters, list the rest, run the touched checks again, and repeat the second pass over the files the fixes changed.
11. Record every decision an agent reports with `pnpm decision add`.
12. End with the Final report: Commit, Changes, Review first, Decisions, Problems. Never `git add` or `git commit`.
13. After the developer's commit, run `pnpm build`. It refuses to pack Lean files that differ from the last commit, so it cannot pass before.
14. Write the second plan from the numbers: the proof limits, most common first. When this plan is complete and the developer agrees, move it and its two reference files to `roadmap/archive/`, and delete its script.

## Progress

---
**Progress Update - The first run** (2026-12-25)

✅ Completed
- Steps s1 to s10. s11 wrote all its files and stopped at one failing test, which had found a fault of Zodac.

📝 Important notes:
- **The fault:** decision 11. The plan-time trial of the shapes missed it, because it compiled the proofs and did not run the checker on them. The main session fixed the renderer, with `examples/golden/fixtures/brands.theorem.ts` as the acceptance module `Acceptance.Brands`.
- **A refusal was counted as unproven,** and its reason was lost. It is now a failure of its own, `refused`.
- **Two shapes added,** `brand-parameter` and `brand-passed`: a `Checked` value passed to another function does not prove. That is a new proof limit, for the second plan.

🔍 Considerations for next steps:
- The frontend rejects `[1n, null]` where `readonly (bigint | null)[]` is expected (S112). It is valid TypeScript, and the generator avoids it.
- The memory fix needed more than the plan said: the draws in `inputs.ts` also use functions made once, because fast-check keeps every new one. Four pinned hashes show the same inputs.
---

---
**Progress Update - Step s1** (2026-12-25)

✅ Completed
- The world a random program is written in. Finished in the first run.

📝 Important notes:
- "Finished in the first run. See the plan's Progress section."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s2** (2026-12-25)

✅ Completed
- Build and judge many programs, each on its own. Finished in the first run.

📝 Important notes:
- "Finished in the first run. The main session then added the field refused."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s3** (2026-12-25)

✅ Completed
- Drawing property inputs keeps no history in memory. Finished in the first run.

📝 Important notes:
- "Finished in the first run. The draws also use functions made once, because fast-check keeps every new one."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s4** (2026-12-25)

✅ Completed
- Every part of a statement reaches the saved results. Finished in the first run.

📝 Important notes:
- "Finished in the first run."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s5** (2026-12-25)

✅ Completed
- The committed shares. Finished in the first run.

📝 Important notes:
- "Finished in the first run."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s6** (2026-12-25)

✅ Completed
- Shapes over values. Finished in the first run.

📝 Important notes:
- "Finished in the first run. The main session then added brand-parameter and brand-passed."

🔍 Considerations for next steps:
- None reported for this step beyond the first run's note on the new proof limit.
---

---
**Progress Update - Step s7** (2026-12-25)

✅ Completed
- Shapes over lists, maps and calls. Finished in the first run.

📝 Important notes:
- "Finished in the first run."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s8** (2026-12-25)

✅ Completed
- Examples name the part they show. Finished in the first run.

📝 Important notes:
- "Finished in the first run."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s9** (2026-12-25)

✅ Completed
- A lowered share needs a decision. Finished in the first run.

📝 Important notes:
- "Finished in the first run."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s10** (2026-12-25)

✅ Completed
- Whole programs, and making a failing one small. Finished in the first run.

📝 Important notes:
- "Finished in the first run."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s11** (2026-12-25)

✅ Completed
- The whole path, and saved failures. Its files were written in the first run, and all its tests now pass.

📝 Important notes:
- "Its files were finished in the first run. The fault of Zodac its test found is fixed (decision 11), and all its tests pass."

🔍 Considerations for next steps:
- None reported for this step.
---

---
**Progress Update - Step s12** (2026-12-25)

✅ Completed
- The command and its report. Files: `packages/cli/src/programs/main.ts`, `packages/cli/src/programs/report.ts`, `packages/cli/tests/programs/main.test.ts`, `packages/cli/tests/programs/report.test.ts`, `package.json`.
- Tests added or updated: 26. `step-test` on the two test files: 2 files and 26 tests passed. `step-check`: format (reformatted `report.test.ts`), lint, types of `packages/cli` and words passed.

📝 Important notes:
- "Not tested: shrinking and saving a failing generated program, and the line for an accepted Lean word. No test makes a generated program fail or a word be accepted, so that code is only type-checked and linted. Tests were written before the code, but I did not run them to see them fail first. step-test ran before step-check reformatted report.test.ts, and I did not run it again."
- "Choices the step left open:
  - When a saved failure or a Lean word fails, the generated programs still run, so one run reports everything. It then exits 1.
  - check does not compare shares when anything failed, and prints that. A failed program is missing from the tally, so its shapes would seem to have fallen.
  - update with failures does not write shares.json, but still saves the small failing programs in regressions/.
  - update when a share fell without --decision prints the report, then exits 2 with the error thrown by updated() in shares.ts, and writes nothing.
  - update refuses --lean-project, because the step lists it only for check and sample.
  - The default Lean project is this checkout's lean/, found from the file's own location and not from the current directory.
  - The table is sorted from the lowest share up, by the printed percentage. A shape with only blocked functions shows '-' and comes last.
  - A program over the time limit is counted in the table and is not a failure."

🔍 Considerations for next steps:
- The paths for shrinking and saving a failing program, and for an accepted Lean word, have no test.
---

---
**Progress Update - Step s13** (2026-12-25)

✅ Completed
- CI, the weekly run and the documentation. Files: `scripts/drt-ci.mjs`, `scripts/drt-ci.test.mjs`, `.github/workflows/ci.yml`, `.github/workflows/weekly.yml`, `CONTRIBUTING.md`.
- Tests added or updated: 4. `make step-test FILES="scripts/drt-ci.test.mjs"`: 1 file and 10 tests passed. `make step-check` on the five files: format, lint and words passed.

📝 Important notes:
- "No deviations from the plan. Not exercised here: the workflow YAML was only edited (step-check ran just the word list on it), and neither `programs check`/`sample` nor programs-shares.mjs was run. In the CI Verify step the shares check is chained with &&, so it is skipped when zodac verify fails. The CONTRIBUTING.md description of shares.json (seed, number of programs, share proven per shape of function) and of `--decision` is based on main.ts and programs-shares.mjs; shares.ts was outside the reading list and was not read. That the root package.json defines the `pnpm programs` script is assumed from the usage text in main.ts."

🔍 Considerations for next steps:
- The workflow changes have not run.
---

---
**Progress Update - The run** (2026-12-25)

✅ Completed
- Steps s1 to s13. The gate verdict is green, with no failures and no unexpected files.

📝 Important notes:
- The gate verdict lists no commands. The commands reported by s12 and s13 are in their entries above.
- No repair round is reported. The fixes made by the main session are in the entries for the first run, s2 and s6.
- The acceptance report has status `gaps`, with two findings of grade `note`. Both are declared deviations, not failures.
- **s12, untested paths (declared by the implementer):** shrinking and saving a failing program (`shrinkAndSave`, `MAX_SHRUNK = 3`) and the line for an accepted Lean word are in `main.ts`, but no test runs either. `shrink` and `saveProgram` each have their own tests. The step's test list does not ask for these cases. Success criterion 1 therefore rests on the manual check in item 6 of "Running the plan".
- **s13, `shares.json` does not exist yet:** both checks are wired in, and the plan leaves `packages/cli/programs/shares.json` to the main session. Until the file is committed, `programs check` exits 2 and the CI deep run fails. The base check reports nothing to compare as long as the base commit has no such file.

🔍 Considerations for next steps:
- Create and commit `packages/cli/programs/shares.json` (item 7 of "Running the plan").
- Do the manual check for success criterion 1 (item 6 of "Running the plan").
---

---
**Progress Update - The numbers and the review** (2026-12-25)

✅ Completed
- **The first shares:** `packages/cli/programs/shares.json`, 200 programs of seed 20261225. `pnpm programs check` takes about 2 minutes on this machine.
- **Before and after,** with the same programs, on the Lean of `c0eeb0a` and on today's:

  | | `c0eeb0a` | Now |
  | --- | --- | --- |
  | Programs the checker refused | 101 | 0 |
  | Shapes at 0% | 10 | 3 |
  | Shapes below 100% | 16 | 9 |

- **Without `until` in `lean-tokens.json`** the run exits 1 and names the word.
- **Memory:** four `zodac mutate --runs 1000` at the same time peak below 100 MB each. One run peaked at 2.4 GB before.
- The review in two passes, and a second pass over its fixes. Every finding that held in the code is fixed, except the ones below.

📝 Important notes:
- The second fault of Zodac (decision 12) is saved as three programs in `packages/cli/programs/regressions`.
- The reference shapes moved to `packages/cli/tests/programs/shapes.theorem.ts.txt`, because tests read them.

🔍 For the second plan:
- **Shapes below 100%:** `brand-passed` 0%, `filtered-to-generic` 0%, `two-empty-maps` 0%, `every-some` 8%, `branching-map-inside` 9%, `generic-call` 72%, `countdown` 82%, `record-build` and `union-build` 95%.
- **Faults that are older than this work,** found by the review:
  - A negative bound in a `Checked` condition (`n >= -100n`) makes `check-statements` throw. So do `n % 2n === 0n` and a boolean literal. The generator writes no such bound yet.
  - A function parameter without arguments renders Lean that does not parse.
  - A parameter named `hf` or `fv` beside a function parameter `f` clashes with the names the theorem adds.
- The frontend rejects `[1n, null]` where `readonly (bigint | null)[]` is expected.

🔍 Known limits:
- On a push to `main`, the base check compares with the previous push only. A lowered share that was pushed anyway passes on the next push.
- In judged examples, a part no broken case shows appears on correct cases only.
- Shrinking and saving a failing program ran for real on the 27 refused programs, and has no test.
---

---
**Progress Update - The proof limits** (2026-12-25)

✅ Completed
- **No second plan was needed.** Each shape failed for one cause, and the main session fixed them directly, with `examples/golden/fixtures/closed-limits.theorem.ts` as the acceptance module `Acceptance.ClosedLimits`.
- **57 of 59 shapes prove at 100%** in the committed sample. The other two, `function-chosen` and `function-passed-on`, were added to track limits that remain. `docs/render-rules.md` has a workaround for each.
- **Six shapes added:** `function-passed-on`, `function-chosen`, `booleans-compared`, `nullable-list`, `two-branching-maps` and `recursion-with-function`. A brand's lower bound can be negative.
- **A fault of the frontend,** found while testing: a callback that starts with a `const` got the type of that `const`, so a later use of its result was rejected or did not build.
- One review of the change. It found lists that did not build, countdowns that still failed and names that still clashed. These are fixed and in the acceptance module. The fixes made after the review are tested and were not reviewed again.
- **S137** names a function type without parameters and says to pass the value. A new test compiles a declared function without parameters and calls to it, one of them inside a callback.

🔍 Known gaps, not in a shape:
- In 300 programs of seed 909, one `result-error-switch` with four error variants reached Lean's limit on work.
- A recursion that swaps its function parameters does not prove.
- A long list literal that mixes calls, conditions and `null` can fail to prove.
- A checked value in a list where `T | null` is expected does not prove.
- `[x > 0n].map(...)` renders Lean that does not build.
---

---
**Progress Update - What the second outside trial found** (2026-12-25)

✅ Completed
- **The trial's five shapes prove, and a sixth did not:** after a null check, a call takes the checked value and its result is used. The programs missed it because their null checks were followed by arithmetic only, never by a call.
- **Three causes, all in the proofs and not in the statement checker.**
  - The proof split on the call's result before the nullable argument.
  - A callee's theorem did not match a plain `T` or `null` passed to a `T | null` parameter.
  - It did not match a boolean argument either, with or without a null check. The trial did not report this one.
- **Null checks before a call with a function or a generic value** are now case splits that the renderer writes.
- **Frontend:** a `reduce` with a wider accumulator than its start builds. A rejected field, tag or parameter name no longer causes errors on correct code that uses it.
- **Eight shapes added,** 67 at that point: `null-check-then-call`, `nullable-parameter`, `plain-to-nullable`, `boolean-parameter`, `boolean-passed`, `null-check-of-boolean`, `reduce-widened` and `null-check-in-callback`. The sample has 230 programs instead of 200, so each shape still comes at least 20 times. 65 shapes are at 100%.
- `examples/golden/fixtures/null-checks.theorem.ts` is the acceptance module `Acceptance.NullChecks`.

🔍 Known gaps:
- A null check on a generic `T | null` does not prove, and as stated it is false when `T` is itself nullable.
- A plain `T` passed to a `T | null` parameter of a function that also takes a function does not prove.
- These changes were not reviewed by a second agent.
---

---
**Progress Update - Null checks joined in one condition** (2026-12-25)

✅ Completed
- `if (a === null || b === null) return …` narrows both names. So do `&&`, `!`, `?:`, a condition used as a value (`a !== null && a > 3n`) and a condition inside a loop (`best === null || n < best`), also in a loop with several accumulators.
- A condition whose names nobody reads afterwards compiles as before.
- **Proofs:** a hint can start a loop from an untyped `null`, a field read moves inside an `if`, and a null check is found after several `const`s.
- **Three shapes added,** 70 in total: `two-null-checks`, `null-check-in-condition` and `loop-keeps-best`. The sample has 250 programs. 68 shapes are at 100%.
- Node and the evaluated AST agree on 2,000 inputs per function for every new pattern.

🔍 Known gaps:
- A null check on a field, `order.fees === null || …`, still needs a `const` first.
- These changes were not reviewed by a second agent.
---

---
**Progress Update - Tag comparisons as values** (2026-12-26)

✅ Completed
- **The outside trial passed** on `f9742a0`: 23 of 23 functions proven with nothing rewritten for the prover, and the 6 existing theorems about the function prove. Its only forced edits were one reserved name and four tag comparisons.
- **Those comparisons compile and prove now:** `return k.kind === 'a'`, `k.kind === 'a' && b`, `k.kind === 'a' && k.id === id` and `hold.status.kind === 'lifted'`. `examples/golden/fixtures/tag-checks.theorem.ts` is the acceptance module `Acceptance.TagChecks`.
- **A rendering fault,** found while testing: Lean took a number for `Nat` in a callback whose condition holds an inline `match`. Such a callback has typed binders now.
- **Three shapes added,** 73 in total: `tag-compared`, `tag-in-condition` and `tag-through-field`. The sample has 260 programs. 71 shapes are at 100%.
- Node and the evaluated AST agree on 2,000 inputs per function for the new patterns.
- The README starts with the problem and shows real output. The approval steps moved to `docs/properties.md`.

🔍 Known gaps:
- After one variant is ruled out, a `switch` over the others needs a `default`.
- A record literal with a tagged value inside, passed straight to a function, does not prove.
- `packages/cli/tests/placeholder.test.ts` compares inode numbers, and fails now and then where `/tmp` is a shared folder.
- These changes were not reviewed by a second agent.
---
