---
description: Turn a feature brief into a plan plus a Workflow script that runs it unattended in parallel waves of agents
---

# Agent Planning

Plans that AGENTS execute. Use it for anything new that is plan-worthy: it produces a roadmap structured for parallel execution, plus a runnable workflow state machine. For a larger feature it is the second of two commands: `/feature-prep` writes the intent brief, and this command plans from it.

**A plan runs as one unattended pass, and the developer reviews once, at the end.** Nobody commits, deploys, reviews or answers a question between waves, so nothing in a plan may depend on that. The safety a checkpoint would give lives inside the run instead: the tree is checked at wave boundaries, a failure stops only the steps that build on it, the final gate always runs, and what is still open reaches the developer in one place (the result, the acceptance notes and the plan's open risks).

The goal is faster cycles and fewer wasted tokens: the plan does the discovery ONCE, implementer agents execute without redoing it, each step verifies with `make step-test` and formats and lints exactly its own files with `make step-check`, and gate agents run the repo-wide checks at wave boundaries and at the end.

## Arguments

`$ARGUMENTS` - a prep file path (`roadmap/prep/<name>.md`), a plan name to regenerate, or a raw feature description.

## Optional prep

If `$ARGUMENTS` is a prep file, read it fully; it is the intent brief, and its Key Decisions are settled input. If it is a raw idea with real ambiguity (unclear purpose, open scope questions), recommend running `/feature-prep` first and stop. Only plan directly from a raw idea when the intent is already unambiguous.

A brief that spans several gated phases (a phase that ends at a go or no-go gate a person judges) gets one plan per phase, not one plan for all of them: a run cannot stop to ask whether a gate passed. Plan the first phase, and list the later phases under Out of scope.

## Planning context

Load `CONTRIBUTING.md`, `CLAUDE.md`, `.claude/STEP-COMPLEXITY.md` and `.claude/DECISION-CLASS.md`. Check `roadmap/` and `roadmap/archive/` for earlier plans that touched the same area and reuse their decisions instead of re-deciding. If the plan needs a NEW decision of architectural weight (a new package, a change to the AST JSON or the value codec other packages consume, a new part of the trusted base, a construct added to the subset, a new dependency), say so explicitly and stop for the developer before writing any plan.

Do the discovery NOW, thoroughly: read the affected packages, Lean modules and functions, note exact file paths and line numbers, and the existing patterns to copy. Every fact an implementer would otherwise have to rediscover belongs in the plan. Plan-time tokens are spent once; execution-time tokens are spent per agent.

## Outputs (two files, then STOP)

1. **The plan**: `roadmap/<descriptive-name>.md`
2. **The state machine**: `roadmap/workflows/<same-name>.mjs`

Open questions are settled BEFORE the script exists: nobody is there to answer one mid-run, so it surfaces as a blocked step. If the plan has any that a step needs answered to do its work, write the plan only, present its open questions as a checklist, and STOP; fold the developer's answers into the plan (Key Design Decisions and the affected steps) and only then write the script. A plan handed over with its script has no open questions left. A risk that no step waits on (a product call that can be revisited after seeing the result) does not block the run: list it under **Open risks for the end-of-run review** with its options.

Write both, present a summary (waves, agent count per tier), and STOP. Starting the run is the developer's call; never start execution yourself. The developer runs the plan via the Workflow tool (`scriptPath: roadmap/workflows/<name>.mjs`); see "Running the plan" below.

If the developer edits the plan, regenerate the script from the edited plan (`/agent-plan <plan-name>`); the script is derived, the markdown is the source of truth.

Both files are committed together, so a session on another machine or in the cloud can check out the branch and run the script. Rerunning after a block never needs a script edit: pass the previous run's results as `args.completed` (see "Running the plan"). Any other edit made only to rescue one run is not part of the plan: regenerate the script before committing it again. When the plan is complete, the main session moves it to `roadmap/archive/` and deletes its script, as a runbook step the developer approves.

## Plan format

The plan has two readers: the developer, who reads it before the run and again at the end, and the agents, who each see one step block and nothing else.

- Required sections: Summary (Current State, Target State), Architecture Overview, Implementation Plan (the steps), Success Criteria, Out of scope, Key Design Decisions, Open risks for the end-of-run review (may be empty), **Wave Plan**, Affected Files Summary, the runbook, Progress (empty; the scribe fills it).
- The sections for the developer state decisions, with file paths and line numbers for the code they refer to. No timelines, deployment sequence or rollback strategy unless asked for.
- The step blocks are the opposite: as exact as the implementer needs. Signatures, field names, expected strings and the values to write belong in the goal, because the implementer cannot ask and must not explore.
- Anything a goal pins that comes from the runtime, a library or Lean (what Node prints for `-7n / 2n`, a TypeScript compiler API shape, a Lean lemma's exact name in the pinned toolchain, a tactic's behaviour) is checked at plan time by running it, not written from memory. Data too large for a goal goes in a file next to the plan (`roadmap/<name>.<what>.json`) that the step lists under `context.read`.
- Dependency analysis: the AST JSON shape and the value codec before everything that reads them (the elaborator, both DRT loops); `eval` and its standard-library lemmas before the elaborator's tactic; a `lean_lib` entry in `lean/lakefile.toml` before the modules under it; a package's `package.json` and `tsconfig.json` before its sources.
- Dependencies are installed before the run, never during it: implementers cannot run `pnpm add` or `lake update`, and both ask for a person. List every new dependency in the runbook as a main-session step, with its decision class (B10), done before the script starts.

### Wave Plan section

A table of waves: wave number, step ids, and why the steps are independent. Invariants the plan MUST satisfy:

- A step is one coherent change, sized by what an agent can hold and verify, not by a file count. It owns every file that change touches: the sources, their tests, and any existing test that pins output the step changes. Split a step when its parts could fail independently, not to stay under a number.
- No two steps in the same wave touch the same file. When in doubt, split into separate waves; serialization is cheaper than a write conflict. The script refuses to start when this is violated.
- A step does not read a file another step of the same wave modifies, unless what it reads there is stable (a path, a pattern to copy).
- Hotspot files are edited by at most one step per wave: `lean/lakefile.toml`, each Lean library's root module (the file that imports every module of the library), `pnpm-workspace.yaml`, `vitest.config.mts`, `oxlint-config-shared.mts`, and a package's `package.json` or barrel `index.ts`. Batch a wave's additions to one of them into one step instead of spreading them.
- The dependency graph is acyclic and a step only depends on earlier waves.
- Waves follow dependencies only: what others build on goes first, cleanup that needs every reader gone goes last. Put the foundations in the earliest and smallest waves, because the wave check after them is what protects everything later.

### Step structure

Each step is a heading and an agent-parsable block. The block is the single source: the state machine embeds it and the implementer sees only it. Add a line of prose above the block only for what the developer needs and the agent does not (why the step exists, why it was split).

````markdown
### Step s3: [One-line goal]

```yaml step
id: s3
wave: 2
complexity: complex
class: undo
dependsOn: [s1]
goal: >
  One-paragraph goal, self-sufficient: an implementer sees ONLY this block
  plus the context files below.
files:
  create:
    - packages/codec/src/decode.ts
    - packages/codec/tests/decode.test.ts
  modify:
    - packages/codec/src/index.ts
tests:
  - packages/codec/tests/decode.test.ts
context:
  read:
    - packages/codec/src/encode.ts
    - packages/codec/tests/encode.test.ts
  patterns: "encode.ts in the same package is the shape to mirror"
```
````

Field meanings:

- `class`: `undo | repair | migrate | answer`, exactly as defined in `.claude/DECISION-CLASS.md`. A step inherits the class of the highest decision it closes. **Waves run unattended, and an unattended run closes only Undo**: a step above Undo must either have had its decision settled in the plan already (so the step itself only executes it) or does not belong in a wave at all. This is the testable form of "blocked over improvising": an implementer that reaches an open decision asks *would a revert fix this if I chose wrong?*, and returns blocked with the handback its class owes when the answer is no.
- `complexity`: `trivial | standard | complex`, exactly as defined in `.claude/STEP-COMPLEXITY.md`. It picks the agent (`implementer`, or `implementer-complex` for `complex`), the model and the reasoning effort. Judge by blast radius and subtlety, not diff size. An optional `model:` overrides the tier for a reason stated in the step's prose.
- `files`: `create` and `modify`. Test files the step writes belong here too (`tests/` beside the code). There is no `delete`: implementers cannot remove files (Edit/Write cannot, and their Bash allows only `make step-test`, `make step-check` and read-only git). List deletions in the plan's runbook as a main-session step, and write every step so it is green whether or not the file it replaces still exists. The same goes for permission changes (`.claude/settings.json` allow/deny lists, the regulator's allowed commands, `.claude/agents/*` definitions): implementers rightly refuse them without direct user approval, so they are main-session steps too. **Every additional permission is Migrate class or above** under `.claude/DECISION-CLASS.md`, because it widens what every future unattended run may do: state at least two real options or the constraint that forces one, and name who the widening pulls in. An agent never grants itself a permission. Every decision above Undo, permissions included, gets a row in `roadmap/decision-log.csv` via `pnpm decision add`; Undo decisions are not logged. Wave agents cannot run it, so the main session records planning decisions before the run and, after it, every decision an agent reports in its results.
- `tests`: the test files (or source files with sibling tests) that prove the step; the script turns them into `make step-test FILES="..."`, the only command implementers can run. A Lean file listed here is checked by elaborating it (`lake build <Module>`): its theorems are its tests. Leave it empty (`tests: []`) for steps with no covering vitest test or Lean module (configs, docs, tooling): `step-test` exits non-zero when nothing resolves, so such a step skips scoped verification, says so in its prose, and relies on the gate. Formatting and lint are not tied to `tests`: the script tells every step to run `make step-check` over its full `create` + `modify` list (oxfmt in place, oxlint, tsc errors limited to those files, `lake build` with a failure on any `sorry` in them, and the banned-words list), because `step-test` only ever sees the test files.
- `context.read`: the complete reading list; an implementer that needs more must return blocked, so make this list complete.
- A rule in an agent definition that a step does not follow needs a sentence in the goal saying so (for example a source file that gets no test of its own because a sibling step's test covers it). Otherwise the implementer blocks or writes a file the plan does not list.

## Standard agents

Defined once in `.claude/agents/`, referenced by every plan:

- **implementer** / **implementer-complex**: execute one step test-first, touch only the listed files, verify with `make step-test`, format and lint their own files with `make step-check`, return blocked instead of improvising. Same role; the complex one runs at high effort and must name and test the invariant.
- **gate**: runs after all waves, always, and as the check at wave boundaries (there without `pnpm build`). `git status` plus the repo-wide checks: lint, typecheck, test, format check, banned words, the Lean build and the decision-log check. Attributes failures to steps and files, never fixes anything.
- **acceptance**: runs after the gate, one agent per group of 15 steps. Reads each step's goal back against the tree and reports the obligations it does not contain, graded `blocking` or `note`. It exists because a green gate says nothing about coverage: code nobody wrote breaks no test. Read-only, judges against the plan alone.
- **scribe**: runs once after a GREEN result. Writes the run into the plan's Progress section. Records, never fixes.

Do not define ad hoc agents inside a plan. If no existing agent fits and a plan needs a new agent kind (e.g. a migration runner), propose it as a new `.claude/agents/<name>.md` so it standardizes over time.

## The state machine (`roadmap/workflows/<name>.mjs`)

A Workflow-tool script, plain JavaScript, no filesystem access, so the steps are EMBEDDED as data generated from the yaml blocks. Structure: one phase per wave running its steps with `parallel()` (a real barrier: later waves depend on earlier ones), then the gate, then the acceptance check, one bounded repair round serving both, and on green a Record phase where the scribe writes the run into the plan. Green means the gate passed AND acceptance found no blocking gap; a lost acceptance report is not green.

Because nobody looks at the tree between waves, the script does:

- **Wave checks.** After every wave but the last, once the plan has run 8 or more steps, a gate agent checks the tree. A red check gets one repair round and a recheck. If it is still red, the steps owning the failing files are marked `red` and only the later steps that depend on them are skipped; independent work continues.
- **The final gate always runs**, also when steps were blocked, so the result says how healthy the tree is and not only which steps stopped.
- **Repairs may edit a test no step owns** when the gate names it, because changed output can break a test the plan did not list. Any other file outside the plan stays off limits.

Template to instantiate:

```js
export const meta = {
  name: 'codec-decode',
  description: 'Execute roadmap/codec-decode.md: 2 waves, gate, acceptance, one repair round',
  phases: [
    { title: 'Wave 1' },
    { title: 'Wave 2' },
    { title: 'Gate' },
    { title: 'Acceptance' },
    { title: 'Repair' },
    { title: 'Record' },
  ],
}

// Generated from roadmap/codec-decode.md by /agent-plan. The markdown is
// the source of truth; regenerate this file after editing the plan.
const PLAN = 'roadmap/codec-decode.md'

const STEPS = [
  // one object per yaml step block: { id, wave, complexity, model?, dependsOn, goal, files, tests, context }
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
```

Script rules: `meta` is a pure literal with one phases entry per wave plus Gate, Acceptance, Repair and Record; no `Date.now()` / `Math.random()` / `new Date()` (Workflow scripts forbid them); `STEPS` must match the plan's yaml blocks field for field, `dependsOn` included (a blocked step skips its dependents by it). Do not use `node --check`: the Workflow runtime wraps the script in a function, so its top-level `return` is legal there and a syntax error to Node. Instead, before presenting it, run the script once with stubbed `agent`/`parallel`/`phase`/`log` globals (a throwaway test runner script in `/tmp/claude-transient/`), which also exercises the per-wave file-overlap check.

Then lint the plan: `node .claude/scripts/plan-lint.mjs roadmap/workflows/<name>.mjs`. It catches the defects that stopped past runs: modify/read paths that will not exist when the step runs, source files modified without their existing sibling test, off-layout test paths, "same as sNN" references to a step in the same or a later wave, and repo symbols named in a goal whose file is not in the read list. Fix every error (in the plan and the script) before presenting it, and review each warning; fix it or say in the summary why it is fine.

## Running the plan (main-session runbook, goes at the end of every plan)

1. The developer asks to run it: Workflow with `scriptPath: roadmap/workflows/<name>.mjs`. The run goes from the first wave to the result without stopping; the developer's review comes after it, on the Final report.
2. On green, the workflow's own scribe has already written the Progress section; the main session spot-checks it against `results` instead of writing it.
3. If `status` is `blocked`: the run finished every step that did not wait on a stopped one, and returns `blocked` (the steps that failed or were lost), `red` (steps whose files still failed a wave check after repair), `skipped` (the steps behind either) and the final gate's `verdict` for the tree as it stands. Fix the plan for the blocked steps and the code for the red ones, regenerate the script, and run it again with `args: { completed: <the returned results> }` and no `resumeFromRunId`: finished steps are skipped, so only the fixed and skipped steps run. If `status` is `red`: fix what remains in the main session or re-plan; the recording falls back to the main session. Read the returned `acceptance` report even on green, because its `note` findings are real deviations that were never repaired.
4. On green, run `/simplify`, then review in the two passes of `.claude/REVIEW-RISKS.md`:
   - Pass 1 is `/code-review` at **medium** effort over the whole diff, delegated to a `model: sonnet` general-purpose agent (a full-plan diff at high effort costs too much).
   - Pass 2 is one agent per risk category that has changed files.

   Verify each finding against the code, then triage: fix what matters, and list what was skipped and why. Re-run the touched checks, then run Pass 2 again over the files the fixes changed.
5. Emit the **Final report** (format below) as the turn's closing message. Never `git add` or `git commit`; staging is the developer's.

## Final report (the closing deliverable of every run)

The last message of the run is this report, and nothing after it. Keep it as short as possible without losing context: complete sentences, paths where they help, no filler. Five parts, in order:

1. **Commit**: one imperative one-liner (~70 chars) the developer can use verbatim, ending with the repo's Co-Authored-By trailer only if asked to commit.
2. **Changes**: a few lines on what changed and where (the packages, Lean modules and files that matter), not a file-by-file dump.
3. **Review first**: the one to three things most worth the developer's eyes, each with its path, ranked.
4. **Decisions**: calls made or changed during the run, one line each (cite the plan section). Empty is fine; say so.
5. **Problems**: known bugs, bypasses, deferrals, follow-ups, anything that failed or was skipped and why. Never hide a problem to make the report look clean; "none" only when true.

## Token discipline (why this command exists)

- Discovery happens at plan time, once. An implementer prompt contains everything: goal, files, reading list, pattern, verify command. Implementers that explore beyond their reading list are a planning failure; fix the plan, not the agent.
- Implementers verify with `make step-test` and `make step-check` only, both scoped to their own files; their frontmatter hook (`.claude/hooks/agent-bash-guard.mjs`) enforces it. The gate runs the repo-wide checks at the end, twice at most (repair recheck), plus once per wave boundary on plans large enough to need it. Acceptance runs no check at all: it reads, which is why it can afford to run on every plan.
- The tier puts high effort only where a wrong answer would be silent; trivial steps run on sonnet.
- Waves put the wall-clock where the dependencies are; disjoint file lists make worktree isolation unnecessary, so don't use it.
- One repair round per check, bounded. If the final gate is still red after repair, the state machine returns and a human-paced session takes over.
