export const meta = {
  name: 'random-typescript-programs',
  description: 'Execute roadmap/random-typescript-programs.md: 6 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Wave 3' },
    { title: 'Wave 4' },
    { title: 'Wave 5' },
    { title: 'Wave 6' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/random-typescript-programs.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/random-typescript-programs.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Build the parts that write pieces of a random TypeScript program in Zodac's subset. roadmap/random-typescript-programs.contracts.md pins every export of random.ts, words.ts, program.ts and world.ts, and lists the rules of the subset that are easy to break. Implement exactly those four sections.\n\n1. random.ts, words.ts and program.ts as pinned. LEAN_WORDS is written out as text: copy the words of packages/frontend/src/lean-tokens.json and do not import that file. NOUNS, VERBS and ADJECTIVES hold no word that RESERVED_NAMES of @zodac/frontend has, and none that clashes with a JavaScript keyword.\n2. world.ts as pinned. A combined name such as chargeInvoice must not be reserved either: check it against RESERVED_NAMES and pick again.\n3. printProgram imports from @zodac/stdlib exactly the names the program's text uses, types with the `type` modifier, sorted. It prints no import when there are none.\n\nTests (compile with compileFiles of @zodac/frontend in a temporary directory; link packages/stdlib as node_modules/@zodac/stdlib in it, which is enough for the import to resolve):\n- randomFrom gives the same sequence for the same parts, pinned by a few literal numbers, and another for other parts.\n- Every word of NOUNS, VERBS and ADJECTIVES is accepted as a field's name, and every word of LEAN_WORDS is rejected with S116.\n- For 200 seeds, a world that declares a function returning world.int, one returning world.bool and one returning world.value of a record, a nullable, an array and each kind of union, all over a scope with a record parameter, prints a program the frontend accepts without a diagnostic.\n- without removes a function, what uses it through another function, and the types nothing needs any more, and keeps the rest in order.",
    "files": {
      "create": [
        "packages/cli/src/programs/random.ts",
        "packages/cli/src/programs/words.ts",
        "packages/cli/src/programs/program.ts",
        "packages/cli/src/programs/world.ts",
        "packages/cli/tests/programs/random.test.ts",
        "packages/cli/tests/programs/words.test.ts",
        "packages/cli/tests/programs/program.test.ts",
        "packages/cli/tests/programs/world.test.ts"
      ],
      "modify": []
    },
    "tests": [
      "packages/cli/tests/programs/random.test.ts",
      "packages/cli/tests/programs/words.test.ts",
      "packages/cli/tests/programs/program.test.ts",
      "packages/cli/tests/programs/world.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/cli/tests/programs/shapes.theorem.ts.txt",
        "docs/writing-theorem-files.md",
        "packages/frontend/src/lean-tokens.json",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/tests/guide.test.ts",
        "packages/cli/package.json"
      ],
      "patterns": "guide.test.ts compiles source text with the frontend and reports formatted diagnostics."
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Build packages/cli/src/programs/build.ts, whose exports roadmap/random-typescript-programs.contracts.md pins under \"build.ts\". It compiles the generated Lean of many independent programs with `lean` itself and judges each with Zodac's own check-statements.\n\nFirst, in packages/cli/src/placeholder.ts: export compileCopy, blame, startLean and the types Compiled and Options, and give Options an optional `timeout?: number` in milliseconds, which reaches spawn through runProgram (spawn kills the process, and the run's code is then null). In packages/cli/src/lake.ts give RunOptions the same optional field. Nothing else in those two files changes: verify gives the same results as before.\n\nbuildPrograms, for each source, with at most `workers` programs at a time:\n1. Under options.dir make `source` and `built`. In `source` write <Module/Path>.lean, <Module/Path>/Equiv.lean and <Module/Path>.ast.json, and link lean-toolchain of options.lean into `source`, because `lean` is elan's proxy and picks the version from its working directory.\n2. Compile the definitions: `lean --json --root=<source> -o <built>/<Module/Path>.olean <source>/<Module/Path>.lean`, with cwd `source` and LEAN_PATH = `built` + the path delimiter + toolProject(options.lean).leanPath. A non-zero code is { kind: 'unbuilt', error: the first error's text with its line }.\n3. Compile the proofs with compileCopy(built, { target, log: '' }, { cwd: source, env, timeout }). With an empty log it compiles the original first, then replaces each failed proof by a placeholder until the file compiles, and returns the errors of the proofs it replaced. When it returns undefined although no time ran out, Lean stopped for something that is not one proof, such as text it cannot parse: { kind: 'unbuilt' } with the first error of compiling Equiv.lean.\n4. Run <toolProject(options.lean).dir>/.lake/build/bin/check-statements on <source>/<Module/Path>.ast.json and the module, one process per program, with the same LEAN_PATH, and read it with checkedVerdicts. brokenProofs(source, target, errors) names the rejected functions, and blame turns the checker's verdicts into the final ones. Before the first program, build the checker once with lakeBuild(options.lean, ['@zodac/check-statements']).\n5. JudgedFunction: `rejected` is the message of a function whose own proof Lean rejected. `refused` holds the checker's reasons when it refuses a proof that Lean accepts. `blockedBy` holds the names after \"depends on unproven \". The checker decides `proven`; no path in this file may report a function as proven that the checker did not.\nA process that passes timeLimitMs gives { kind: 'timeout' } with its stage. A missing `lean` throws. A checker that fails for another reason than an unproven function throws CheckError.\n\nTests, with real Lean and sources rendered by renderModules from small programs written in the test:\n- Of four programs in one call, one proves, one has a function with a rejected proof (sumOf(xs.filter(f), g) with a generic sumOf is a known one) and a caller of it, one has definitions that do not build (change the rendered text), and one has an Equiv.lean Lean cannot parse. Each gets its own result, the caller has blockedBy with the rejected function's name, and the first is proven.\n- A renderer that swaps the branches of an `if` is noticed: swapping them in the rendered definitions gives an unproven function.\n- timeLimitMs 1 gives a timeout for the definitions.\n- The existing cases of placeholder.test.ts and verify.test.ts pass unchanged. In placeholder.test.ts add one case: compileCopy with a timeout of 1 returns undefined.",
    "files": {
      "create": [
        "packages/cli/src/programs/build.ts",
        "packages/cli/tests/programs/build.test.ts"
      ],
      "modify": [
        "packages/cli/src/placeholder.ts",
        "packages/cli/src/lake.ts",
        "packages/cli/tests/placeholder.test.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/programs/build.test.ts",
      "packages/cli/tests/placeholder.test.ts",
      "packages/cli/tests/verify.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/cli/src/placeholder.ts",
        "packages/cli/src/lake.ts",
        "packages/cli/src/statements.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/src/report.ts",
        "packages/cli/src/lock.ts",
        "packages/cli/src/config.ts",
        "packages/properties/src/lean-project.ts",
        "packages/cli/tests/placeholder.test.ts",
        "packages/cli/tests/verify.test.ts",
        "packages/cli/tests/lean-project.ts",
        "packages/frontend/src/index.ts"
      ],
      "patterns": "recheck in placeholder.ts does steps 3 and 4 for modules of a project, one after another."
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "`zodac mutate --runs 1000` can run out of memory. The cause is in packages/properties/src/inputs.ts: inputsFor returns fc.gen().map(...), and fast-check gives every mapped value a property fc.cloneMethod whose getter keeps the generator's whole history, so each drawn input keeps every attempt made for it. fast-check adds that property only when the mapped value has none and is extensible (valueMapper in its MapArbitrary).\n\nChange it so that a drawn input holds nothing but its values, and so that every input stays exactly the same for the same seed:\n1. In inputsFor, the array the mapper returns carries its own non-enumerable fc.cloneMethod, a function that returns a plain copy. All three places that return an array go through one helper.\n2. In requestsFor, each sampled array is copied with a spread, so that what callers get has no extra property.\n3. The comment above PATIENCE says that each try is kept in memory until the last input is drawn. That is no longer true: say what PATIENCE is still for, which is the time spent on hypotheses nothing meets. Its value does not change, because it decides which inputs are drawn.\n\nTests:\n- The inputs of a spec with hypotheses, for one seed and 200 runs, are the same as before the change. Write this test first, against the unchanged code, with the sha256 of the inputs' JSON as a literal, then make the change.\n- What requestsFor returns has no own property fc.cloneMethod.\n- An input releases its history: hold the drawn arrays, hold the values the mapper saw only through a WeakRef, and check after a garbage collection that they are gone. If `gc` is not available in the test process, turn it on with node:v8 setFlagsFromString('--expose-gc') and node:vm runInNewContext('gc').",
    "files": {
      "create": [],
      "modify": [
        "packages/properties/src/inputs.ts",
        "packages/properties/tests/inputs.test.ts"
      ]
    },
    "tests": [
      "packages/properties/tests/inputs.test.ts"
    ],
    "context": {
      "read": [
        "packages/properties/src/inputs.ts",
        "packages/properties/tests/inputs.test.ts",
        "packages/properties/src/runner.ts",
        "packages/codec/src/index.ts"
      ],
      "patterns": "The test \"the same seed gives the same inputs, another seed gives others\" in inputs.test.ts."
    }
  },
  {
    "id": "s4",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "A statement can be a conjunction. For a case that holds, property-run shows one conjunct only, and a mutant's kill is saved without the name of the conjunct it shows. Give both to the callers.\n\n1. lean/PropertyRun/Evaluate.lean, private def step: with `each`, a case with outcome \"held\" gets one more key, \"parts\": a JSON array with an object {\"conjunct\",\"sides\"} for every conjunct the input reached whose sides are not empty, in the order of the statement, one per conjunct (the items of a list give the same conjunct again: keep the first). The keys \"conjunct\" and \"sides\" stay as they are, and so does every other outcome. Without `each` nothing changes.\n2. packages/properties/src/runner.ts: Case gets `readonly parts?: readonly { readonly conjunct: string; readonly sides: string }[]`.\n3. packages/properties/src/mutation.ts: Kill gets `readonly conjunct: string`, the one its counterexample already carries.\n\nTests:\n- lean/PropertyRun/Tests.lean: the cases pinned there with outcome \"held\" get their parts, and a new one covers a statement with three conjuncts of which one shows no sides and one repeats over a list.\n- packages/properties/tests/mutation.test.ts: a kill of a property with several conjuncts names the one that is false.\n- packages/cli/tests/results.test.ts only if a saved kill is written out there.",
    "files": {
      "create": [],
      "modify": [
        "lean/PropertyRun/Evaluate.lean",
        "lean/PropertyRun/Tests.lean",
        "packages/properties/src/runner.ts",
        "packages/properties/src/mutation.ts",
        "packages/properties/tests/runner.test.ts",
        "packages/properties/tests/mutation.test.ts",
        "packages/cli/tests/results.test.ts"
      ]
    },
    "tests": [
      "lean/PropertyRun/Tests.lean",
      "packages/properties/tests/runner.test.ts",
      "packages/properties/tests/mutation.test.ts",
      "packages/cli/tests/results.test.ts"
    ],
    "context": {
      "read": [
        "lean/PropertyRun/Evaluate.lean",
        "lean/PropertyRun/Decode.lean",
        "lean/PropertyRun/Compile.lean",
        "lean/PropertyRun/Tests.lean",
        "packages/properties/src/runner.ts",
        "packages/properties/src/mutation.ts",
        "packages/properties/tests/runner.test.ts",
        "packages/properties/tests/mutation.test.ts",
        "packages/cli/tests/results.test.ts",
        "packages/cli/src/results.ts",
        "lean/Golden/CreditWallet/Properties.lean"
      ],
      "patterns": "failingCase and equivalence in PropertyRun/Tests.lean pin the JSON of cases."
    }
  },
  {
    "id": "s5",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Build packages/cli/src/programs/shares.ts as roadmap/random-typescript-programs.contracts.md pins it under \"shares.ts\". It holds the rules for the committed share of proven functions per shape. The user decided that a share may go down only with their own decision.\n\n- parseShares accepts exactly the documented keys and throws an Error that names the problem otherwise: another version, a negative or fractional number, more proven than judged, an unknown key.\n- renderShares sorts the shapes by name, indents by 2 and ends with a line break, and parseShares reads it back unchanged.\n- Shares are compared by cross-multiplying whole numbers. A shape with judged 0 has no share: it counts as gone.\n- fallen's text reads `union-switch: 20 of 24 proven, before 24 of 24`, or `union-switch: no longer generated, before 24 of 24`.\n- updated and undecided as pinned. undecided compares `current` with the base commit's file: a shape whose share is lower than at the base needs a `decision` that is in developerDecisions and is not the one the base has for that shape. The same decision may cover several shapes. A shape that is new needs nothing.\n\nTest every rule, among them: a share that falls by one function of 24, an equal share with other numbers (12 of 24 and 25 of 50), a shape that is gone with and without an entry in `removed`, a decision copied from the base, a decision no developer closed, and a share that rises and loses its old decision.",
    "files": {
      "create": [
        "packages/cli/src/programs/shares.ts",
        "packages/cli/tests/programs/shares.test.ts"
      ],
      "modify": []
    },
    "tests": [
      "packages/cli/tests/programs/shares.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/governance/src/registry.ts"
      ],
      "patterns": "parseRegistry in registry.ts: unknown keys are rejected, and each error names the path."
    }
  },
  {
    "id": "s6",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s1"
    ],
    "goal": "Write packages/cli/src/programs/shapes-values.ts with VALUE_SHAPES, one ShapeWriter for each of the 29 shapes roadmap/random-typescript-programs.contracts.md lists under it. The reference file packages/cli/tests/programs/shapes.theorem.ts.txt has one accepted example of each, under a comment with the shape's name. Keep the structure of the example, which is what the shape is about, and vary the types, the names, the number of variants and the expressions through the world. Never import a list shape: a shape that needs a function of another shape gets it with world.use.\n\nTests, for each shape and 60 seeds: a world with that shape alone (its writer looks shapes up in VALUE_SHAPES) prints a program the frontend accepts without a diagnostic, compiled as in world.test.ts. The function it returns has that shape's name. Over the seeds at least 10 different texts come out. Also check that VALUE_SHAPES has exactly the 29 names, each once, and that every name has an example in the reference file.\nWhen a seed fails, print the program and the diagnostics, so that the cause can be read from the test's output.",
    "files": {
      "create": [
        "packages/cli/src/programs/shapes-values.ts",
        "packages/cli/tests/programs/shapes-values.test.ts"
      ],
      "modify": []
    },
    "tests": [
      "packages/cli/tests/programs/shapes-values.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/cli/tests/programs/shapes.theorem.ts.txt",
        "docs/writing-theorem-files.md",
        "packages/cli/src/programs/random.ts",
        "packages/cli/src/programs/words.ts",
        "packages/cli/src/programs/program.ts",
        "packages/cli/src/programs/world.ts",
        "packages/cli/tests/programs/world.test.ts",
        "packages/frontend/src/index.ts"
      ],
      "patterns": "world.test.ts compiles a printed program and checks for diagnostics."
    }
  },
  {
    "id": "s7",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s1"
    ],
    "goal": "Write packages/cli/src/programs/shapes-lists.ts with LIST_SHAPES, one ShapeWriter for each of the 24 shapes roadmap/random-typescript-programs.contracts.md lists under it. The reference file packages/cli/tests/programs/shapes.theorem.ts.txt has one accepted example of each, under a comment with the shape's name. Keep the structure of the example, which is what the shape is about, and vary the types, the names, the number of variants and the expressions through the world.\n\nSome of these shapes build on a value shape, such as call-chain, or array-of-unions on union-tag-if. Another agent writes those at the same time in shapes-values.ts, so do not import that file. When a list shape needs a value shape, ask world.use for it by name, and in the test let the world's writer answer for a missing value shape with a small stand-in that writes one fixed function of that shape. The parameters world.use returns decide how the function is called, so no list shape may assume more than FunctionDecl says.\n\nA recursion must pass a smaller value: the tail from uncons, or n - 1n below a guard. A countdown must not multiply its accumulator by itself, because the random inputs can be large; adding it to itself is fine.\n\nTests as for the value shapes: for each shape and 60 seeds, a world with that shape alone prints a program the frontend accepts without a diagnostic, the function has the shape's name, at least 10 different texts come out over the seeds, and LIST_SHAPES has exactly the 24 names, each once and each with an example in the reference file.\nWhen a seed fails, print the program and the diagnostics, so that the cause can be read from the test's output.",
    "files": {
      "create": [
        "packages/cli/src/programs/shapes-lists.ts",
        "packages/cli/tests/programs/shapes-lists.test.ts"
      ],
      "modify": []
    },
    "tests": [
      "packages/cli/tests/programs/shapes-lists.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/cli/tests/programs/shapes.theorem.ts.txt",
        "docs/writing-theorem-files.md",
        "packages/cli/src/programs/random.ts",
        "packages/cli/src/programs/words.ts",
        "packages/cli/src/programs/program.ts",
        "packages/cli/src/programs/world.ts",
        "packages/cli/tests/programs/world.test.ts",
        "packages/frontend/src/index.ts"
      ],
      "patterns": "world.test.ts compiles a printed program and checks for diagnostics."
    }
  },
  {
    "id": "s8",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s4"
    ],
    "goal": "`zodac property examples` prints cases for a person to judge, some from the real code and some from changed code, and nothing may tell them apart. For a statement with several parts (a conjunction), a real case always shows the first part and a broken one the part that is false, so the part gives the answer away, and it is not named.\n\n1. packages/governance/src/examples.ts:\n   - HeldCase gets `readonly parts?: readonly { readonly part: string; readonly sides: string }[]` in place of `sides`, KilledCase gets `readonly part: string`, and Example and PrintedExamples get `readonly part: string` between input and sides. The id is the hash of the key, the part and the sides.\n   - Choosing: the killed cases are picked as today. Then list the parts to show: the parts of the picked kills in their order, each once, followed by every other part of the held cases in the order they first appear. The real case for slot i shows part i of that list, starting again at the end, and is the best unused input that has this part, by the ordering of today (nearest sides first, then rank). When no unused input has the part, the slot takes the best one with any part. No input is used twice.\n   - Held cases without parts are left out, as those without sides are today. Both notes stay.\n2. packages/cli/src/property.ts: heldCases passes the parts of each case (conjunct becomes part), savedKills passes the conjunct as part, and alike keeps a held case when it has parts.\n3. docs/properties.md, section \"Judging examples\": the JSON example and the text name `part`, the part of the statement the sides belong to.\n4. packages/governance/commands/property.md, step 6: \"Show every case's input, the part it is about and its sides\".\n\nTests:\n- packages/governance/tests/examples.test.ts: update for the new fields. Add: with kills that all show part \"b\" of a, b and c, real cases show \"b\" first and then the others; with no kills, the parts take turns; a statement with one part behaves as before.\n- packages/cli/tests/property.test.ts: the printed keys are id, input, part, sides. Add a property with three parts to its project if there is none, and check that the parts shown by the killed cases are also shown by real ones.",
    "files": {
      "create": [],
      "modify": [
        "packages/governance/src/examples.ts",
        "packages/governance/tests/examples.test.ts",
        "packages/governance/commands/property.md",
        "packages/cli/src/property.ts",
        "packages/cli/tests/property.test.ts",
        "docs/properties.md"
      ]
    },
    "tests": [
      "packages/governance/tests/examples.test.ts",
      "packages/governance/tests/agents.test.ts",
      "packages/cli/tests/property.test.ts"
    ],
    "context": {
      "read": [
        "packages/governance/src/examples.ts",
        "packages/governance/tests/examples.test.ts",
        "packages/governance/commands/property.md",
        "packages/governance/tests/agents.test.ts",
        "packages/cli/src/property.ts",
        "packages/cli/tests/property.test.ts",
        "packages/properties/src/runner.ts",
        "packages/properties/src/mutation.ts",
        "docs/properties.md"
      ],
      "patterns": "exampleCases already picks by rank and by nearest sides. Keep its order of the printed cases."
    }
  },
  {
    "id": "s9",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s5"
    ],
    "goal": "Write scripts/programs-shares.mjs, run as `node scripts/programs-shares.mjs --base <commit>`. It checks that packages/cli/programs/shares.json lowers no share compared with the base commit, unless a decision of the developer is named for it.\n\n- The base is read with `git show <commit>:packages/cli/programs/shares.json`. An empty base or one of zeros only (the first push of a branch) checks nothing and exits 0. A base commit without the file exits 0, and one git cannot read exits 2 with git's message: tell the two apart with `git cat-file -e <commit>^{commit}`.\n- When the base has the file and the working tree does not, that is a problem: exit 1.\n- developerDecisions are the ids in roadmap/decision-log.csv whose row has event closed and decided_by developer, and that no later row supersedes with event reversed. Read it with readRows of scripts/decision-log.mjs.\n- The comparison is undecided from packages/cli/src/programs/shares.ts, imported directly: Node runs the TypeScript, as scripts/drt-ci.test.mjs does. Print each problem on a line and exit 1, or print \"no share is lower than at <commit>\" and exit 0.\n- Export the pure parts for the test, and run main only when the file is the program, as scripts/drt-ci.mjs does.\n\nTest in scripts/programs-shares.test.mjs with a temporary git repository: a lowered share without a decision, with a decision of an agent, with one of the developer, with a reversed one, a deleted file, no base, and a base without the file.",
    "files": {
      "create": [
        "scripts/programs-shares.mjs",
        "scripts/programs-shares.test.mjs"
      ],
      "modify": []
    },
    "tests": [
      "scripts/programs-shares.test.mjs"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/cli/src/programs/shares.ts",
        "scripts/decision-log.mjs",
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs",
        "scripts/decision-log.test.mjs",
        "vitest.config.mts"
      ],
      "patterns": "drt-ci.mjs for the shape of a script with exported pure parts."
    }
  },
  {
    "id": "s10",
    "wave": 3,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s6",
      "s7"
    ],
    "goal": "Write packages/cli/src/programs/generate.ts and packages/cli/src/programs/shrink.ts as roadmap/random-typescript-programs.contracts.md pins them.\n\ngenerate.ts: SHAPES is the names of VALUE_SHAPES and then LIST_SHAPES, and the world's writer looks a shape up in both. The deck decides the shapes of a program from the seed and its index alone.\nshrink.ts: tries to remove each function with without(program, name), last first, keeps the smaller program when it still fails, and starts again until a whole round removes nothing. It never returns a program without functions.\n\nTests:\n- 300 programs of one seed compile with the frontend in one compileFiles call without a diagnostic. This is the first time value and list shapes meet, so a failure is a mistake in one of them: print the program and the diagnostics. You may correct shapes-values.ts, shapes-lists.ts and world.ts for that, and the test of the file you correct has to stay green.\n- generateProgram(seed, 17) alone equals the 17th of a run, and the text of two pinned programs is the same twice.\n- In 200 programs every shape is written at least 20 times.\n- No program has a function named twice, and each function's shape is in SHAPES.\n- shrink on a program whose check fails exactly when one named function is there returns that function and what it needs, and it calls the check no more than once per function and round.",
    "files": {
      "create": [
        "packages/cli/src/programs/generate.ts",
        "packages/cli/src/programs/shrink.ts",
        "packages/cli/tests/programs/generate.test.ts",
        "packages/cli/tests/programs/shrink.test.ts"
      ],
      "modify": [
        "packages/cli/src/programs/shapes-values.ts",
        "packages/cli/src/programs/shapes-lists.ts",
        "packages/cli/src/programs/world.ts",
        "packages/cli/tests/programs/shapes-values.test.ts",
        "packages/cli/tests/programs/shapes-lists.test.ts",
        "packages/cli/tests/programs/world.test.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/programs/generate.test.ts",
      "packages/cli/tests/programs/shrink.test.ts",
      "packages/cli/tests/programs/shapes-values.test.ts",
      "packages/cli/tests/programs/shapes-lists.test.ts",
      "packages/cli/tests/programs/world.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/cli/tests/programs/shapes.theorem.ts.txt",
        "docs/writing-theorem-files.md",
        "packages/cli/src/programs/random.ts",
        "packages/cli/src/programs/words.ts",
        "packages/cli/src/programs/program.ts",
        "packages/cli/src/programs/world.ts",
        "packages/cli/src/programs/shapes-values.ts",
        "packages/cli/src/programs/shapes-lists.ts",
        "packages/cli/tests/programs/world.test.ts",
        "packages/cli/tests/programs/shapes-values.test.ts",
        "packages/cli/tests/programs/shapes-lists.test.ts"
      ],
      "patterns": "world.test.ts compiles a printed program and checks for diagnostics."
    }
  },
  {
    "id": "s11",
    "wave": 4,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s2",
      "s10"
    ],
    "goal": "Write packages/cli/src/programs/run.ts and packages/cli/src/programs/regressions.ts as roadmap/random-typescript-programs.contracts.md pins them.\n\nrunPrograms, in one temporary directory it removes afterwards:\n1. Writes each source as <id>.theorem.ts and links packages/stdlib as node_modules/@zodac/stdlib beside them.\n2. Compiles all of them with one compileFiles call. A program with diagnostics is 'rejected', with the formatted diagnostics as detail. diagnostics[].file says which program one belongs to.\n3. Renders the rest with one renderModules call, as modules named Programs.<id>. That call throws when any module cannot be rendered. Then render them one at a time, and the one that throws is 'unbuilt'.\n4. Runs buildPrograms. 'unbuilt' and 'timeout' pass through; a timeout lists the shapes of its functions.\n5. For every program whose definitions build, also after a timeout of its proofs, runs runEndToEnd of @zodac/drt with the source, the AST file, options.lean, options.runs, options.seed and options.nodes, at most options.workers at a time. Any disagreement makes the program 'disagrees', whatever its proofs say, with the function, the arguments and each side's outcome as detail.\n6. When the checker refuses a proof Lean accepts, in any function of the program, the program is 'refused', with the function and the reason. That is a fault of Zodac.\n7. Otherwise the program is 'judged'. Only functions named in `shapes` are listed. The compiler lifts an arrow function into a function of its own, named <parent>__lambda<n>: a proof rejected there counts as the parent's own. So a function is 'unproven' when its own proof or that of one of its lifted functions was rejected, 'blocked' when it only depends on another unproven function, and 'proven' otherwise.\n\nacceptedLeanWords compiles one type per word with that word as a field's name, all files in one compileFiles call, and returns the words without an S116. As a field's name every word is valid TypeScript, also `if` and `else`.\n\nregressions.ts as pinned. loadPrograms returns nothing when the directory does not exist, sorted by file name otherwise.\n\nTests with real Lean, in one or two runs so that they stay under a minute:\n- The reference file packages/cli/tests/programs/shapes.theorem.ts.txt as one Runnable with a shape for each function: every function is proven except those of brand-passed, every-some, filtered-to-generic, branching-map-inside and two-empty-maps, which are unproven. Nothing is blocked.\n- 12 programs of generateProgram give no 'rejected', 'unbuilt', 'refused', 'disagrees' or 'timeout'. If one does, find out whether the generator or Zodac is wrong. A mistake of the generator means this step is blocked, with the program in your report. A fault of Zodac must not be hidden: leave that program out of the test by its seed, and report it with its source.\n- A caller of an unproven function is 'blocked', and a function whose lifted arrow has the rejected proof is 'unproven'.\n- A source with a type error is 'rejected', and the programs beside it keep their results.\n- acceptedLeanWords is empty.\n- A saved failure is read back with the same source, and saving it twice makes one file.",
    "files": {
      "create": [
        "packages/cli/src/programs/run.ts",
        "packages/cli/src/programs/regressions.ts",
        "packages/cli/tests/programs/run.test.ts",
        "packages/cli/tests/programs/regressions.test.ts"
      ],
      "modify": []
    },
    "tests": [
      "packages/cli/tests/programs/run.test.ts",
      "packages/cli/tests/programs/regressions.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/cli/tests/programs/shapes.theorem.ts.txt",
        "packages/cli/src/programs/build.ts",
        "packages/cli/src/programs/generate.ts",
        "packages/cli/src/programs/program.ts",
        "packages/cli/src/programs/words.ts",
        "packages/cli/tests/programs/build.test.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/src/config.ts",
        "packages/cli/src/nodes.ts",
        "packages/drt/src/index.ts",
        "packages/drt/src/e2e.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/compile.ts"
      ],
      "patterns": "build.test.ts renders sources and judges them with real Lean."
    }
  },
  {
    "id": "s12",
    "wave": 5,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s5",
      "s11"
    ],
    "goal": "Write packages/cli/src/programs/main.ts and packages/cli/src/programs/report.ts, and add the script \"programs\": \"node packages/cli/src/programs/main.ts\" to the root package.json. roadmap/random-typescript-programs.contracts.md has the parts it uses.\n\nCommands:\n- `check [--lean-project <dir>]` reads packages/cli/programs/shares.json for the seed and the number of programs, runs them, and exits 1 when a share fell compared with that file. It exits 2 when the file is missing and says to run update.\n- `sample --programs <n> --seed <n> [--lean-project <dir>]` runs without comparing shares.\n- `update [--programs <n>] [--seed <n>] [--decision <id>]` runs with the numbers of the committed file, or the given ones, and writes the file with updated from shares.ts. The first time, without a file, both numbers are required.\nEvery command first runs the saved failures of packages/cli/programs/regressions and the check of the Lean words, and exits 1 when a program is 'rejected', 'unbuilt', 'refused' or 'disagrees', or when acceptedLeanWords is not empty: \"'until' is a word Lean keeps for itself, and the frontend accepts it as a name\". update writes nothing in that case. A usage error or a failure of the tooling exits 2.\n\nA failing generated program is made small with shrink, by running the smaller programs one at a time and asking for the same kind of failure, then saved with saveProgram. Print the path, the kind, the detail and the source. At most the first three failing programs are shrunk; the others are named by their index and seed.\n\nFixed numbers: 50 random inputs per function, a time limit of 120 seconds per process, and as many workers as os.availableParallelism(), at most 8.\n\nreport.ts: `programReport(run: { seed: number; programs: number; seconds: number; tally: Tally }): string` and `tallyOf(outcomes: readonly Outcome[]): Tally`. The report prints the seed, the programs and the seconds, then a table with a line per shape, sorted by share and then name: shape, written, proven, unproven, blocked, over time, share. The share is a whole percentage rounded down, so 100% is only printed when every judged function is proven. All text except the seconds is the same for two runs of one seed: print the line with the seconds last.\n\nTests:\n- report.test.ts without Lean: the table, the order, the rounding, a shape with only blocked functions, and tallyOf for each kind of outcome.\n- main.test.ts: argument errors exit 2, and check without a file exits 2. One real run, `sample --programs 6 --seed 1`, exits 0, and a second one prints the same text except for the last line. Take the directory of the committed file and the saved failures from an optional environment variable ZODAC_PROGRAMS_DIR, so that the test never writes to the repository.",
    "files": {
      "create": [
        "packages/cli/src/programs/main.ts",
        "packages/cli/src/programs/report.ts",
        "packages/cli/tests/programs/main.test.ts",
        "packages/cli/tests/programs/report.test.ts"
      ],
      "modify": [
        "package.json"
      ]
    },
    "tests": [
      "packages/cli/tests/programs/main.test.ts",
      "packages/cli/tests/programs/report.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/random-typescript-programs.contracts.md",
        "packages/cli/src/programs/shares.ts",
        "packages/cli/src/programs/run.ts",
        "packages/cli/src/programs/regressions.ts",
        "packages/cli/src/programs/generate.ts",
        "packages/cli/src/programs/shrink.ts",
        "packages/cli/src/programs/program.ts",
        "packages/cli/src/programs/words.ts",
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/nodes.ts",
        "packages/cli/src/semantics.ts",
        "package.json"
      ],
      "patterns": "main.ts of the CLI for the exit codes, and announcedNodes for the Node binaries."
    }
  },
  {
    "id": "s13",
    "wave": 6,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s9",
      "s12"
    ],
    "goal": "Run the random programs in CI and weekly.\n\n1. scripts/drt-ci.mjs: after the `semantics` command add ['node', 'packages/cli/src/programs/main.ts', ...]. In CI that is `check`. With a weekly seed it is `sample --programs 2000 --seed <weeklySeed>`. Update scripts/drt-ci.test.mjs: the pinned lists, and the test that parses every command with the CLI's parseArgs, which must skip this one because it is not a zodac command.\n2. .github/workflows/ci.yml: in the step \"Verify\" of the job \"checks\", run `node scripts/programs-shares.mjs --base \"$BASE\"` after zodac verify in both branches of the case. Give the upload step of the DRT job a second path, packages/cli/programs/regressions/*.txt. Do the same in the upload step of .github/workflows/weekly.yml.\n3. CONTRIBUTING.md: a row for `pnpm programs check` and one for `pnpm programs update` in the table of commands. Under \"Lint policy\" or beside it, a short section \"Shares of proven programs\": what packages/cli/programs/shares.json holds, that CI fails when a share falls, that a share may go down only with a decision of the developer named with `--decision`, that an agent stops and asks, and that a saved failure in packages/cli/programs/regressions stays there after the fix. LEAN_WORDS in packages/cli/src/programs/words.ts has to be extended by hand when a new Lean version adds keywords.\n4. In the comment at the top of scripts/drt-ci.mjs, name the new command.",
    "files": {
      "create": [],
      "modify": [
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs",
        ".github/workflows/ci.yml",
        ".github/workflows/weekly.yml",
        "CONTRIBUTING.md"
      ]
    },
    "tests": [
      "scripts/drt-ci.test.mjs"
    ],
    "context": {
      "read": [
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs",
        "scripts/programs-shares.mjs",
        ".github/workflows/ci.yml",
        ".github/workflows/weekly.yml",
        "CONTRIBUTING.md",
        "packages/cli/src/programs/main.ts",
        "packages/cli/src/programs/words.ts"
      ],
      "patterns": "The existing commands in drt-ci.mjs, and how weeklySeed changes them."
    }
  }
]

