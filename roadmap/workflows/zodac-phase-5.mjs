export const meta = {
  name: 'zodac-phase-5',
  description: 'Execute roadmap/zodac-phase-5.md: 6 waves, gate, acceptance, one repair round',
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

// Generated from roadmap/zodac-phase-5.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-phase-5.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [],
    "goal": "The files packages/cli/src/{args,compile,config,drt,generate,lock,main,report,verify,watch}.ts are finished: `verify --config` now compiles the TypeScript, compares every generated file and zodac.lock with it, and stops with exit 1 on a difference before it proves anything; `compile --config` has `--check`; `drt --config` saves `<Module/Path>.drt.json`; `watch --config` is new. Exactly 11 tests still pin the old behaviour. Update them, do not change behaviour. In packages/cli/tests/cli.test.ts: \"the unknown-command message lists every command\" (now \"use compile, verify, drt, watch, semantics or help\"), \"parseArgs reads compile, verify and drt with --config\" (compile carries `check`, verify carries `json`; add watch), \"parseArgs rejects --config with --json\" (verify now accepts it; compile, drt and watch still reject it), and the six \"verify --config ...\" tests that run a fake `lake`: give each fixture project real theorem files, a fake lake that also answers `exe translate --json`, and a lock written by `compile --config` run against the same fake, so they still test what their names say (warn, fail, 0/0 for a types-only module, exit 2 on a wrong import order and on a checker failure, no construct below 90%). In packages/cli/tests/config.test.ts: \"parseConfig resolves every path\" expects the new `dir` field. In packages/cli/tests/drt.test.ts: \"compiles an import from its current source\" expects the saved `.drt.json` files beside the module. Keep every assertion about exit codes, and add tests: a hand-edited generated file, a stale AST and an edited lock line each stop `verify --config` with exit 1 and a message naming the file; `--json --config` prints one JSON report with `version`, `lean`, `zodac`, `modules` and `properties`. Documents: rewrite docs/config.md for the new commands, report and exit codes as the HELP text in packages/cli/src/main.ts and the types in report.ts state them; create docs/lock-file.md (what each hash covers, what invalidates an entry, that any change to the translator, the frontend or the trusted Lean invalidates every entry until compile runs, how to resolve a merge conflict: take either side and run compile). .gitignore gains lean/**/*.drt.json, lean/**/*.properties.json and lean/**/*.mutation.json with a one-line comment. scripts/lean-prebuild.setup.mjs also builds check-properties and property-run. If a test shows a real bug in a finished source file, return blocked with the failing case instead of editing it.",
    "files": {
      "create": [
        "docs/lock-file.md"
      ],
      "modify": [
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/config.test.ts",
        "packages/cli/tests/drt.test.ts",
        "docs/config.md",
        ".gitignore",
        "scripts/lean-prebuild.setup.mjs"
      ]
    },
    "tests": [
      "packages/cli/tests/cli.test.ts",
      "packages/cli/tests/config.test.ts",
      "packages/cli/tests/drt.test.ts",
      "packages/cli/tests/lock.test.ts",
      "packages/cli/tests/watch.test.ts"
    ],
    "context": {
      "read": [
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/config.test.ts",
        "packages/cli/tests/drt.test.ts",
        "packages/cli/tests/lock.test.ts",
        "packages/cli/tests/watch.test.ts",
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/compile.ts",
        "packages/cli/src/config.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/src/lock.ts",
        "packages/cli/src/report.ts",
        "packages/cli/src/verify.ts",
        "packages/cli/src/drt.ts",
        "packages/cli/src/lake.ts",
        "docs/config.md",
        ".gitignore",
        "scripts/lean-prebuild.setup.mjs",
        "roadmap/zodac-phase-5.contracts.md",
        "roadmap/zodac-phase-5.lean-formats.md"
      ],
      "patterns": "watch.test.ts and lock.test.ts already build small projects with a fake lake; reuse that way of doing it in cli.test.ts."
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Build the first half of packages/properties (its package.json and tsconfig.json exist, dependencies installed) from the tested reference files in roadmap/zodac-phase-5.reference/properties/. Adapt them to the repo's rules (max 3 parameters, no comments that restate code, no absolute paths, vitest tests with test()). (1) src/runner.ts from runner.ts.txt: the types Term, BinderType, Spec, Described, Tested, Counterexample, Requests, Mutant, MutantResult and the functions `describe({ lean, module })`, `run({ lean, module, requests, each? })` and `mutate(job)`, following roadmap/zodac-phase-5.lean-formats.md exactly: the statuses `untested`, `untestable` and `timeout`, `cases` with `each`, exit 2 as a thrown error, exit 3 as \"start a new process for the rest\". `lean` is the Lean project directory; binaries are `<lean>/.lake/build/bin/property-run`. Remove temporary files. Peak-memory measuring is not needed. (2) src/inputs.ts from inputs.ts.txt: `inputsFor(spec, options)` and `requestsFor(specs, options)`, with inlining of called functions always on, the optional module inputs (`ModuleInputs`, by full Lean type name) and `nearMiss`; drop the `naive` option. It imports arbitraryFor from @zodac/drt: packages/drt/src/arbitrary.ts gains the optional `ints` argument shown in roadmap/zodac-phase-5.reference/properties/arbitrary.ts.txt (as a field of an options object, since more than three parameters is a lint warning), existing callers unchanged, and packages/drt/src/index.ts exports it. (3) src/project.ts: `loadFunctions(modules)` returns the called functions by full Lean name ({ run, ast }), importing each module's TypeScript file; `modules` is `{ file, module, ast }[]`, given by the caller. (4) src/test-properties.ts: `testProperties({ lean, module, modules, theorems, runs, seed, inputs? })` returns Record<theorem, PropertyResult> as roadmap/zodac-phase-5.contracts.md defines PropertyResult: `failed` whenever Lean found a counterexample; `not-tested` with a reason when Lean calls it untestable or untested, on a timeout, when any input was unreadable, or when fewer than 10% of the inputs met the assumptions; otherwise `passed`, with `unreached` naming conjuncts no input reached. A listed theorem Lean does not describe is an error. src/index.ts exports the public API. Tests: tests/inputs.test.ts (no Lean: bounds, equal fields, a reordered list, a called predicate repaired through its AST, module inputs, near misses, same seed gives same inputs); tests/runner.test.ts against the built modules PropertyRun.Fixtures and Golden.CreditWallet.Properties (held, failed with a counterexample, an unreadable brand value, an untestable statement, the time limit with closeCycles_iterates and k = 10^12 followed by another theorem, a missing theorem is an error); tests/test-properties.test.ts: all 23 wallet properties of the registry roadmap/zodac-phase-5.registries/Golden/CreditWallet/Properties.registry.json pass at 300 runs with at least 90% meeting the assumptions, and a false statement from the fixtures is reported as failed. Build what a test needs with `lake build` in a beforeAll, as packages/drt/tests do.",
    "files": {
      "create": [
        "packages/properties/src/runner.ts",
        "packages/properties/src/inputs.ts",
        "packages/properties/src/project.ts",
        "packages/properties/src/test-properties.ts",
        "packages/properties/src/index.ts",
        "packages/properties/tests/runner.test.ts",
        "packages/properties/tests/inputs.test.ts",
        "packages/properties/tests/test-properties.test.ts"
      ],
      "modify": [
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/index.ts",
        "packages/drt/tests/arbitrary.test.ts"
      ]
    },
    "tests": [
      "packages/properties/tests/runner.test.ts",
      "packages/properties/tests/inputs.test.ts",
      "packages/properties/tests/test-properties.test.ts",
      "packages/drt/tests/arbitrary.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        "roadmap/zodac-phase-5.lean-formats.md",
        "roadmap/zodac-phase-5.registries/Golden/CreditWallet/Properties.registry.json",
        "roadmap/zodac-phase-5.reference/properties/runner.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/inputs.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/project.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/wallet-inputs.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/arbitrary.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/fixtures.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/hang.ts.txt",
        "packages/properties/package.json",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/index.ts",
        "packages/drt/src/pool.ts",
        "packages/drt/tests/arbitrary.test.ts",
        "packages/drt/tests/run-lean.test.ts",
        "packages/codec/src/index.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/compile.ts",
        "lean/PropertyRun/Fixtures.lean",
        "lean/Golden/CreditWallet/Properties.lean",
        "examples/golden/tests/credit-wallet.test.ts",
        "zodac.config.json"
      ],
      "patterns": "The reference files are tested code: keep their logic, change their shape. packages/drt/src/run-lean.ts's tests show how Lean-backed tests build first."
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Build the trusted core of packages/governance (its package.json and tsconfig.json exist) as pure functions plus two thin process calls, following roadmap/zodac-phase-5.contracts.md word for word. It decides whether a property counts as approved, so everything unreadable, unknown or missing must fail, never pass. (1) src/registry.ts: the Registry and Approval types, `parseRegistry(text)` (throws naming the field: unknown keys, a wrong version, a repeated theorem, an empty sentence, an invalid date), `renderRegistry` (fixed key order), `registryPath(lean, module)`. (2) src/approval.ts: `propertyDigest`, `approvalText`, `signApproval({ date, lean, entries }, keyFile)`, `verifyApproval(approval, signersFile)` returning `{ signer, fingerprint }` or `{ reason }`, using ssh-keygen as roadmap/zodac-phase-5.reference/governance/approval.mjs.txt does (find-principals, then verify, namespace property-approval, verify-time from the date). A missing ssh-keygen throws \"ssh-keygen is not installed\". Reject an entry that is not `approve|retire <Full.Name> <64 hex>`, so no entry can forge a line. (3) src/freeze.ts: `checkProperties({ lean, files, generated })` runs `<lean>/.lake/build/bin/check-properties` per roadmap/zodac-phase-5.lean-formats.md and returns, per theorem, reasons, sha256 of freeze and of the assumes lines, the parts and assumes maps, and print/notes; an error line, a missing line or a theorem count that differs from the request throws. (4) src/gate.ts: `approvalStates({ registry, checked, base, signersFile })` returns per property `{ state: 'approved', signer, fingerprint, date, process } | { state: 'awaiting', reasons: string[] }` and a list of `problems`, implementing \"When a property is approved\" and rules 1 to 4 of \"Against the base\"; `base` is `{ registry?, hasSigners }`. Reasons name what moved, using `frozen` only for wording. (5) src/base.ts: `readBase({ dir, base?, branch })` reads files from a commit with `git show <commit>:<path>` and resolves the default branch as the contracts say; an unreadable commit throws an error that says to fetch full history; a file absent at that commit is `undefined`, which must be told apart from a failed git call. src/index.ts exports the API. Tests make throwaway keys with `ssh-keygen -t ed25519 -N ''` in a temp directory: tests/registry.test.ts, tests/approval.test.ts (right key, wrong key, expired key, a changed sentence, hash or assumption, a signature moved to another approval, another namespace, a forged entry with a line break), tests/gate.test.ts (every reason of the contracts; the later approval wins; a removed approval, an old approval restored after a newer one, a property dropped without and with a retirement, a property module dropped from the config, an agent's own key added only in the working tree is not trusted once the base has a list, no list anywhere), tests/freeze.test.ts (built Golden and PropertyFixtures modules: an unapproved axiom, sorry, a missing theorem, a good file beside one that cannot load throws; the initializer of PropertyFixtures.Hook does not run), tests/base.test.ts. The Bash hook applies only to agents' own commands, so tests may create temporary git repositories with commits, each with its own local config.",
    "files": {
      "create": [
        "packages/governance/src/registry.ts",
        "packages/governance/src/approval.ts",
        "packages/governance/src/freeze.ts",
        "packages/governance/src/gate.ts",
        "packages/governance/src/base.ts",
        "packages/governance/src/index.ts",
        "packages/governance/tests/registry.test.ts",
        "packages/governance/tests/approval.test.ts",
        "packages/governance/tests/freeze.test.ts",
        "packages/governance/tests/gate.test.ts",
        "packages/governance/tests/base.test.ts"
      ],
      "modify": []
    },
    "tests": [
      "packages/governance/tests/registry.test.ts",
      "packages/governance/tests/approval.test.ts",
      "packages/governance/tests/freeze.test.ts",
      "packages/governance/tests/gate.test.ts",
      "packages/governance/tests/base.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        "roadmap/zodac-phase-5.lean-formats.md",
        "roadmap/zodac-phase-5.reference/governance/approval.mjs.txt",
        "roadmap/zodac-phase-5.reference/governance/approval-experiments.mjs.txt",
        "roadmap/zodac-phase-5.reference/governance/gate.mjs.txt",
        "roadmap/zodac-phase-5.reference/governance/outside.mjs.txt",
        "roadmap/zodac-phase-5.registries/Golden/Decision/Properties.registry.json",
        "packages/governance/package.json",
        "packages/cli/src/config.ts",
        "packages/cli/src/lake.ts",
        "lean/PropertyFixtures/Rejected.lean",
        "lean/PropertyFixtures/Hook.lean",
        "lean/PropertyFixtures/ForgedAxioms.lean",
        "lean/Golden/Decision/Properties.lean",
        "packages/drt/tests/run-lean.test.ts"
      ],
      "patterns": "config.ts's parseConfig for strict errors that name the key; the reference files for the ssh-keygen calls."
    }
  },
  {
    "id": "s4",
    "wave": 2,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s2"
    ],
    "goal": "Add mutation testing to packages/properties from roadmap/zodac-phase-5.reference/properties/{mutants,mutate, variants}.ts.txt, following the mutation result and the Rules of roadmap/zodac-phase-5.contracts.md. (1) src/mutants.ts: `sourceMutants(file, text)` and `applied(text, mutant)` as in the reference (comparison, arithmetic, logical, dropped branch, constant, negated condition, min/max), without the AST mutants; `compileMutants` writes each mutant into a temporary copy of the source root's theorem files, compiles it with the frontend, restores the file, and reports one the frontend rejects as `rejected` with its code. The original sources are never written to. (2) src/mutation.ts: `mutateModule({ lean, module, modules, properties, runs, seed, inputs?, checks })` runs the unchanged module first and throws if any listed property does not hold on it; then runs every mutant against the listed theorems of every property file that covers the module, on one shared set of inputs with near misses at 0.2, one Lean process per changed module; and returns scores, survivors, kills and killsByProperty. Only a kill the kernel confirmed counts. A mutant judged on fewer than 30 inputs, or `untested`, is `notTested`; `invalid` and `timeout` are `invalid`. A mutant is in the `checks` score when its function is listed in the registry's `checks`, or is reachable from one of those and from no function a property's statement reaches otherwise: compute reachability on the ASTs with exprChildren, and remember that a `closure` node's `fn` is a callee although exprChildren returns no child for it, and that calls cross modules. `checks` functions and the rest are passed in as full names. killsByProperty counts, per listed property, the mutants it alone would kill, so a property that kills nothing is visible: evaluate every property on every mutant (the `all` flag). Tests: tests/mutants.test.ts (no Lean: each operator on a small source, positions, narrowing null checks left alone, the original file unchanged also after a compile error); tests/mutation.test.ts on the credit wallet: the six variants of examples/golden/fixtures/credit-wallet-variants.json applied as mutants of wallet.lean.ts are killed by the theorem each names, except last-day-not-counted, which survives; the Rules module gives survivors only with a source line; a fixture property that is false on the unchanged module makes it throw. Keep the Lean-backed tests under two minutes together by limiting mutants to the ones a test names.",
    "files": {
      "create": [
        "packages/properties/src/mutants.ts",
        "packages/properties/src/mutation.ts",
        "packages/properties/tests/mutants.test.ts",
        "packages/properties/tests/mutation.test.ts"
      ],
      "modify": [
        "packages/properties/src/index.ts"
      ]
    },
    "tests": [
      "packages/properties/tests/mutants.test.ts",
      "packages/properties/tests/mutation.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        "roadmap/zodac-phase-5.lean-formats.md",
        "roadmap/zodac-phase-5.registries/Golden/CreditWallet/Properties.registry.json",
        "roadmap/zodac-phase-5.reference/properties/mutants.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/mutate.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/variants.ts.txt",
        "roadmap/zodac-phase-5.reference/properties/project.ts.txt",
        "packages/properties/src/runner.ts",
        "packages/properties/src/inputs.ts",
        "packages/properties/src/project.ts",
        "packages/properties/src/test-properties.ts",
        "packages/properties/src/index.ts",
        "packages/properties/tests/test-properties.test.ts",
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/compile.ts",
        "examples/golden/fixtures/credit-wallet-variants.json",
        "examples/golden/src/credit-wallet/wallet.lean.ts",
        "examples/golden/src/credit-wallet/rules.lean.ts",
        "examples/golden/src/credit-wallet/cycles.lean.ts",
        "examples/golden/src/credit-wallet/money.lean.ts"
      ],
      "patterns": "The reference files are tested code: keep their logic, change their shape."
    }
  },
  {
    "id": "s5",
    "wave": 2,
    "complexity": "standard",
    "class": "migrate",
    "dependsOn": [
      "s2",
      "s3"
    ],
    "goal": "packages/governance/src/examples.ts, per \"Example cases for the blind answers\" in roadmap/zodac-phase-5.contracts.md. `exampleCases({ held, killed, count, seed })` is pure: it picks half its cases from `held` (outcomes of the real implementation, as `cases` of a property-run result with `each`, paired with their inputs) and half from `killed` (kills of mutants for this theorem from a mutation result), prefers held inputs whose two sides differ least or are equal, never shows two cases with the same input, orders them by the seed, and gives each an id that says nothing about its origin (a hash of input and sides, shortened). When one side has too few cases it fills from the other and says so in a `note`. `judge({ cases, answers })` returns the differences: a held case answered \"wrong\", a killed case answered \"right\", a missing or unknown id. The printed form (`{ theorem, cases: [{ id, input, sides }], note? }`) must not reveal which cases come from mutants: test that the two kinds have the same keys and formatting. Show inputs readably: tagged bigints as plain integers, records in field order. Export both from src/index.ts. Tests in tests/examples.test.ts, no Lean.",
    "files": {
      "create": [
        "packages/governance/src/examples.ts",
        "packages/governance/tests/examples.test.ts"
      ],
      "modify": [
        "packages/governance/src/index.ts"
      ]
    },
    "tests": [
      "packages/governance/tests/examples.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        "roadmap/zodac-phase-5.lean-formats.md",
        "packages/governance/src/index.ts",
        "packages/governance/src/registry.ts",
        "packages/properties/src/runner.ts",
        "packages/codec/src/index.ts"
      ],
      "patterns": "Pure functions over plain data, as packages/governance/src/registry.ts."
    }
  },
  {
    "id": "s6",
    "wave": 2,
    "complexity": "standard",
    "class": "migrate",
    "dependsOn": [
      "s3"
    ],
    "goal": "The Claude Code material Zodac ships to a project, under packages/governance, never in this repo's .claude/. It must work from the adopter's project root and name only `zodac` commands. (1) agents/property-writer.md: turns one plain sentence and its assumptions into a Lean theorem about exported functions, in the project's property file, and proves it; tools Read, Edit, Write, Grep, Glob, Bash; never edits the registry, an approved statement or generated Lean, never uses sorry, new axioms or native_decide, and returns the theorem name and what it could not express. (2) agents/property-reader.md: gets only the text `zodac property show` prints, in its prompt; `tools:` is empty of file and shell access (check the frontmatter form .claude/agents/acceptance.md uses, and state no tools); writes in plain words exactly what the statement guarantees, for which inputs, and what it does not say; must not guess the author's intent. (3) agents/property-breaker.md: looks for an implementation that satisfies the property and is obviously wrong, and for inputs or implementations for which it cannot hold; every finding comes with Lean that compiles, written in a scratch file it names; reports \"no finding\" plainly. (4) commands/property.md: the seven steps of the spec's process for one sentence, in order, with the exact commands: write; `zodac test`; `property show` to the reader; compare the reading with the sentence and stop for the person on any difference; breaker; `property examples` for the person to answer before seeing any verdict, then `--answers`; then ask the person to run `zodac property approve` themselves, because agents never sign. It records per property the agents used and asks the person how long their part took. (5) hooks/property-guard.mjs: a PreToolUse hook for Edit, Write and MultiEdit with no imports outside node: modules. It finds the nearest zodac.config.json above the file and denies edits to a registry, the approver list, zodac.lock and any file with the generated-file header; in a configured property file it computes the text after the edit and denies it when the statement of a theorem listed in the registry with a non-empty `approvals`, or a definition in that file, would change, while allowing changes to proofs, comments and new theorems. The message names the property and says that changing it needs the person's approval through `zodac property approve`. Anything it cannot read or parse in a configured project is denied with the reason; files outside one are allowed. Its header comment says it is early feedback and that `zodac verify` is what catches a change. (6) README.md: what each file is, and the settings snippet that wires the guard, for a person to add. Tests: tests/property-guard.test.ts runs the hook as a process with JSON on stdin (allowed proof edit, denied statement edit, denied helper change, denied registry edit, a file outside a project, malformed input); tests/agents.test.ts checks each agent's and the command's frontmatter, that the reader has no tools, and that every `zodac` command they name exists in the command table of roadmap/zodac-phase-5.contracts.md, copied into the test as a list.",
    "files": {
      "create": [
        "packages/governance/agents/property-writer.md",
        "packages/governance/agents/property-reader.md",
        "packages/governance/agents/property-breaker.md",
        "packages/governance/commands/property.md",
        "packages/governance/hooks/property-guard.mjs",
        "packages/governance/README.md",
        "packages/governance/tests/property-guard.test.ts",
        "packages/governance/tests/agents.test.ts"
      ],
      "modify": []
    },
    "tests": [
      "packages/governance/tests/property-guard.test.ts",
      "packages/governance/tests/agents.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        ".claude/agents/acceptance.md",
        ".claude/agents/implementer-complex.md",
        ".claude/commands/feature-prep.md",
        ".claude/hooks/agent-bash-guard.mjs",
        ".claude/hooks/read-stdin.mjs",
        ".claude/hooks/lint-changed.mjs",
        "packages/governance/src/registry.ts",
        "lean/Golden/CreditWallet/Properties.lean",
        "lean/Golden/CreditWallet/Rules.lean",
        "zodac.config.json"
      ],
      "patterns": "acceptance.md for a read-only agent, feature-prep.md for a command that stops for a person, agent-bash-guard.mjs for deny JSON and failing closed."
    }
  },
  {
    "id": "s7",
    "wave": 3,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s1",
      "s4"
    ],
    "goal": "Wire property testing and mutation into the CLI per roadmap/zodac-phase-5.contracts.md. (1) config.ts: the optional keys `properties` and `approvals` with every error the contracts list; `Config` gains `properties: { module, covers, inputs? }[]` and `approvals?: { signers, branch }`, paths resolved like the others. Add both keys to the root zodac.config.json: Golden.Purchase.Properties, Golden.Decision.Properties, Golden.Ledger.Properties, each covering its own module, and Golden.CreditWallet.Properties covering Money, Rules, Wallet and Cycles; approvals { \"signers\": \"approvers\", \"branch\": \"main\" }. The registries already exist at lean/Golden/*/Properties.registry.json. (2) args.ts and main.ts: `test --config [--runs] [--seed]` (default 1000 runs, seed 20261222) and `mutate --config [--base] [--module] [--runs] [--seed]` (default 300 runs), help text, and the unknown-command message. (3) New src/results.ts: load and save `.properties.json` and `.mutation.json` with writeChanged, throwing on another version or module like loadDrt in report.ts; a `propertySource(config, entry, hashes)` hash over the covered modules' source hashes and the property file's text; and a fingerprint of the packages that decide the result (packages/properties/src, packages/drt/src, packages/codec/src, lean/PropertyRun, lean/Semantics), built like compareFingerprint in lock.ts. (4) New src/test.ts: compiles the project once, refuses committed generated files that differ from the source (the same comparison verify makes), builds the property modules, runs testProperties for the listed theorems of each registry, saves, prints one line per property (passed on N inputs, M met the assumptions | FAILED with the counterexample | not tested: reason) and returns 1 on any counterexample. (5) New src/mutate.ts: `--base` keeps modules whose zodac.lock entries differ from `git show <base>:zodac.lock` (readBase of @zodac/governance; no lock at the base means all modules), `--module` keeps one; modules no property file covers are listed as \"no property covers it\", not scored; saves, prints both scores, every survivor as file:line:column with the change, and each listed property that killed nothing and has no `killsNothing` reason. acceptedSurvivors are printed as accepted with their reason and still count. (6) report.ts: loads both results into the `mutation` and `properties` parts, `stale` when the stored source or tool differs, and its types follow the contracts' (two scores instead of one). verify.ts passes them through; property proofs and approvals come in step s8, so until then a property's proof is shown as \"not checked\". Tests with a small fixture project and the real Golden modules in packages/cli/tests/ test.test.ts and mutate.test.ts, plus config.test.ts and cli.test.ts for the new keys and options; include an `inputs` file that a property needs, a stale result, and `--base` with an unchanged lock running nothing. docs/config.md documents the keys, commands and result files.",
    "files": {
      "create": [
        "packages/cli/src/results.ts",
        "packages/cli/src/test.ts",
        "packages/cli/src/mutate.ts",
        "packages/cli/tests/results.test.ts",
        "packages/cli/tests/test.test.ts",
        "packages/cli/tests/mutate.test.ts"
      ],
      "modify": [
        "packages/cli/src/config.ts",
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/report.ts",
        "packages/cli/src/verify.ts",
        "packages/cli/src/lock.ts",
        "packages/cli/tests/config.test.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/lock.test.ts",
        "zodac.config.json",
        "docs/config.md"
      ]
    },
    "tests": [
      "packages/cli/tests/results.test.ts",
      "packages/cli/tests/test.test.ts",
      "packages/cli/tests/mutate.test.ts",
      "packages/cli/tests/config.test.ts",
      "packages/cli/tests/cli.test.ts",
      "packages/cli/tests/lock.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        "packages/cli/src/config.ts",
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/report.ts",
        "packages/cli/src/verify.ts",
        "packages/cli/src/lock.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/src/drt.ts",
        "packages/cli/src/lake.ts",
        "packages/cli/tests/config.test.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/lock.test.ts",
        "packages/cli/tests/watch.test.ts",
        "packages/properties/src/index.ts",
        "packages/properties/src/test-properties.ts",
        "packages/properties/src/mutation.ts",
        "packages/properties/src/project.ts",
        "packages/governance/src/index.ts",
        "packages/governance/src/registry.ts",
        "packages/governance/src/base.ts",
        "lean/Golden/CreditWallet/Properties.registry.json",
        "zodac.config.json",
        "docs/config.md"
      ],
      "patterns": "drt.ts for a project command that compiles once and saves results beside their source hashes; saveDrt/loadDrt for the files."
    }
  },
  {
    "id": "s8",
    "wave": 4,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s3",
      "s7"
    ],
    "goal": "`zodac verify --config [--base <commit>]` becomes the property gate, per roadmap/zodac-phase-5.contracts.md. After the generated files and the lock match and the modules are checked: build every configured property module with lake (a build failure makes its properties unproven, naming Lean's error for the theorem it is in, as brokenProofs does for equivalences, and does not stop the other files); run checkProperties once for all files, with `generated` listing the ASTs just compiled from the TypeScript, never the committed ones; read the base with readBase; call approvalStates; and put each property into the report with sentence, status (proven, tested, stated), test result, proof reasons, approval (approved by signer and fingerprint on a date, through the full process or before it existed; or awaiting, with the reasons) and the file's unlisted public theorems as `helpers`. New src/properties.ts holds this; verify.ts calls it. Exit 1 when a listed property is unproven, awaits approval, or the base rules report a problem; exit 2 when a tool failed or the base cannot be read. A counterexample saved by `zodac test` on the current source also exits 1. A project without a `properties` key behaves as before and never calls git. The summary prints per property file one line of counts and then only the properties that need attention, each with what to do next (`zodac property approve ...`); `--json` has them all. With no approver list anywhere the summary says so once, not per property. args.ts and main.ts gain `--base` for verify. Tests in tests/properties.test.ts with a fixture project in a temporary git repository and a throwaway key: approved; awaiting for each reason; a sorry, an axiom and native_decide in a property file; a weakened statement; a changed helper; a changed check that an assumption calls through another function; a deleted entry; a changed key list; an unreadable base; a changed body of an ordinary generated function needs no approval. Reuse prebuilt Lean where the case allows it so the file finishes in about two minutes. Update cli.test.ts and docs/config.md, and create docs/properties.md: registry, sentence and assumptions, what freezing covers and does not, what needs approval again and why, statuses, and the known limits (building the project runs its code; a condition inside a library function used as a plain value is not seen as an assumption; whoever can use the key can approve).",
    "files": {
      "create": [
        "packages/cli/src/properties.ts",
        "packages/cli/tests/properties.test.ts",
        "docs/properties.md"
      ],
      "modify": [
        "packages/cli/src/verify.ts",
        "packages/cli/src/report.ts",
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/tests/cli.test.ts",
        "docs/config.md"
      ]
    },
    "tests": [
      "packages/cli/tests/properties.test.ts",
      "packages/cli/tests/cli.test.ts",
      "packages/cli/tests/results.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        "roadmap/zodac-phase-5.lean-formats.md",
        "packages/cli/src/verify.ts",
        "packages/cli/src/report.ts",
        "packages/cli/src/results.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/src/config.ts",
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/lake.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/test.test.ts",
        "packages/cli/tests/results.test.ts",
        "packages/governance/src/index.ts",
        "packages/governance/src/registry.ts",
        "packages/governance/src/approval.ts",
        "packages/governance/src/freeze.ts",
        "packages/governance/src/gate.ts",
        "packages/governance/src/base.ts",
        "packages/governance/tests/gate.test.ts",
        "lean/Golden/Decision/Properties.lean",
        "docs/config.md"
      ],
      "patterns": "verdicts and brokenProofs in verify.ts for building, attributing errors and treating a missing answer as a tool failure."
    }
  },
  {
    "id": "s9",
    "wave": 5,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s5",
      "s8"
    ],
    "goal": "The `zodac property` commands of roadmap/zodac-phase-5.contracts.md, in packages/cli/src/property.ts, with args.ts and main.ts (`property list|show|examples|approve|retire`, options --config, --key, --answers, --seed, help text, unknown subcommands rejected with the list). All of them first require that the generated files match the source and that the property module builds. `list`: every property with its state and reasons, exit 0. `show`: the `print` text only, preceded by any warnings, exit 1 when there are warnings; never the theorem's real name, sentence or comments. `examples`: runs the property with `each` on 200 inputs, takes kills from the module's saved mutation results (a missing or stale result says to run `zodac mutate` and exits 2), prints exampleCases; with `--answers` prints only the differences. `approve`: refuses a property that is unproven, has print warnings or a counterexample; with no names takes every property that awaits approval; for each prints the sentence, assumptions, what changed since the last approval, and the `show` text; then asks once for `yes` on /dev/tty and refuses when stdin or stdout is not a terminal, so a script cannot approve by accident; signs all entries as one approval with today's date, appends it to every registry concerned, writes `frozen`, and says which files to commit. A key that is not on the approver list is refused, except that when no list exists anywhere the command prints the line to add to the list, and stops. `retire` signs a retirement and removes the property. The terminal and the clock are parameters of the functions so tests can supply them; there is no flag that skips the question. The registry is written only after signing succeeded, and all files or none. Tests in tests/property.test.ts on a fixture project: a full round (awaiting, approve, verify passes, change a helper, awaiting again naming it, approve as one batch over two files, retire), refusal without a terminal, a failed signature leaves files as they were, `show` leaks no name or comment, `examples` output does not reveal which cases are mutants. cli.test.ts for the options; docs/properties.md gains the commands and how to set up a key and the approver list.",
    "files": {
      "create": [
        "packages/cli/src/property.ts",
        "packages/cli/tests/property.test.ts"
      ],
      "modify": [
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/properties.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/properties.test.ts",
        "docs/properties.md"
      ]
    },
    "tests": [
      "packages/cli/tests/property.test.ts",
      "packages/cli/tests/properties.test.ts",
      "packages/cli/tests/cli.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        "roadmap/zodac-phase-5.lean-formats.md",
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/properties.ts",
        "packages/cli/src/verify.ts",
        "packages/cli/src/results.ts",
        "packages/cli/src/test.ts",
        "packages/cli/src/config.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/tests/properties.test.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/governance/src/index.ts",
        "packages/governance/src/registry.ts",
        "packages/governance/src/approval.ts",
        "packages/governance/src/examples.ts",
        "packages/governance/src/gate.ts",
        "packages/properties/src/index.ts",
        "packages/properties/src/runner.ts",
        "packages/properties/src/test-properties.ts",
        "docs/properties.md"
      ],
      "patterns": "properties.ts from s8 already gathers states and reasons: reuse it, do not compute them again."
    }
  },
  {
    "id": "s10",
    "wave": 6,
    "complexity": "standard",
    "class": "migrate",
    "dependsOn": [
      "s8"
    ],
    "goal": "Put the new checks into CI and the contributor documents. package.json gains the script `\"zodac\": \"node packages/cli/src/main.ts\"`. .github/workflows/ci.yml: both checkouts use `fetch-depth: 0`, because the approval check reads the base commit; in the `checks` job, after the existing Gate step, a step \"Verify\" runs `pnpm zodac verify --config zodac.config.json` with `--base` set to `github.event.pull_request.base.sha` on a pull request and to `github.event.before` on a push, and without `--base` when that value is empty or all zeros (a new branch); pass the value into docker with -e as an environment variable, never by pasting an expression into the command. The `drt` job, after its DRT step, runs `scripts/drt-ci.mjs`, which now also runs `zodac test --config` and `zodac mutate --config` and finally `zodac verify --config` so its log ends with one report that holds every result; on a push mutate gets the same --base, in weekly.yml it covers every module at 1000 runs, and test and mutate get a new random seed there that the log prints. drt-ci.mjs takes `--base` and `--weekly` for this; its final verify also runs when an earlier command failed, and any failure still fails the script. Update scripts/drt-ci.test.mjs for the exact command lists. CONTRIBUTING.md: the commands table (zodac commands, `pnpm zodac`), that a change to a theorem file is committed together with what `pnpm zodac compile --config zodac.config.json` writes, and that agents never sign approvals. .claude/REVIEW-RISKS.md: under \"The trusted base\" add PropertyCheck, the registry and approval rules of packages/governance; under \"Verdicts and what they claim\" a question on \"tested\" and \"not tested\"; under \"Generated and locked output\" name zodac.lock and docs/lock-file.md. README.md: one paragraph on the loop with the commands. This step has no Lean; do not run the workflows.",
    "files": {
      "create": [],
      "modify": [
        "package.json",
        ".github/workflows/ci.yml",
        ".github/workflows/weekly.yml",
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs",
        "CONTRIBUTING.md",
        "README.md",
        ".claude/REVIEW-RISKS.md"
      ]
    },
    "tests": [
      "scripts/drt-ci.test.mjs"
    ],
    "context": {
      "read": [
        "package.json",
        ".github/workflows/ci.yml",
        ".github/workflows/weekly.yml",
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs",
        "CONTRIBUTING.md",
        "README.md",
        ".claude/REVIEW-RISKS.md",
        "roadmap/zodac-phase-5.contracts.md",
        "docs/config.md",
        "docs/lock-file.md",
        "docs/properties.md",
        "packages/cli/src/args.ts"
      ],
      "patterns": "The existing docker run steps; commands() in drt-ci.mjs returns the list the test pins."
    }
  },
  {
    "id": "s11",
    "wave": 6,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [
      "s9"
    ],
    "goal": "One end-to-end test of the phase's gate on the real golden example, examples/golden/tests/developer-loop.test.ts. It copies the project (zodac.config.json, zodac.lock, examples/golden/src, the Lean project with its .lake build, node_modules linked) into a temporary git repository, signs the 33 properties with a throwaway key through the functions of packages/cli/src/property.ts, commits, and then checks with the real CLI: (1) `verify` exits 0 and reports 49 functions proven, 33 properties proven and approved, and the approvals as \"before the process existed\". (2) Each of these, applied alone to the committed copy, makes `verify` exit 1 with a message naming the function, property or file: an operator changed in wallet.lean.ts without compile; the same with compile, so a wallet property no longer proves; code outside the subset (a `while` loop) with its S-code and line; a weakened statement of balance_identity with its proof fixed; a changed openNext helper; Money.isAmount made always false (properties assuming a valid input await approval again); a hand edit in a generated Lean file; a deleted registry entry; a second key added to the approver list together with an approval signed by it. (3) `mutate --module Golden.CreditWallet.Rules` writes scores and survivors with source lines, and the next `verify --json` holds them; after changing rules.lean.ts and compiling, they show as stale. (4) A comment-only change to wallet.lean.ts keeps `verify` at exit 0 without a new approval. Read message texts from the CLI's output, not from its source. Share one prepared copy between the cases, undo each change, and run independent cases concurrently only up to two Lean processes, so the file finishes in about four minutes. examples/golden/package.json already lists the workspace packages this needs. Also make examples/golden/tests/credit-wallet-variants.test.ts say in its first comment that a failed proof there is not a kill and that mutation testing decides kills.",
    "files": {
      "create": [
        "examples/golden/tests/developer-loop.test.ts"
      ],
      "modify": [
        "examples/golden/tests/credit-wallet-variants.test.ts"
      ]
    },
    "tests": [
      "examples/golden/tests/developer-loop.test.ts",
      "examples/golden/tests/credit-wallet-variants.test.ts"
    ],
    "context": {
      "read": [
        "roadmap/zodac-phase-5.contracts.md",
        "examples/golden/package.json",
        "examples/golden/tests/credit-wallet.test.ts",
        "examples/golden/tests/credit-wallet-variants.test.ts",
        "examples/golden/src/credit-wallet/wallet.lean.ts",
        "examples/golden/src/credit-wallet/money.lean.ts",
        "examples/golden/src/credit-wallet/rules.lean.ts",
        "lean/Golden/CreditWallet/Properties.lean",
        "lean/Golden/CreditWallet/Properties.registry.json",
        "packages/cli/src/property.ts",
        "packages/cli/src/properties.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/args.ts",
        "packages/cli/tests/property.test.ts",
        "packages/governance/src/index.ts",
        "zodac.config.json",
        "docs/properties.md"
      ],
      "patterns": "credit-wallet.test.ts writes a temporary config against the shared Lean project; property.test.ts signs with a throwaway key."
    }
  }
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
  'Run the full gate per your agent definition, pnpm build included, and return the structured verdict.',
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
