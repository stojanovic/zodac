export const meta = {
  name: 'zodac-hardening',
  description: 'Execute roadmap/zodac-hardening.md: 2 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/zodac-hardening.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-hardening.md'

const STEPS = [
  {
    "id": "s1",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Carry out the approved tactic change (decision 1 of this plan; the developer signed it off, so do not redesign it) exactly as roadmap/zodac-hardening.tactic.lean.txt gives it, proven at plan time in a scratch copy of lean/. (1) lean/Semantics/Core.lean: insert Block 1 of roadmap/zodac-hardening.tactic.lean.txt (five lemmas: choose_true, choose_false, getField_record, ite_encode, ite_ok) directly before the doc comment of foldlM_encode. Change nothing else in Core.lean: eval's meaning does not change. (2) lean/Semantics/Tactic.lean: replace the whole macro_rules with Block 2; keep the syntax line, the hygiene option and the doc comment, and add one sentence to the doc comment saying the fold rewrite applies wherever a fold sits in the goal. (3) lean/Translate/Render.lean, in typeBlock: generated encode_mk lemmas are tagged `@[translation_simp ←]` instead of `@[translation_simp]`, so simp folds a record literal back into `encode (T.mk ...)` and values stay in encode form, as the doc comment of Core.lean already intends. Field lemmas keep `@[translation_simp]`. (4) Regenerate by hand, since the translator output is checked against them: in lean/Golden/Purchase.lean and lean/Acceptance/Refactored.lean, each `@[translation_simp] theorem <T>.encode_mk` line becomes `@[translation_simp ←] theorem <T>.encode_mk` (three lines in each file, one per record type). Nothing else in either file changes; their Equiv.lean files do not change at all. (5) lean/Translate/Tests.lean: the expected line near line 124 becomes `\"@[translation_simp ←] theorem Grid.encode_mk (rows : List (List Int)) :\"`. roadmap/zodac-1a-trust-chain.render-rules.md: in the type block template (near line 40) the encode_mk line reads `@[translation_simp ←] theorem T.encode_mk ...`, with one sentence saying why (values stay in encode form, so a fold over a record-literal init can be rewritten). (6) The permanent regression test for the five shapes the tactic could not prove: create lean/Acceptance/Shapes.ast.json as an exact copy of roadmap/zodac-hardening.shapes.ast.json, lean/Acceptance/Shapes.lean as an exact copy of roadmap/zodac-hardening.shapes.lean.txt, and lean/Acceptance/Shapes/Equiv.lean as an exact copy of roadmap/zodac-hardening.shapes-equiv.lean.txt (all three generated at plan time by the changed translator). In lean/Acceptance/Tests.lean add, following the Refactored checks there: renderDefs and renderEquiv of Acceptance/Shapes.ast.json with module name `Acceptance.Shapes` equal the two committed files, and StatementCheck.checkModule reports all five functions (litCmp, foldCmp, recvIte, recvLet, recvFold) proven. Everything that proves today must still prove unchanged: lean/Golden/Purchase/Equiv.lean, lean/Golden/Purchase/Properties.lean, lean/Acceptance/Refactored/Equiv.lean and Properties.lean, the swapSum check in lean/Semantics/Tests.lean, and the seven lean/CheckFixtures modules (their wrong theorems must still be accepted by Lean so that the statement checker is what rejects them; lean/StatementCheck/Tests.lean checks that). A scratch build at plan time showed all of these pass. If one does not, return blocked with the failing goal: never weaken a statement, add a hypothesis, or change Block 1 or Block 2.",
    "files": {
      "create": [
        "lean/Acceptance/Shapes.ast.json",
        "lean/Acceptance/Shapes.lean",
        "lean/Acceptance/Shapes/Equiv.lean"
      ],
      "modify": [
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/Golden/Purchase.lean",
        "lean/Acceptance/Refactored.lean",
        "lean/Acceptance/Tests.lean",
        "roadmap/zodac-1a-trust-chain.render-rules.md"
      ]
    },
    "tests": [
      "lean/Semantics/Tests.lean",
      "lean/Translate/Tests.lean",
      "lean/StatementCheck/Tests.lean",
      "lean/Golden/Purchase/Properties.lean",
      "lean/Acceptance/Tests.lean"
    ],
    "context": {
      "read": [
        "roadmap/zodac-hardening.tactic.lean.txt",
        "roadmap/zodac-hardening.shapes.ast.json",
        "roadmap/zodac-hardening.shapes.lean.txt",
        "roadmap/zodac-hardening.shapes-equiv.lean.txt",
        "lean/Semantics/Core.lean",
        "lean/Semantics/Tactic.lean",
        "lean/Semantics/Tests.lean",
        "lean/Translate/Render.lean",
        "lean/Translate/Tests.lean",
        "lean/Golden/Purchase.lean",
        "lean/Acceptance/Refactored.lean",
        "lean/Acceptance/Tests.lean",
        "lean/StatementCheck/Tests.lean",
        "roadmap/zodac-1a-trust-chain.render-rules.md"
      ],
      "patterns": "lean/Acceptance/Tests.lean already checks the Refactored module with renderDefs, renderEquiv and checkModule: add the Shapes checks in the same form."
    }
  },
  {
    "id": "s2",
    "wave": 1,
    "complexity": "complex",
    "class": "migrate",
    "dependsOn": [],
    "goal": "Widen packages/drt/src/generate.ts so generated programs have record fields of array type, and folds run over an array read from a record. The input generators (src/arbitrary.ts), the JavaScript printer (src/print-js.ts), both codecs and Lean drt-eval already handle any nesting: do not modify them. In `program`, a record field type is drawn from: int, an earlier record type of the same program, an array of int, or an array of an earlier record type (keep at most 3 fields per type and 1 to 3 types per program; a type still never refers to itself or a later type). In `choices`: a field read may now yield an array (drop the `type.kind !== 'array'` guard around field reads, keeping the condition that some record type has a field of the wanted type and is feasible); `feasible` treats an array type as buildable when a variable has it, when an earlier function returns it with feasible arguments, or (budget at least 2) when some record type that has a field of that array type is feasible at budget - 1; the fold's candidate array types also include every array-typed field of the program's record types. Keep the invariant stated in feasible's comment: a feasible type never leaves `choices` empty. `coverage` gains the key `fold:field` (a fold whose array is a field read), next to `field:nested` and `fold:computed`. Tests: in packages/drt/tests/generate.test.ts, `checkProgram` allows a field of type int, an earlier record, or an array of either, and COVERAGE_KEYS gains `fold:field`; the existing type checker in that test (`typeOf`) must keep passing for 200 programs; add a test that 200 programs at seed 1 contain a record type with an array field and a fold whose array is a field read. packages/drt/tests/semantics.test.ts (200 programs, 20 runs, seed 1, both Node binaries against Lean) must still find no disagreement, and its check that every coverage key is non-zero now includes `fold:field`: tune draw weights in generate.ts if a key stays at zero. A disagreement there is a real difference between eval and Node: return blocked with the program and the arguments, and never change lean/Semantics.",
    "files": {
      "modify": [
        "packages/drt/src/generate.ts",
        "packages/drt/tests/generate.test.ts"
      ]
    },
    "tests": [
      "packages/drt/tests/generate.test.ts",
      "packages/drt/tests/print-js.test.ts",
      "packages/drt/tests/semantics.test.ts"
    ],
    "context": {
      "read": [
        "packages/drt/src/generate.ts",
        "packages/drt/tests/generate.test.ts",
        "packages/drt/tests/semantics.test.ts",
        "packages/drt/tests/print-js.test.ts",
        "packages/drt/src/arbitrary.ts",
        "packages/drt/src/print-js.ts",
        "packages/frontend/src/ast.ts"
      ],
      "patterns": "generate.ts already weights calls and field reads and builds nested record types from earlier types: extend those same mechanisms."
    }
  },
  {
    "id": "s3",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Restructure packages/frontend/src for phase 2 without changing any output: every existing test passes unmodified, and the golden AST stays byte-identical. tests/compile.test.ts is listed as yours only because it is compile.ts's sibling: it pins the golden AST and must pass without a single edit, like every other existing test file. Do not modify ast.ts, diagnostics.ts or index.ts (packages/lint/tests/plugin.test.ts imports diagnostics.ts by its path; the public surface is index.ts). Target layout. context.ts (new): Context, Scope, `reject`, `declareName`, `onlyExported` moved out of types.ts, plus a `Site = { readonly ctx: Context; readonly scope: Scope; readonly expected?: Type }` and compile hooks on Context (`ctx.compile.expr(site, node)` and `ctx.compile.block(site, block)`) set by compile.ts, so construct modules never import the dispatcher and no import cycle exists; every handler takes at most 3 parameters. typed.ts (new): `Type = AstType | { readonly kind: 'bool' }`, a typed node union mirroring AstExpr where every node carries `type` (a comparison is a node of type bool; a let carries its binding type), and `toAst(node): AstExpr`, which writes the AST JSON version 2 shapes with their exact key order (let: kind, name, type, value, body; record: kind, type, fields). expressions.ts becomes the expression dispatcher: one table from ts.SyntaxKind to construct handler, and the rejection tables that replace expressionCode, binaryCode and prefixCode, with the same codes for the same syntax; statements.ts (new) does the same for statements and replaces statementCode; types.ts keeps type declarations and compileType, with typeCode turned into a table. One module per construct under src/constructs/: literal.ts, name.ts, arithmetic.ts (binary arithmetic and unary minus), comparison.ts, conditional.ts (?:), record.ts, field.ts, call.ts, fold.ts; statements (return, const, if) in statements.ts; functions.ts keeps function declarations and parameters. compile.ts builds the typed tree for each function, then serialises it with toAst. Expected types replace TypeScript's contextual type: remove `recordAlias` from checker.ts (keep `isBigInt` and the tsc diagnostics). A record literal takes its type from `site.expected` and is rejected with S114 when there is none, exactly as today. The rule that reproduces today's behaviour, checked at plan time against the current frontend: expected types flow into a function's returned value (its result type), an annotated const's value, each call argument (the callee's parameter type), each record field's value (the field's type), both branches of ?: and of an if statement (inherited), and through parentheses; there is none for an unannotated const's value or a field read's record. A fold's accumulator type is its explicit type argument when written as `xs.reduce<T>(...)`, otherwise the type of its init compiled with no expected type; the init gets the type argument as its expected type (or none), and the callback body gets the accumulator type. So `return xs.reduce((acc, v) => ({ x: acc.x + v }), { x: 0n })` is still rejected (S114 on both literals) while the same with `reduce<P>`, or with a variable init, is accepted. Comparisons become boolean-typed nodes produced by comparison.ts through the normal expression dispatcher (compileCondition goes away); an if or ?: condition must be a bool-typed node, and a bool-typed node anywhere else is rejected with S117 at that node, as today. The bigint checks of comparison operands (S106, S107 via isBigInt) keep their codes and positions. Add packages/frontend/tests/expected-types.test.ts pinning the plan-time table, each case a theorem file with `type P = { readonly x: bigint }`, `type Q = { readonly p: P; readonly n: bigint }` and `function take(p: P): bigint`: accepted are a returned literal, an annotated const, a call argument, a nested field value, ?: branches in a return and in an annotated const, a parenthesised return, a fold with `reduce<P>` and a literal init, a fold with a variable init and a literal body (as an expression body and as a block with return), and a literal passed to take inside an int fold; rejected with S114 are an unannotated const (one diagnostic), a field read on a literal (one), and a fold with a literal init and no type argument, in a return and in an annotated const (two each, on the body and on the init). Implementers cannot delete files, so expressions.ts, functions.ts and types.ts keep their names with new contents; leave no unused function or export behind.",
    "files": {
      "create": [
        "packages/frontend/src/context.ts",
        "packages/frontend/src/typed.ts",
        "packages/frontend/src/statements.ts",
        "packages/frontend/src/constructs/literal.ts",
        "packages/frontend/src/constructs/name.ts",
        "packages/frontend/src/constructs/arithmetic.ts",
        "packages/frontend/src/constructs/comparison.ts",
        "packages/frontend/src/constructs/conditional.ts",
        "packages/frontend/src/constructs/record.ts",
        "packages/frontend/src/constructs/field.ts",
        "packages/frontend/src/constructs/call.ts",
        "packages/frontend/src/constructs/fold.ts",
        "packages/frontend/tests/expected-types.test.ts"
      ],
      "modify": [
        "packages/frontend/src/checker.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/tests/compile.test.ts"
      ]
    },
    "tests": [
      "packages/frontend/tests/compile.test.ts",
      "packages/frontend/tests/subset.test.ts",
      "packages/frontend/tests/diagnostics.test.ts",
      "packages/frontend/tests/typescript-versions.test.ts",
      "packages/frontend/tests/expected-types.test.ts"
    ],
    "context": {
      "read": [
        "packages/frontend/src/ast.ts",
        "packages/frontend/src/checker.ts",
        "packages/frontend/src/compile.ts",
        "packages/frontend/src/diagnostics.ts",
        "packages/frontend/src/expressions.ts",
        "packages/frontend/src/functions.ts",
        "packages/frontend/src/index.ts",
        "packages/frontend/src/types.ts",
        "packages/frontend/tests/compile.test.ts",
        "packages/frontend/tests/subset.test.ts",
        "packages/frontend/tests/diagnostics.test.ts",
        "roadmap/zodac-1a-trust-chain.ast-schema.md",
        "roadmap/zodac-1a-trust-chain.diagnostics.md"
      ],
      "patterns": "The current expressions.ts and functions.ts hold every rule to keep; move each into its construct module rather than rewriting it, and let the unchanged tests prove nothing moved."
    }
  },
  {
    "id": "s4",
    "wave": 1,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [],
    "goal": "Add `zodac semantics [--lean-project <dir>] [--programs <n>] [--runs <n>] [--seed <n>]`, CI's entry point to the semantics loop (decision 3 of this plan). packages/cli/src/args.ts: a `semantics` command `{ command: 'semantics'; leanProject; programs: number; runs: number; seed: number | undefined }`; --programs defaults to 200 and --runs to 20, both positive integers, --seed a non-negative integer, each validated with the existing integer-option helper; --module, --out and --json and any positional argument are rejected with a UsageError like the other commands; the unknown-command message lists compile, verify, drt, semantics and help. packages/cli/src/semantics.ts: `semantics(command): Promise<number>` imports `@zodac/drt/semantics` lazily (as drt.ts imports the frontend), picks a seed when none is given and prints `seed <n>` first, calls runSemantics with nodes node and node22, and prints `<cases> cases agree over <programs> programs` and one line `coverage: <key>=<count> ...` in the result's key order, returning 0. On disagreement it prints one line per disagreement (`<function>(<args>): <side> <JSON outcome>, ...`, as drt.ts does), writes `<lean-project>/semantics.regressions.json` as `{ \"seed\", \"programs\", \"runs\", \"disagreements\": [{ \"function\", \"args\", \"outcomes\" }] }` with 2-space indentation and a trailing newline (CI uploads `lean/**/*.regressions.json`), prints `saved <k> disagreements to <file>`, and returns 1. A tooling failure prints `zodac semantics: <message>` and returns 2. packages/cli/src/main.ts: dispatch it and add it to HELP in the same style. Tests: parsing cases in packages/cli/tests/cli.test.ts; packages/cli/tests/semantics.test.ts runs it against the real lean/ project with programs 5, runs 3 and seed 1 and expects exit 0, the seed line, the agreement line and no lean/semantics.regressions.json afterwards (vitest timeout 600000 ms).",
    "files": {
      "create": [
        "packages/cli/src/semantics.ts",
        "packages/cli/tests/semantics.test.ts"
      ],
      "modify": [
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/tests/cli.test.ts"
      ]
    },
    "tests": [
      "packages/cli/tests/cli.test.ts",
      "packages/cli/tests/semantics.test.ts"
    ],
    "context": {
      "read": [
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts",
        "packages/cli/src/drt.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/drt.test.ts",
        "packages/drt/src/semantics.ts",
        "packages/drt/package.json"
      ],
      "patterns": "drt.ts is the command shape to mirror: lazy import, seed line, disagreement lines, exit codes 0, 1 and 2."
    }
  },
  {
    "id": "s5",
    "wave": 2,
    "complexity": "standard",
    "class": "repair",
    "dependsOn": [
      "s4"
    ],
    "goal": "Add GitHub Actions CI that runs inside the dev container image, built in every run (decision 2 of this plan). Nothing here can run in this environment: the gate checks only the script and its test, and the workflows prove out on the developer's first push. scripts/drt-ci.mjs: the one place that lists what DRT covers in CI. It exports `commands({ runs, programs, semanticsRuns })`, returning the argv arrays `['node', 'packages/cli/src/main.ts', 'drt', 'examples/golden/src/purchase.theorem.ts', '--module', 'Golden.Purchase', '--runs', String(runs)]`, the same for `examples/golden/fixtures/refactored.theorem.ts` with `Acceptance.Refactored`, and `['node', 'packages/cli/src/main.ts', 'semantics', '--programs', String(programs), '--runs', String(semanticsRuns)]`; run as a script (`node scripts/drt-ci.mjs --runs <n> --programs <n> --semantics-runs <n>`) it runs every command in order with inherited stdio, keeps going after a failure, and exits 1 if any exited non-zero. scripts/drt-ci.test.mjs (the tooling vitest project picks up scripts/**/*.test.mjs) checks `commands` for given numbers and that a missing option is an error. Use test(), not it(). .github/workflows/ci.yml, on push and pull_request: actions/checkout@v4; docker/setup-buildx-action@v3; docker/build-push-action@v6 with `context: devtools/docker`, `file: devtools/docker/Dockerfile`, `load: true`, `tags: zodac-dev:ci`, `cache-from: type=gha`, `cache-to: type=gha,mode=max`; then steps that each run `docker run --rm -u root -e ELAN_HOME=/builder/.elan -v \"$GITHUB_WORKSPACE:/workspace\" -w /workspace zodac-dev:ci -c \"<commands>\"` (the image's entrypoint is /bin/bash; root because the checkout belongs to the runner; ELAN_HOME because the toolchain is installed under /builder/.elan for the builder user). First command in each step: `git config --global --add safe.directory /workspace`. Steps: install (`pnpm install --frozen-lockfile`), gate (`pnpm lint && pnpm typecheck && pnpm format:check && pnpm check:words && pnpm decision verify && pnpm lean:build && pnpm test`), drt (`node scripts/drt-ci.mjs --runs 1000 --programs 200 --semantics-runs 20`), and on failure() actions/upload-artifact@v4 named `regressions` with path `lean/**/*.regressions.json` and `if-no-files-found: ignore`. .github/workflows/nightly.yml, on `schedule: - cron: '0 3 * * *'` and workflow_dispatch: the same image build, install and `pnpm lean:build`, then `node scripts/drt-ci.mjs --runs 100000 --programs 2000 --semantics-runs 50`; each zodac command prints its seed, so the log is the record; on failure() upload the same artifact. No workflow commits, pushes, opens issues, publishes or uses a token with write permissions: set `permissions: contents: read` at the top of both files.",
    "files": {
      "create": [
        "scripts/drt-ci.mjs",
        "scripts/drt-ci.test.mjs",
        ".github/workflows/ci.yml",
        ".github/workflows/nightly.yml"
      ]
    },
    "tests": [
      "scripts/drt-ci.test.mjs"
    ],
    "context": {
      "read": [
        "devtools/docker/Dockerfile",
        "package.json",
        "vitest.config.mts",
        "scripts/word-blocklist.mjs",
        "packages/cli/src/args.ts",
        "packages/cli/src/main.ts"
      ],
      "patterns": "scripts/word-blocklist.mjs is the shape of a repo tooling script that runs as a script and exports its logic for a test."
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