// The plan's own files and the decision log: written before the run and perhaps not committed yet. Repairs may not touch them.
const BEFORE_RUN = [
  "roadmap/random-typescript-programs.md",
  "roadmap/random-typescript-programs.contracts.md",
  "packages/cli/tests/programs/shapes.theorem.ts.txt",
  "roadmap/workflows/random-typescript-programs.mjs",
  "roadmap/decision-log.csv",
  "docs/render-rules.md",
  "examples/golden/fixtures/brands.theorem.ts",
  "examples/golden/tests/patterns.test.ts",
  "lean/Acceptance/Brands.ast.json",
  "lean/Acceptance/Brands.lean",
  "lean/Acceptance/Brands/Equiv.lean",
  "lean/Acceptance/Tests.lean",
  "lean/Translate/Render.lean",
  "lean/Translate/Tests.lean",
  "zodac.lock"
]

// A rerun passes the previous run's returned `results` as args.completed; steps
// that finished `done` are skipped. Resume caching is no substitute: it
// re-runs every call after the first changed one, finished steps included.
const completed = new Map(
  ((typeof args !== 'undefined' && args?.completed) || []).filter((r) => r?.status === 'done').map((r) => [r.stepId, r])
)

// The tiers of .claude/STEP-COMPLEXITY.md. `complex` never names a model:
// inheriting is "current or better", pinning one could downgrade it.
const TIERS = {
  trivial: { model: 'sonnet', effort: 'medium' },
  standard: { effort: 'medium' },
  complex: { effort: 'high' },
}

