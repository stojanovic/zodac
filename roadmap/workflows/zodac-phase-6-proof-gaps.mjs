export const meta = {
  name: 'zodac-phase-6-proof-gaps',
  description: 'Execute roadmap/zodac-phase-6-proof-gaps.md: 2 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/zodac-phase-6-proof-gaps.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/zodac-phase-6-proof-gaps.md'

const STEPS = [
  {
    "files": {
      "create": [
        "packages/cli/src/statements.ts",
        "packages/cli/src/placeholder.ts",
        "packages/cli/tests/placeholder.test.ts"
      ],
      "modify": [
        "packages/cli/src/verify.ts",
        "packages/cli/src/lock.ts",
        "packages/cli/tests/lock.test.ts"
      ]
    },
    "context": {
      "read": [
        "packages/cli/src/lake.ts",
        "packages/cli/src/report.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/tests/lean-project.ts",
        "packages/cli/tests/properties.test.ts",
        "packages/properties/src/lean-project.ts",
        "packages/properties/src/runner.ts",
        "lean/Golden/CreditWallet/Wallet/Equiv.lean"
      ],
      "patterns": "program() in packages/properties/src/runner.ts starts one of Zodac's own programs with LEAN_PATH. runLake in lake.ts is the shape of an asynchronous spawn. writeProject in properties.test.ts makes a project with leanProject."
    },
    "id": "s1",
    "wave": 1,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [],
    "goal": "Lean writes no output for a file with an error, so one failed proof in a generated <M>/Equiv.lean hides the results of every other function in M. Build the part that gets them: it compiles a copy in which the failed proofs are replaced by `sorry`, lets the unchanged statement checker judge that copy, and names the function to blame. verify does not call it yet; step s2 does.\n\n1. packages/cli/src/statements.ts (new). Move these out of packages/cli/src/verify.ts without changing them, and export them: class CheckError, type Target ({ module, ast }), isVerdict (stays private), parseVerdicts, brokenProofs. verify.ts imports them from there. This avoids an import cycle.\n\n2. packages/cli/src/lock.ts: export\n     export type Calls = (key: string) => readonly string[]\n     export function functionCalls(asts: ReadonlyMap<string, AstModule>): Calls\n   For \"<Module>.<function>\" it returns the keys of the functions its body calls or uses as a value, imported ones under their own module, without itself. Use the existing resolver and exprNames, and let astHashes use the same code for its callees if that stays simple. No hash may change.\n\n3. packages/cli/src/placeholder.ts (new):\n     export async function recheck(lean: string, failed: readonly Target[], asts: ReadonlyMap<string, AstModule>): Promise<ReadonlyMap<string, readonly Verdict[]>>\n   `failed` holds modules whose definitions build and whose equivalence files do not, in config order, so an imported module comes before the ones that import it. The result has an entry for each module that could be judged; a module that could not be is left out, and the caller falls back to what it reports today.\n\n   a. Make a temporary directory T (mkdtemp in os.tmpdir(), prefix 'zodac-placeholder-') and remove it in a finally. Never write inside `lean`.\n   b. Lean takes a module from the first directory of LEAN_PATH that has the module's top-level name, so T must hold everything under that name. For each distinct first component R of the failed modules, link (symlink) R.olean, if it exists, and every *.olean below R/ from <lean>/.lake/build/lib/lean into the same place in T. Leave out the <M>/Equiv.olean of every failed module, also when it exists: Lake removes the output of the module that failed, but an importing module keeps the one of an earlier build. Decide by the list, never by whether the file is there.\n   c. For each failed module in order, write its committed Equiv.lean to T/<M path>/Equiv.lean and compile it there:\n        lean --json --root=T -o T/<M path>/Equiv.olean T/<M path>/Equiv.lean\n      with cwd `lean` (its lean-toolchain picks the version) and LEAN_PATH = T, then toolProject(lean).leanPath from '@zodac/properties/lean-project'. Without --root Lean refuses a file outside the current directory. With --json Lean prints one JSON object per line on stdout; an error has severity \"error\", pos.line (1-based) and data (the message).\n      Exit 0: compiled. Otherwise replace the proof of every theorem an error lies in, and compile again. The theorem is the last line starting with 'theorem ' at or above the error's line. Its statement ends at the first line from there on that ends in ' := by' or ' :='. Its proof is the lines after that up to the next empty line. Replace the first proof line with '  sorry' and the others with empty lines, so later errors keep their line numbers.\n      Give the module up, leaving it out of the result, when an error lies in no theorem, when the theorem has its proof on the statement's own line, when the theorem was already replaced, or when Lean fails without an error object or cannot be started (ENOENT). A module that imports one given up will fail on its import and is given up the same way.\n   d. If no module compiled, return the empty map without running anything else. Otherwise build the checker with lakeBuild(lean, ['@zodac/check-statements']), throwing CheckError with lastLines of the log if it does not build, and run <toolProject(lean).dir>/.lake/build/bin/check-statements with the pairs <lean>/<astPath(module)> <module>, the same cwd and LEAN_PATH. `lake exe` would replace LEAN_PATH, so start the program itself. Apply the rules checkStatements in verify.ts applies: exit 0 or 1 only, parseVerdicts, and exit 0 exactly when every verdict is proven. Otherwise throw CheckError.\n   e. Turn the checker's verdicts into the result:\n      - A function whose own theorem was replaced is { status: 'unproven', reasons: ['Lean rejected the proof: <first line of the message> (<M path>/Equiv.lean:<line>)'] }, whatever the checker said of it. brokenProofs shows how a theorem's name gives the function; the theorem g__imported of an imported g belongs to no function here.\n      - A function whose reasons contain 'unapproved axioms: sorryAx' is unproven, and that reason becomes 'depends on unproven X', where X lists, separated by ', ', the functions with a replaced theorem that it reaches through functionCalls. Walk through any number of calls and through imports. Name a function of the same module as f and one of another module as Other.Module.f. When the walk finds none, the reason is 'depends on a proof Lean rejected'. Its other reasons stay.\n      - A proven verdict stays, and any other status stays as it is.\n\nInvariant: a function is proven here only if check-statements said \"proven\" and none of its own theorems was replaced. The checker's allowed axioms and code are not touched.\n\nTests in packages/cli/tests/placeholder.test.ts, written first, against real Lean. Make a project with leanProject('zodac-placeholder-') from tests/lean-project.ts. It has the library Fix. Write two theorem files and a zodac.config.json with sourceRoot '.', lean 'lean' and the modules Fix.Base and Fix.Above, and run the CLI's compile --config once in beforeAll. base.theorem.ts exports low(a: bigint) returning a + 1n, middle(a) returning low(a) * 2n, high(a) returning middle(a) + 1n, and sound(a) returning a - 1n. above.theorem.ts imports high and sound and exports across(a) returning high(a) + 1n and fine(a) returning sound(a) + 1n. Break a proof by editing the generated file: replace the tactic line of low__limit in lean/Fix/Base/Equiv.lean with '  fail \"broken on purpose\"'. Build the definitions with lakeBuild. Then recheck on both modules must give exactly:\n  Fix.Base: low unproven with Lean's message, middle and high unproven with 'depends on unproven low', sound proven.\n  Fix.Above: across unproven with 'depends on unproven Fix.Base.low', fine proven.\nAlso test: a second broken proof in Fix.Above names both; no file under lean/ is new or changed afterwards and no zodac-placeholder- directory is left; the same results when both equivalence modules were built before the proof was broken, which leaves an old Fix/Above/Equiv.olean; an error outside any theorem (append 'def x : Int := \"x\"' to the Equiv file) leaves the module out. In lock.test.ts test functionCalls on the golden modules: Golden.CreditWallet.Wallet.sumAmounts calls both Golden.CreditWallet.Money.sumBy and the function it passes, Golden.CreditWallet.Wallet.spendAmount.",
    "tests": [
      "packages/cli/tests/placeholder.test.ts",
      "packages/cli/tests/lock.test.ts"
    ]
  },
  {
    "files": {
      "create": [
        "packages/cli/tests/verify.test.ts"
      ],
      "modify": [
        "packages/cli/src/verify.ts",
        "packages/cli/src/report.ts",
        "packages/cli/src/properties.ts",
        "packages/cli/src/main.ts",
        "packages/cli/tests/cli.test.ts",
        "packages/cli/tests/properties.test.ts"
      ]
    },
    "context": {
      "read": [
        "packages/cli/src/statements.ts",
        "packages/cli/src/placeholder.ts",
        "packages/cli/tests/placeholder.test.ts",
        "packages/cli/src/lake.ts",
        "packages/cli/src/property.ts",
        "packages/cli/src/results.ts",
        "packages/cli/src/generate.ts",
        "packages/cli/tests/lean-project.ts",
        "packages/cli/tests/property.test.ts"
      ],
      "patterns": "proofReport and approvalReport in report.ts already have a not-checked status. fakeProject and configProject in cli.test.ts are the stand-ins to extend."
    },
    "id": "s2",
    "wave": 2,
    "complexity": "complex",
    "class": "undo",
    "dependsOn": [
      "s1"
    ],
    "goal": "Make verify tell three cases apart: generated definitions that do not build (not checked, exit 2), a failed proof (unproven, exit 1 when the module must prove), and a function that depends on a failed proof (unproven, naming it). The decisions are settled; this step carries them out.\n\n1. verdicts in packages/cli/src/verify.ts. Export it with this signature:\n     export type Found = { readonly verdicts: ReadonlyMap<string, readonly Verdict[]>; readonly unbuilt: ReadonlyMap<string, string>; readonly firstError: string | undefined }\n     export async function verdicts(lean: string, targets: readonly Target[], typesOnly: readonly string[] = []): Promise<Found>\n   `typesOnly` names the configured modules without functions, which have no equivalence module to build. The check that every target has functions stays first.\n   a. Build <M>.Equiv of every target and <M> of every typesOnly module together. If that succeeds, run checkStatements on all targets as today. This path must stay one build and one checker process.\n   b. Otherwise print lastLines of the log to stderr, as today, and build all the definitions modules together: <M> of every target and typesOnly module. If that fails, build each alone. A module that does not build goes into `unbuilt` with its reason: '<names> did not build', where the names are the lines '- <Module>' of its own log, joined with ', '. Lake names the module that failed, so an importing module names the imported one. Without such lines use the first line of the log that starts with 'error: ' without that prefix, or 'lake gave no error'.\n      firstError is the first error of the build of all definitions modules: from the first line that starts with 'error: ' up to, not including, the next line that starts with 'error: ', 'warning: ', 'info: ', 'trace: ', 'Some required ', '✖', '⚠', '✔' or 'ℹ'.\n   c. Each target that is not in `unbuilt` is built alone as <M>.Equiv, as today. Those that build go to checkStatements. The others go to recheck(lean, failed, asts) of placeholder.ts together, in config order, with the ASTs of all targets. Call recheck only when each name in their logs' '- ' lines is the Equiv module of a target; otherwise, and for each module recheck leaves out, report what notBuilt reports today.\n   d. Every function of a target in `unbuilt` gets the verdict { status: 'not-checked', reasons: [reason] }.\n\n2. packages/cli/src/report.ts. translation.status becomes 'proven' | 'unproven' | 'not-checked'. moduleReport passes 'not-checked' on; a function without a verdict stays unproven. ModuleReport gets no new key and Report.version stays 1: nothing has been released, and a property's proof already has this value.\n   The summary prints, for a module with not-checked functions, one line '    not checked: <reason>' in place of a line per function. The construct table counts neither those functions nor their proofs. In attention(), a property whose proof is not checked gets 'Next: correct what does not build, then run zodac verify --config <config>'.\n\n3. Properties. A property file that covers a module in `unbuilt` is not built, judged or searched for helpers. GateInput in packages/cli/src/properties.ts gets `readonly unbuilt?: ReadonlyMap<string, string>`, and JudgedFile in report.ts gets `readonly notChecked?: string`, the reason of the first covered module in `unbuilt`. Such a file has empty proofs and approvals, helpers null and no problems. propertyFileReport then reports proof { status: 'not-checked', reasons: [reason] } and approval { status: 'not-checked' } for each of its properties. No approval may be called awaiting because of this. The other property files are judged as today, and the base is still read. property.ts does not pass `unbuilt` and does not change.\n\n4. verifyProject. moduleReports passes the modules without functions as typesOnly and also returns `unbuilt` and `firstError`. For each unbuilt module print one line to stderr, whatever mustProve says:\n     error: <Module> was not checked (<reason>)\n   and no line per function for it. The lines for unproven functions stay as they are. The exit code is 2 if `unbuilt` is not empty, else 1 if fails(report), else 0. With exit 2, after the summary or the JSON, write to stderr as the very last output: a line 'The first error Lean reported:' and firstError.\n   The report files of the modules are still written.\n\n5. The single-module form, verify --module. Its only target is the module. When its definitions do not build it prints '<f>: translation from AST not checked (<reason>) | Node comparison: not run | properties: not tracked' per function, or status 'not-checked' in the JSON of toReport, then firstError last on stderr as above, and exits 2. When its equivalence module does not build, it shows the results of recheck. When the proofs of a module it imports do not build, the message stays as it is today, because only the config names the other modules.\n\n6. packages/cli/src/main.ts: in the help of verify --config, say that it exits with 2 when the base cannot be read or a generated module does not build. In the comment above the try at the end of the file, say that 1 means a rejected theorem file or an unproven translation, as now, and 2 also means generated Lean that does not build.\n\nInvariant: nothing is reported proven that check-statements did not call proven, an unbuilt module never gives exit 0 or 1, and a run in which everything builds starts the same processes and prints the same text as before.\n\nTests, first. In cli.test.ts the stand-in lake gets FAKE_FAIL: a space-separated list of '<target>=<cause>'. A build that names such a target exits 1 and prints 'error: <Cause/Path>.lean:3:7: broken on purpose', the detail line '  on purpose', 'Some required targets logged failures:' and '- <Cause>'. FAKE_BUILD_CODE is then no longer needed. Its PATH has no lean, so recheck finds nothing there and today's reasons remain. The table 'verify with $label exits $exit' gets one row per cause: the equivalence module does not build (exit 1) and the definitions do not build (exit 2). New tests with configProject: definitions that do not build give exit 2 with mustProve false, 'not checked' in the summary and the report file, and the error block as the last text of stderr; with two modules, the second one is still proven and reported; a module importing the broken one is not checked and its reason names the broken one; a types-only module that does not build gives exit 2; a failed proof in one mustProve module and unbuilt definitions in another give exit 2.\nIn packages/cli/tests/verify.test.ts, against real Lean with leanProject: the two theorem files of placeholder.test.ts, one proof broken in the generated file, and verdicts() called with both ASTs, as verify --config would stop at the edited file. It gives the per-function results. Then the same for a definitions file broken by hand, through verify --module: exit 2.\nIn properties.test.ts: propertyGate with `unbuilt` for Fix.Small leaves both files unjudged, and the report says not-checked for proof and approval with the reason.\nTwo existing tests change on purpose: the row at cli.test.ts:337, and any that names FAKE_BUILD_CODE.",
    "tests": [
      "packages/cli/tests/verify.test.ts",
      "packages/cli/tests/cli.test.ts",
      "packages/cli/tests/properties.test.ts"
    ]
  },
  {
    "files": {
      "create": [],
      "modify": [
        "docs/config.md",
        "docs/properties.md",
        "docs/writing-theorem-files.md",
        "packages/cli/ZODAC.md",
        "README.md"
      ]
    },
    "context": {
      "read": [],
      "patterns": "The tone of docs/properties.md. Banned words are checked by make step-check."
    },
    "id": "s3",
    "wave": 2,
    "complexity": "standard",
    "class": "undo",
    "dependsOn": [
      "s1"
    ],
    "goal": "The docs describe verify as it was. Change these places, in plain words and short sentences, and nothing else. This step has no test of its own.\n\nThe new behavior: when generated definitions do not build, their functions are \"not checked\", with the reason '<Module> did not build'. So are the functions of a module that imports them, and the properties of a file that covers either. verify still checks everything else, exits 2 whatever mustProve says, and prints Lean's first error last. When only a proof fails, every other function of the module keeps its own result. A function that reaches the failed one through calls is unproven with the reason 'depends on unproven f', or 'depends on unproven Other.Module.f' across modules.\n\n- docs/config.md, \"zodac verify\": step 2 of the numbered list (\"A module that does not build is unproven ...\") says the above. To get the other results, verify compiles a copy of the equivalence file in a temporary directory, with a placeholder for the failed proofs, and check-statements judges it; the copy is deleted and nothing in the project changes. In the exit table, row 2 also names a generated module that does not build, and says that 2 wins over 1. Row 1 stays. In \"The report\", translation also has 'not-checked' when the module did not build, and proof and approval of a property have it when a covered module did not. `version` stays 1. The sentence on the printed summary near the end of the section also says that a module that was not checked is one line.\n- docs/properties.md: after \"When a property file does not build, all its properties are unproven ...\", add that properties are not checked, and verify exits 2, when a module the file covers does not build.\n- packages/cli/ZODAC.md: step 4 of the numbered list, on an unproven function: also say that with 'depends on unproven f' it is f to correct, and that 'was not checked' means the generated Lean does not build, which is a fault in Zodac to report with the error printed last. In the exit code table, row 2 already covers it; leave it.\n- docs/writing-theorem-files.md, \"When a file compiles and a function does not prove\": the sentence \"One such function also stops the proofs of others in its file, so correct it first.\" is no longer true. Write that functions that call it are reported as \"depends on unproven\" with its name, so correct it first. Leave the table.\n- README.md, item 2 of the three results: say that differential random testing runs the original TypeScript in Node and the same function in Zodac's Lean interpreter, which follows the formal semantics, on generated inputs, and compares the results. It does not run the readable definition: only the proof covers that.",
    "tests": []
  }
]

// Changed by the main session before the run and not committed yet. Repairs may not touch them: the lock hashes most.
const BEFORE_RUN = [
  "docs/diagnostics.md",
  "docs/render-rules.md",
  "docs/writing-theorem-files.md",
  "examples/golden/fixtures/pattern-variants.theorem.ts",
  "examples/golden/fixtures/patterns.theorem.ts",
  "examples/golden/tests/patterns.test.ts",
  "lean/Acceptance/Tests.lean",
  "lean/Semantics.lean",
  "lean/Semantics/Core.lean",
  "lean/Semantics/Splits.lean",
  "lean/Semantics/Tactic.lean",
  "lean/Translate/Render.lean",
  "lean/Translate/Tests.lean",
  "packages/frontend/src/constructs/comparison.ts",
  "packages/frontend/src/constructs/union.ts",
  "packages/frontend/src/diagnostics.ts",
  "packages/frontend/src/semantics-names.json",
  "packages/frontend/tests/diagnostics.test.ts",
  "packages/frontend/tests/subset.test.ts",
  "packages/lint/src/reserved-names.json",
  "lean/Acceptance/Patterns.ast.json",
  "lean/Acceptance/Patterns.lean",
  "lean/Acceptance/Patterns/Equiv.lean",
  "lean/Acceptance/PatternVariants.ast.json",
  "lean/Acceptance/PatternVariants.lean",
  "lean/Acceptance/PatternVariants/Equiv.lean",
  "zodac.lock",
  "roadmap/decision-log.csv"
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