const STEP_RESULT = {
  type: 'object',
  properties: {
    stepId: { type: 'string' },
    status: { enum: ['done', 'blocked'] },
    filesChanged: { type: 'array', items: { type: 'string' } },
    testsAddedOrUpdated: { type: 'number' },
    verifySummary: { type: 'string', description: 'make step-test summary lines verbatim' },
    checkSummary: { type: 'string', description: 'make step-check summary lines verbatim' },
    invariant: { type: 'string', description: 'complex steps only: the invariant preserved and the test that proves it' },
    deviations: { type: 'string' },
  },
  required: ['stepId', 'status', 'filesChanged', 'verifySummary', 'checkSummary'],
}

const GATE_VERDICT = {
  type: 'object',
  properties: {
    status: { enum: ['green', 'red'] },
    failures: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          check: { type: 'string' },
          error: { type: 'string' },
          suspectFiles: { type: 'array', items: { type: 'string' } },
        },
        required: ['check', 'error'],
      },
    },
    unexpectedFiles: { type: 'array', items: { type: 'string' } },
  },
  required: ['status', 'failures'],
}

const ACCEPTANCE_REPORT = {
  type: 'object',
  properties: {
    status: { enum: ['complete', 'gaps'] },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stepId: { type: 'string' },
          asked: { type: 'string' },
          found: { type: 'string' },
          files: { type: 'array', items: { type: 'string' } },
          grade: { enum: ['blocking', 'note'] },
        },
        required: ['stepId', 'asked', 'found', 'grade'],
      },
    },
  },
  required: ['status', 'findings'],
}

const SCRIBE_RESULT = {
  type: 'object',
  properties: {
    status: { enum: ['done', 'blocked'] },
    filesChanged: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' },
  },
  required: ['status', 'filesChanged', 'summary'],
}

const ownedFiles = (step) => [...(step.files.create ?? []), ...(step.files.modify ?? [])]
// step-test fails when nothing resolves, so a step without tests must not run it.
const verifyLine = (tests) =>
  tests?.length > 0
    ? `Verify with exactly: make step-test FILES="${tests.join(' ')}"`
    : 'This step has no scoped test: do not run make step-test; report "no scoped test, gate verifies" as your verifySummary.'
// Runs for every step, tests or not: step-test never sees the source files.
const checkLine = (step) =>
  `Before reporting, format and lint exactly your files and fix every error it reports: make step-check FILES="${ownedFiles(step).join(' ')}"`

// Unknown complexity is a typo, not a default: a silent fallback to standard
// would strip high effort off a risky step. Overlapping files within a wave
// would let two parallel implementers write the same file.
for (const step of STEPS) {
  if (step.complexity != null && !(step.complexity in TIERS)) {
    throw new Error(`step ${step.id}: unknown complexity "${step.complexity}"`)
  }
  const clash = STEPS.find(
    (other) => other !== step && other.wave === step.wave &&
      [...ownedFiles(other), ...(other.files.delete ?? [])].some((f) => [...ownedFiles(step), ...(step.files.delete ?? [])].includes(f))
  )
  if (clash) throw new Error(`wave ${step.wave}: steps ${step.id} and ${clash.id} share a file`)
}
// The tier is decided at plan time so it can be inspected: say what each step resolved to.
for (const step of STEPS) {
  const tier = step.complexity ?? 'standard'
  log(`${step.id} (wave ${step.wave}): ${tier}, model ${step.model ?? TIERS[tier].model ?? 'inherited'}, effort ${TIERS[tier].effort}`)
}

const implementerOpts = ({ step, label, phaseTitle }) => {
  const tier = step?.complexity ?? 'standard'
  const opts = {
    label,
    phase: phaseTitle,
    agentType: tier === 'complex' ? 'implementer-complex' : 'implementer',
    schema: STEP_RESULT,
    ...TIERS[tier],
  }
  if (step?.model) opts.model = step.model
  return opts
}

const implementPrompt = (step) =>
  [
    `Implement step ${step.id} of the agent plan ${PLAN}.`,
    `Goal: ${step.goal}`,
    `Files you may create: ${JSON.stringify(step.files.create ?? [])}`,
    `Files you may modify: ${JSON.stringify(step.files.modify ?? [])}`,
    `Read first, and nothing beyond it: ${JSON.stringify(step.context.read)}.`,
    step.context.patterns ? `Pattern to follow: ${step.context.patterns}` : '',
    verifyLine(step.tests),
    checkLine(step),
    'Your agent definition carries the standing rules: TDD, file discipline, step-test and step-check only, 3 attempts, blocked over improvising.',
  ]
    .filter(Boolean)
    .join('\n')

// The gate always checks the whole repo: the Lean library and the packages import
// each other's output (the AST JSON, the codec), so a change in one can break another
// no step touched.
const expectedFiles = STEPS.flatMap((s) => [...ownedFiles(s), ...(s.files.delete ?? [])])

const gatePrompt = [
  `All implementation waves of ${PLAN} have finished. This is the final gate.`,
  `Expected changed files: ${JSON.stringify(expectedFiles)}`,
  `Changed before the run by the main session, so expected too: ${JSON.stringify(BEFORE_RUN)}`,
  'Run the full gate per your agent definition, pnpm build included, and return the structured verdict.',
  'pnpm build refuses to pack Lean files that differ from the last commit, and this plan changes some before the developer commits. When that refusal is its only error, it is planned: do not count it as a failure. Any other error of pnpm build is one.',
].join('\n')

// The run is one unattended pass, so it checks the tree at wave boundaries rather
// than only at the end: a slip in an early wave would otherwise surface after
// every later step had built on it. Small plans skip it; the final gate is enough.
const WAVE_CHECK_MIN_STEPS = 8
const filesThroughWave = (wave) => STEPS.filter((s) => s.wave <= wave).flatMap((s) => [...ownedFiles(s), ...(s.files.delete ?? [])])
const waveCheckPrompt = (wave) => {
  const files = filesThroughWave(wave)
  return [
    `Wave ${wave} of ${PLAN} has finished and later waves build on it. This is a wave-boundary check, not the final gate.`,
    `Expected changed files so far: ${JSON.stringify(files)}`,
    `Changed before the run by the main session, so expected too: ${JSON.stringify(BEFORE_RUN)}`,
    'Run every check in your agent definition except pnpm build, which the final gate runs; that is planned, so do not report it as skipped.',
    'Return the structured verdict.',
  ].join('\n')
}

// A changed output can break a test no step lists. Repair agents may edit those
// when the gate names them; any other file outside the plan stays off limits.
// Lean files are not in this set: a theorem that stops proving is not a test to update.
const TEST_FILE = /\.(test|spec)\.[cm]?[tj]sx?$/
const repairableFile = (p) => expectedFiles.includes(p) || TEST_FILE.test(p)

// The gate proves the tree is healthy and says nothing about whether a step
// delivered its whole goal. Acceptance runs AFTER the gate so its findings join
// the same repair round rather than buying a second one. It reads the steps from
// the plan itself, in groups: one agent cannot read a hundred goals against the tree.
const ACCEPTANCE_GROUP_SIZE = 15
const acceptanceGroups = []
for (let i = 0; i < STEPS.length; i += ACCEPTANCE_GROUP_SIZE) acceptanceGroups.push(STEPS.slice(i, i + ACCEPTANCE_GROUP_SIZE).map((s) => s.id))
const acceptancePrompt = ({ ids, first, stepResults, verdict }) =>
  [
    `All implementation waves of ${PLAN} have finished and the gate has run.`,
    'Check step coverage per your agent definition: which planned obligations the tree does not contain.',
    `Check ONLY these steps; other agents cover the rest: ${JSON.stringify(ids)}.`,
    `Read each of those steps' goal and file lists from its yaml step block in ${PLAN} (find it with "id: <step id>"), and the plan's out-of-scope section.`,
    first ? 'You also own the plan-level check: read the Success Criteria section and report a criterion no step delivers.' : 'Skip the Success Criteria section; another agent owns it.',
    `What each implementer reported: ${JSON.stringify(
      stepResults
        .filter((r) => ids.includes(r.stepId))
        .map(({ stepId, status, filesChanged, deviations }) => ({ stepId, status, filesChanged, deviations }))
    )}`,
    `Gate verdict: ${verdict ? verdict.status : 'lost'}; failures: ${JSON.stringify(verdict?.failures ?? [])}`,
  ].join('\n')
// A lost group makes the whole report lost: half a coverage check is not clean.
const runAcceptance = async (stepResults, verdict, phaseTitle, tag) => {
  const reports = await parallel(
    acceptanceGroups.map((ids, i) => () =>
      agent(acceptancePrompt({ ids, first: i === 0, stepResults, verdict }), {
        label: `${tag}-${i + 1}`,
        phase: phaseTitle,
        agentType: 'acceptance',
        schema: ACCEPTANCE_REPORT,
      })
    )
  )
  if (reports.some((r) => !r)) return null
  const findings = reports.flatMap((r) => r.findings)
  return { status: findings.length > 0 ? 'gaps' : 'complete', findings }
}

// One repair round for a set of gate failures. Failures sharing a file merge into
// one agent, because one file often fails several checks and parallel agents must
// own disjoint files. A failure pinned on nothing repairable is left for the main session.
const repairGateFailures = async ({ failures, phaseTitle, tag }) => {
  const repairable = failures
    .map((f) => ({ ...f, files: (f.suspectFiles ?? []).filter(repairableFile) }))
    .filter((f) => f.files.length > 0)
  if (repairable.length < failures.length) {
    log(`${tag}: ${failures.length - repairable.length} failure(s) not attributable to plan or test files, left for the main session`)
  }
  const groups = []
  for (const f of repairable) {
    const overlapping = groups.filter((g) => g.files.some((p) => f.files.includes(p)))
    const merged = {
      failures: [f, ...overlapping.flatMap((g) => g.failures)],
      files: [...new Set([...f.files, ...overlapping.flatMap((g) => g.files)])],
    }
    for (const g of overlapping) groups.splice(groups.indexOf(g), 1)
    groups.push(merged)
  }
  if (groups.length === 0) return
  const repairs = await parallel(
    groups.map((group, i) => () => {
      const owner = STEPS.find((s) => ownedFiles(s).some((p) => group.files.includes(p)))
      const verify = [...new Set([...group.files.filter((p) => TEST_FILE.test(p)), ...(owner?.tests ?? [])])]
      return agent(
        [
          `Repair these gate failures from ${PLAN}; they share files, so fix them together.`,
          ...group.failures.map((f) => `Failed check: ${f.check}\nError: ${f.error}`),
          `Files you may modify: ${JSON.stringify(group.files)}`,
          'A test in that list that no step of the plan owns broke because output it pins changed on purpose: update its expectations to the new output, do not revert the source.',
          verifyLine(verify),
          `Before reporting, format and lint exactly your files: make step-check FILES="${group.files.join(' ')}"`,
          'Fix ONLY these failures.',
        ].join('\n'),
        implementerOpts({ step: owner, label: `${tag}-${i + 1}`, phaseTitle })
        // Its own id, so a rerun's args.completed never mistakes a repair for the step.
      ).then((r) => (r ? { ...r, stepId: `${tag}-${i + 1}` } : r))
    })
  )
  results.push(...repairs.filter(Boolean))
}

// A blocked step stops only what waits on it: steps depending on it, or reading or
// modifying a file it owns, are skipped; independent steps keep running.
const results = [...completed.values()]
const stopped = new Set()
const skipped = []
// Steps that reported done but whose files still failed a wave check after repair.
const red = []
const waitsOnStopped = (step) =>
  (step.dependsOn ?? []).some((id) => stopped.has(id)) ||
  [...(step.files.modify ?? []), ...(step.context.read ?? [])].some((f) =>
    STEPS.some((other) => stopped.has(other.id) && ownedFiles(other).includes(f))
  )
const waves = [...new Set(STEPS.map((s) => s.wave))].sort((a, b) => a - b)
for (const wave of waves) {
  const title = `Wave ${wave}`
  phase(title)
  const runnable = []
  for (const s of STEPS.filter((s) => s.wave === wave && !completed.has(s.id))) {
    if (waitsOnStopped(s)) {
      stopped.add(s.id)
      skipped.push(s.id)
    } else {
      runnable.push(s)
    }
  }
  const waveResults = await parallel(
    runnable.map((s) => () => agent(implementPrompt(s), implementerOpts({ step: s, label: s.id, phaseTitle: title })))
  )
  waveResults.forEach((r, i) => {
    if (!r || r.status === 'blocked') stopped.add(runnable[i].id)
    if (r) results.push(r)
  })

  // The last wave runs straight into the final gate, and a few steps with their
  // own scoped tests are not worth a repo-wide run yet.
  const stepsSoFar = STEPS.filter((s) => s.wave <= wave).length
  if (runnable.length === 0 || wave === waves[waves.length - 1] || stepsSoFar < WAVE_CHECK_MIN_STEPS) continue
  const checkOpts = (label) => ({ label, phase: title, agentType: 'gate', schema: GATE_VERDICT })
  let check = await agent(waveCheckPrompt(wave), checkOpts(`check-w${wave}`))
  if (check && check.status === 'red' && check.failures.length > 0) {
    await repairGateFailures({ failures: check.failures, phaseTitle: title, tag: `repair-w${wave}` })
    check = await agent(`${waveCheckPrompt(wave)}\nThis is the recheck after one repair round.`, checkOpts(`recheck-w${wave}`))
  }
  if (!check) {
    log(`wave ${wave} check was lost; later waves run on an unverified tree`)
  } else if (check.status === 'red') {
    // Still red after repair: stop only what builds on the failing files.
    const suspects = check.failures.flatMap((f) => f.suspectFiles ?? [])
    const owners = STEPS.filter((s) => s.wave <= wave && !stopped.has(s.id) && ownedFiles(s).some((f) => suspects.includes(f)))
    for (const s of owners) {
      stopped.add(s.id)
      red.push(s.id)
    }
    log(`wave ${wave} check still red after repair; steps marked red: ${owners.map((s) => s.id).join(', ') || 'none (failures not pinned on plan files)'}`)
  }
}

// The gate runs even when steps were blocked: the developer reviews once, at the
// end, and needs to know how healthy the tree is, not only which steps stopped.
phase('Gate')
let verdict = await agent(gatePrompt, { label: 'gate', phase: 'Gate', agentType: 'gate', schema: GATE_VERDICT })

if (stopped.size > 0) {
  const blocked = [...stopped].filter((id) => !skipped.includes(id) && !red.includes(id))
  log(`blocked or lost: ${blocked.join(', ') || 'none'}; red after a wave check: ${red.join(', ') || 'none'}; skipped behind them: ${skipped.join(', ') || 'none'}`)
  return { status: 'blocked', blocked, red, skipped, results, verdict }
}

phase('Acceptance')
let acceptance = await runAcceptance(results, verdict, 'Acceptance', 'acceptance')

// A lost report is NOT clean. Notes are for the developer and never repaired
// automatically, or one bounded round turns into three chasing judgment.
const blockingGaps = (report) => (report ? report.findings.filter((f) => f.grade === 'blocking') : [])
const acceptanceClean = (report) => Boolean(report) && blockingGaps(report).length === 0

const gateFailures = verdict && verdict.status === 'red' ? verdict.failures : []
const gaps = blockingGaps(acceptance)

if (gateFailures.length > 0 || gaps.length > 0) {
  phase('Repair')
  // Gate failures and coverage gaps can name the same file, so the two groups
  // run one after the other rather than in one fan-out.
  if (gateFailures.length > 0) await repairGateFailures({ failures: gateFailures, phaseTitle: 'Repair', tag: 'repair' })
  // Gaps in the same step share that step's files, so each step gets one agent.
  const gapsByStep = [...new Set(gaps.map((g) => g.stepId))].map((stepId) => ({
    step: STEPS.find((s) => s.id === stepId),
    stepId,
    gaps: gaps.filter((g) => g.stepId === stepId),
  }))
  if (gapsByStep.length > 0) {
    const closures = await parallel(
      gapsByStep.map(({ step, stepId, gaps: stepGaps }, i) => () =>
        agent(
          [
            `Close the coverage gaps the acceptance check found in ${PLAN}, step ${stepId}.`,
            ...stepGaps.map((g) => `What the plan asked for: ${g.asked}\nWhat the tree actually has: ${g.found}`),
            `Files you may modify: ${JSON.stringify(step ? ownedFiles(step) : [])}`,
            verifyLine(step?.tests),
            'Deliver ONLY these obligations. Do not redesign the step and do not touch a file outside the list.',
          ].join('\n'),
          implementerOpts({ step, label: `gap-${i}`, phaseTitle: 'Repair' })
        ).then((r) => (r ? { ...r, stepId: `gap-${stepId}` } : r))
      )
    )
    results.push(...closures.filter(Boolean))
  }
  verdict = await agent(gatePrompt, { label: 'gate-recheck', phase: 'Repair', agentType: 'gate', schema: GATE_VERDICT })
  acceptance = await runAcceptance(results, verdict, 'Repair', 'acceptance-recheck')
}

const green = Boolean(verdict) && verdict.status === 'green' && acceptanceClean(acceptance)

let record = null
if (green) {
  phase('Record')
  record = await agent(
    [
      `The agent-plan run for ${PLAN} finished GREEN. Record it per your agent definition.`,
      `Step results: ${JSON.stringify(results)}`,
      `Gate verdict: ${JSON.stringify(verdict)}`,
      `Acceptance report: ${JSON.stringify(acceptance)}. Record its notes as deviations; they are declared, not failures.`,
    ].join('\n'),
    { label: 'scribe', phase: 'Record', agentType: 'scribe', schema: SCRIBE_RESULT }
  )
  if (!record || record.status !== 'done') log('scribe did not record the run; the main session must write the Progress section')
}

const recorded = Boolean(record) && record.status === 'done'
return { status: green ? 'green' : 'red', recorded, results, verdict, acceptance, record }
