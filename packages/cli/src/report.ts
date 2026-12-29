import type { AstFunction, AstModule } from '@zodacjs/frontend'
import type { ApprovalState, Process } from '@zodacjs/governance'
import type { PropertyResult, Score, Survivor } from '@zodacjs/properties'
import { type ConfigModule, CONSTRUCTS, type Construct, constructs } from './config.ts'
import { hashOf } from './lock.ts'
import { covering, coveringSource, type DrtResult, type PropertyFacts, type SavedMutation, type SavedTests } from './results.ts'

export type Verdict = { readonly name: string; readonly status: string; readonly reasons: readonly string[] }

type ProofStatus = 'proven' | 'unproven' | 'not-checked'

/** A function without a verdict, or with one of another status, counts as unproven, never as proven. */
export function translationStatus(verdict: Verdict | undefined): ProofStatus {
  return verdict?.status === 'proven' || verdict?.status === 'not-checked' ? verdict.status : 'unproven'
}

type Compared = { readonly cases: number; readonly seed: number; readonly nodes: readonly string[] }

export type NodeComparison =
  | ({ readonly status: 'passed' } & Compared)
  | ({ readonly status: 'failed'; readonly disagreements: number } & Compared)
  | { readonly status: 'not-run' }
  | ({ readonly status: 'stale'; readonly reason: string } & Compared)
  | { readonly status: 'not-compared-directly'; readonly through: readonly string[] }

export type FunctionReport = {
  readonly name: string
  /** The line of the TypeScript it is declared at. A lifted arrow function has that of the function it was written in. */
  readonly line: number
  readonly source: string
  /** `not-checked` when the definitions do not build, which says nothing of the proof. */
  readonly translation: { readonly status: ProofStatus; readonly reasons: readonly string[] }
  readonly nodeComparison: NodeComparison
  readonly constructs: readonly Construct[]
}

/** `not-run` until a mutation run has saved a result for exactly this source. */
export type Mutation =
  | { readonly status: 'not-run' }
  | { readonly status: 'stale'; readonly reason: string }
  | {
      readonly status: 'scored'
      readonly scores: { readonly rules: Score; readonly checks: Score }
      readonly seed: number
      readonly runs: number
      /** `accepted` is the registry's reason. An accepted survivor still counts as survived. */
      readonly survivors: readonly (Survivor & { readonly accepted: string | null })[]
      /** Why a listed property judged no change, by its full name. */
      readonly unjudged: Readonly<Record<string, string>>
    }

export type ModuleReport = {
  readonly module: string
  readonly file: string
  readonly source: string
  readonly mustProve: boolean
  readonly proven: number
  readonly total: number
  readonly functions: readonly FunctionReport[]
  readonly mutation: Mutation
}

/** The three facts a property's ladder is read from stay separate: a proof does not hide that a test never ran. */
export type PropertyReport = {
  readonly name: string
  readonly sentence: string
  readonly status: 'stated' | 'tested' | 'proven'
  readonly tested: (PropertyResult & { readonly seed: number }) | { readonly status: 'not-run' } | { readonly status: 'stale'; readonly reason: string }
  readonly proof: { readonly status: ProofStatus; readonly reasons: readonly string[] }
  readonly approval:
    | {
        readonly status: 'approved'
        readonly signer: string
        readonly fingerprint: string
        readonly date: string
        /** The Lean version it was approved under. */
        readonly lean: string
        readonly process: Process
      }
    | { readonly status: 'awaiting'; readonly reasons: readonly string[] }
    | { readonly status: 'not-checked' }
}

export type PropertyFileReport = {
  readonly file: string
  readonly modules: readonly string[]
  readonly source: string
  readonly properties: readonly PropertyReport[]
  /** Public theorems the registry does not list, by full name. Null when nobody could look, as the file did not build. */
  readonly helpers: readonly string[] | null
  /** What is wrong with the registry itself. Any problem fails the gate. */
  readonly problems: readonly string[]
}

export type ApprovalsReport = {
  readonly base: string
  readonly commit: string
  /** Whose approver list the approvals were verified with. */
  readonly approverList: 'base' | 'working-tree' | 'none'
  readonly notes: readonly string[]
  /** What is wrong with property files the config no longer lists. Any problem fails the gate. */
  readonly problems: readonly string[]
}

/** What the property gate found out about one file, by full theorem name. */
export type JudgedFile = Pick<PropertyFileReport, 'helpers' | 'problems'> & {
  /** Why a proof is not accepted. Empty when it is. */
  readonly proofs: ReadonlyMap<string, readonly string[]>
  readonly approvals: ReadonlyMap<string, ApprovalState>
  /** Why nobody looked at the file: a module it covers does not build. */
  readonly notChecked?: string
}

export type Report = {
  readonly version: 1
  readonly lean: string
  readonly zodac: string
  readonly modules: readonly ModuleReport[]
  readonly properties: readonly PropertyFileReport[]
  /** Absent for a project that has no properties to approve. */
  readonly approvals?: ApprovalsReport
}

/** The functions that build a lifted lambda, through other lambdas too: calling them is how the lambda is compared. */
function reachedThrough(ast: AstModule, lambda: AstFunction): readonly string[] {
  const parent = ast.functions.find((f) => f.name === lambda.lifted?.parent)
  if (parent === undefined) return []
  return parent.lifted === undefined ? [parent.name] : reachedThrough(ast, parent)
}

export function nodeComparison(
  ast: AstModule,
  fn: AstFunction,
  run: { readonly result: DrtResult | undefined; readonly source: string; readonly tool: string },
): NodeComparison {
  if (fn.lifted !== undefined) return { status: 'not-compared-directly', through: reachedThrough(ast, fn) }
  const { result, source, tool } = run
  const found = result?.functions[fn.name]
  // No case ran: nothing was compared, whatever the run as a whole reported.
  if (result === undefined || found === undefined || found.cases === 0) return { status: 'not-run' }
  const compared = { cases: found.cases, seed: result.seed, nodes: result.nodes }
  if (found.source !== source) return { status: 'stale', reason: 'the function, a type or a function it calls changed after the run', ...compared }
  if (result.tool !== tool) return { status: 'stale', reason: TOOL_CHANGED, ...compared }
  return found.disagreements > 0 ? { status: 'failed', disagreements: found.disagreements, ...compared } : { status: 'passed', ...compared }
}

/** `src/total.theorem.ts:12`, which a terminal can open. */
export const placeOf = (m: ModuleReport, f: FunctionReport): string => `${m.file}:${f.line}`

export type ModuleFacts = {
  readonly entry: ConfigModule
  readonly ast: AstModule
  /** The line each function of the TypeScript is declared at: the AST holds no positions. */
  readonly lines: ReadonlyMap<string, number>
  readonly verdicts: readonly Verdict[]
  readonly hashes: ReadonlyMap<string, string>
  readonly drt: DrtResult | undefined
  readonly drtTool: string
  readonly mutation: Mutation
}

/** A module's own hash is over its functions' hashes, which already cover the types and imported functions they use. */
export function moduleSource(module: string, ast: AstModule, hashes: ReadonlyMap<string, string>): string {
  return hashOf(ast.functions.map((f) => `${f.name} ${sourceOf(hashes, module, f.name)}`).join('\n'))
}

function sourceOf(hashes: ReadonlyMap<string, string>, module: string, name: string): string {
  const hash = hashes.get(`${module}.${name}`)
  if (hash === undefined) throw new Error(`no source hash for ${module}.${name}`)
  return hash
}

export function moduleReport(facts: ModuleFacts): ModuleReport {
  const { entry, ast, verdicts, hashes, drt, drtTool } = facts
  const byName = new Map(verdicts.map((v) => [v.name, v]))
  const functions = ast.functions.map((fn): FunctionReport => {
    const [declared = fn.name] = reachedThrough(ast, fn)
    const v = byName.get(fn.name)
    const source = sourceOf(hashes, entry.module, fn.name)
    return {
      name: fn.name,
      line: facts.lines.get(declared) ?? 1,
      source,
      translation: { status: translationStatus(v), reasons: v?.reasons ?? ['check-statements gave no verdict'] },
      nodeComparison: nodeComparison(ast, fn, { result: drt, source, tool: drtTool }),
      constructs: constructs(ast, fn),
    }
  })
  const source = moduleSource(entry.module, ast, hashes)
  const proven = functions.filter((f) => f.translation.status === 'proven').length
  const counts = { mustProve: entry.mustProve, proven, total: functions.length }
  return { module: entry.module, file: ast.source, source, ...counts, functions, mutation: facts.mutation }
}

const TOOL_CHANGED = 'zodac changed after the run'

const sameNames = (a: readonly string[], b: readonly string[]): boolean => a.every((name) => b.includes(name)) && b.every((name) => a.includes(name))

/** What a saved mutation result says about `module` as it is now. `source` is the module's own hash. */
export function mutationReport(
  saved: SavedMutation | undefined,
  now: { readonly module: string; readonly source: string; readonly tool: string; readonly files: readonly PropertyFacts[] },
): Mutation {
  if (saved === undefined) return { status: 'not-run' }
  const files = covering(now.files, now.module)
  const stale = (reason: string): Mutation => ({ status: 'stale', reason })
  if (saved.source !== now.source) return stale('the module, or a function it calls, changed after the run')
  if (saved.properties !== coveringSource(now.files, now.module)) {
    return stale('a property file, its checks, its inputs, or a module it covers or imports, changed after the run')
  }
  const listed = files.flatMap((file) => file.theorems)
  if (!sameNames(Object.keys(saved.killsByProperty), listed)) return stale('the listed properties changed after the run')
  if (saved.tool !== now.tool) return stale(TOOL_CHANGED)
  const reasons = files.flatMap((file) => file.registry.acceptedSurvivors)
  const survivors = saved.survivors.map((survivor) => {
    const found = reasons.find((r) => r.module === now.module && r.function === survivor.function && r.change === survivor.change)
    return { ...survivor, accepted: found?.reason ?? null }
  })
  return { status: 'scored', scores: saved.scores, seed: saved.seed, runs: saved.runs, survivors, unjudged: saved.unjudged }
}

function proofReport(reasons: readonly string[] | undefined): PropertyReport['proof'] {
  if (reasons === undefined) return { status: 'not-checked', reasons: [] }
  return { status: reasons.length === 0 ? 'proven' : 'unproven', reasons }
}

function approvalReport(found: ApprovalState | undefined): PropertyReport['approval'] {
  if (found === undefined) return { status: 'not-checked' }
  const { state, ...rest } = found
  return { status: state, ...rest } as PropertyReport['approval']
}

/** A fact nobody established fails like one that is false. A stale or missing test does not count against a proof. */
export function propertyFails({ proof, approval, tested }: PropertyReport): boolean {
  return proof.status !== 'proven' || approval.status !== 'approved' || tested.status === 'failed'
}

/** Every listed property of one file. A theorem the saved run did not list was not run, whatever that run reported. */
export function propertyFileReport(
  facts: PropertyFacts,
  run: { readonly file: string; readonly saved: SavedTests | undefined; readonly tool: string; readonly judged?: JudgedFile | undefined },
): PropertyFileReport {
  const { saved, judged } = run
  const tested = (theorem: string): PropertyReport['tested'] => {
    // `hasOwn`, as a theorem may be called `constructor`.
    const found = saved !== undefined && Object.hasOwn(saved.properties, theorem) ? saved.properties[theorem] : undefined
    if (saved === undefined || found === undefined) return { status: 'not-run' }
    if (saved.source !== facts.source)
      return { status: 'stale', reason: 'the property file, its inputs, or a module it covers or imports, changed after the run' }
    if (saved.tool !== run.tool) return { status: 'stale', reason: TOOL_CHANGED }
    return { ...found, seed: saved.seed }
  }
  const properties = facts.registry.properties.map(({ theorem, sentence }, i): PropertyReport => {
    const name = facts.theorems[i] ?? theorem
    const result = tested(theorem)
    const proof: PropertyReport['proof'] =
      judged?.notChecked === undefined ? proofReport(judged?.proofs.get(name)) : { status: 'not-checked', reasons: [judged.notChecked] }
    return {
      name,
      sentence,
      status: proof.status === 'proven' ? 'proven' : result.status === 'passed' ? 'tested' : 'stated',
      tested: result,
      proof,
      approval: approvalReport(judged?.approvals.get(name)),
    }
  })
  const { helpers = null, problems = [] } = judged ?? {}
  return { file: run.file, modules: facts.entry.covers, source: facts.source, properties, helpers, problems }
}

function comparisonText(c: NodeComparison): string {
  if (c.status === 'not-run') return 'not run'
  if (c.status === 'not-compared-directly') return `not compared directly, only through ${c.through.join(', ')}`
  const cases = `${c.cases} cases, seed ${c.seed}, Node ${c.nodes.join(' and ')}`
  if (c.status === 'passed') return `passed (${cases})`
  if (c.status === 'failed') return `FAILED, ${c.disagreements} disagreements (${cases})`
  return `STALE: ${c.reason} (was ${cases})`
}

function scoreText(s: Score): string {
  const others = `${s.notTested} not tested, ${s.invalid} invalid, ${s.rejected} rejected`
  return `${s.killed} of ${s.killed + s.survived} killed, ${s.survived} survived, ${others}`
}

const line = (text: string) => text.replaceAll(/\s+/g, ' ')

/** One line, or for a scored module both scores, every survivor and every property that judged nothing. */
export function mutationLines(m: Mutation): readonly string[] {
  if (m.status === 'not-run') return ['  mutation               not run']
  if (m.status === 'stale') return [`  mutation               STALE: ${m.reason}`]
  return [
    `  mutation of rules      ${scoreText(m.scores.rules)} (seed ${m.seed}, ${m.runs} runs)`,
    `  mutation of checks     ${scoreText(m.scores.checks)}`,
    ...m.survivors.map((s) => `    survivor ${s.file}:${s.line}:${s.column} ${s.change}${s.accepted === null ? '' : ` (accepted: ${s.accepted})`}`),
    ...Object.entries(m.unjudged)
      .map(([name, reason]) => line(`${name} judged no change: ${reason}`))
      .map((text) => `    ${text}`),
  ]
}

/** On one line, whatever Lean's pretty printer put between the parts of a statement. */
export function testText(r: PropertyResult): string {
  const inputs = `on ${r.cases} inputs, ${r.met} met the assumptions`
  if (r.status === 'not-tested') return line(`not tested: ${r.reason}`)
  if (r.status === 'passed') return line(`passed ${inputs}${r.unreached.length === 0 ? '' : `, never reached: ${r.unreached.join('; ')}`}`)
  const { input, conjunct, sides } = r.counterexample
  return line(`FAILED ${inputs}, counterexample ${JSON.stringify(input)}: ${conjunct}: ${sides}`)
}

const TESTED = ['passed', 'failed', 'not-tested', 'stale', 'not-run'] as const

function propertyCounts({ file, modules, source, properties, helpers }: PropertyFileReport): string {
  const count = (holds: (p: PropertyReport) => boolean) => properties.filter(holds).length
  const labels = { proven: 'proven', tested: 'tested but not proven', stated: 'only stated' } as const
  const status = (['proven', 'tested', 'stated'] as const).map((s) => `${count((p) => p.status === s)} ${labels[s]}`)
  const tests = TESTED.map((s) => ({ s, n: count((p) => p.tested.status === s) })).filter(({ n }) => n > 0)
  const least = Math.min(...properties.flatMap(({ tested }) => (tested.status === 'passed' ? [tested.met] : [])))
  const passed = (s: string) => (s === 'passed' ? ` on ${least} inputs or more` : '')
  const approval = (s: PropertyReport['approval']['status']) => count((p) => p.approval.status === s)
  const notChecked = approval('not-checked')
  return [
    `${file}  (covers ${modules.join(', ')}, source ${source.slice(0, 12)}): ${properties.length} listed, ${status.join(', ')}`,
    `tests: ${tests.length === 0 ? 'none' : tests.map(({ s, n }) => `${n} ${s.replace('-', ' ')}${passed(s)}`).join(', ')}`,
    `${approval('approved')} approved, ${approval('awaiting')} awaiting${notChecked === 0 ? '' : `, ${notChecked} not checked`}`,
    `helpers not listed: ${helpers?.length ?? 'unknown'}`,
  ].join(' | ')
}

/** Why tests say nothing of the current source. One saved run is stale for one reason, so that takes one line. */
function untested({ properties }: PropertyFileReport, config: string): readonly string[] {
  const next = `Next: zodac test --config ${config}`
  const stale = properties.flatMap(({ tested }) => (tested.status === 'stale' ? [`  tests are stale: ${tested.reason}. ${next}`] : []))
  return [...new Set(stale), ...properties.flatMap(({ name, tested }) => (tested.status === 'not-tested' ? [`  ${name}: ${testText(tested)}`] : []))]
}

/** Why a property fails the gate, a line per reason, each with what to do next. */
function attention(p: PropertyReport, { config, hasList }: { readonly config: string; readonly hasList: boolean }): readonly string[] {
  const lines: string[] = []
  if (p.tested.status === 'failed') lines.push(`test ${testText(p.tested)}. Next: correct the code or the statement, then run zodac test --config ${config}`)
  if (p.proof.status !== 'proven') {
    const correct = p.proof.status === 'not-checked' ? 'what does not build' : 'the proof'
    lines.push(`${p.proof.status.replace('-', ' ')}: ${p.proof.reasons.join('; ')}. Next: correct ${correct}, then run zodac verify --config ${config}`)
  }
  if (hasList && p.approval.status === 'awaiting') {
    // Without a statement Lean accepts there is nothing to sign, and the gate repeats the proof's reasons.
    const reasons = p.approval.reasons.filter((r) => !p.proof.reasons.includes(r))
    if (reasons.length > 0) lines.push(`awaits approval: ${reasons.join('; ')}. Next: zodac property approve ${p.name} --config ${config} --key <file>`)
  }
  return lines.map((text) => `  ${p.name}: ${line(text)}`)
}

const isOutdated = ({ nodeComparison: c }: FunctionReport): boolean => c.status === 'stale' && c.reason === TOOL_CHANGED

/**
 * Per module, a line per result, with functions listed only where they differ from "proven and passed". Per property
 * file, a line of counts and the properties that fail. `config` is the path the next commands take.
 */
export function summary(report: Report, config: string): string {
  const lines: string[] = []
  for (const m of report.modules) {
    const direct = m.functions.filter((f) => f.nodeComparison.status !== 'not-compared-directly')
    const passed = direct.flatMap((f) => (f.nodeComparison.status === 'passed' ? [f.nodeComparison] : []))
    const cases = passed.reduce((sum, c) => sum + c.cases, 0)
    // One saved run holds the whole module, so the first function names the versions of all.
    const versions = passed[0] === undefined ? '' : `, Node ${passed[0].nodes.join(' and ')}`
    lines.push(`${m.module}  (${m.file}, source ${m.source.slice(0, 12)})`)
    lines.push(`  translation proven     ${m.proven}/${m.total}${m.mustProve ? ' (must prove)' : ''}`)
    // A module nothing was compared for says so once, not once per function.
    const compared = direct.some((f) => f.nodeComparison.status !== 'not-run')
    const isAllOutdated = direct.length > 0 && direct.every(isOutdated)
    const result = isAllOutdated ? 'out of date' : `passed ${passed.length}/${direct.length}, ${cases} cases${versions}`
    lines.push(`  Node comparison ${compared ? result : 'not run'}`)
    lines.push(...mutationLines(m.mutation))
    // One module fails to build for one reason, so that takes one line.
    const notChecked = m.functions.find((f) => f.translation.status === 'not-checked')
    if (notChecked !== undefined) lines.push(`    not checked: ${notChecked.translation.reasons.join('; ')}`)
    for (const f of m.functions) {
      if (f.translation.status === 'unproven') lines.push(`    ${f.name} (${placeOf(m, f)}): translation unproven: ${f.translation.reasons.join('; ')}`)
      if (compared && f.nodeComparison.status !== 'passed' && !isOutdated(f)) lines.push(`    ${f.name}: Node comparison ${comparisonText(f.nodeComparison)}`)
    }
  }
  // One run compares every module again, so a new version of Zodac is said once.
  const outdated = report.modules.filter((m) => m.functions.some(isOutdated)).map((m) => m.module)
  if (outdated.length > 0) {
    lines.push(`Node comparison is out of date for ${outdated.join(', ')}: ${TOOL_CHANGED}. Next: zodac drt --config ${config}`)
  }
  const hasList = report.approvals?.approverList !== 'none'
  for (const file of report.properties) {
    lines.push(propertyCounts(file), ...file.problems.map((p) => `  error: ${p}`), ...untested(file, config))
    lines.push(...file.properties.flatMap((p) => attention(p, { config, hasList })))
  }
  lines.push(...(report.approvals?.problems ?? []).map((p) => `error: ${p}`), ...(report.approvals?.notes ?? []).map((n) => `note: ${n}`))
  return lines.join('\n') + '\n' + constructTable(report.modules)
}

function constructTable(modules: readonly ModuleReport[]): string {
  const width = Math.max(...CONSTRUCTS.map((c) => c.length)) + 2
  // A proof nobody could look at says nothing about how well a construct is proven.
  const all = modules.flatMap((m) => m.functions).filter((f) => f.translation.status !== 'not-checked')
  const lines = ['', `${'construct'.padEnd(width)}functions  proven  share`]
  for (const c of CONSTRUCTS) {
    const using = all.filter((f) => f.constructs.includes(c))
    if (using.length === 0) continue
    const count = using.filter((f) => f.translation.status === 'proven').length
    // Rounded down and compared in integers, so a share just under 90% is never shown or treated as 90%.
    const share = Math.floor((count * 100) / using.length)
    const mark = count * 10 < using.length * 9 ? '  below 90%' : ''
    lines.push(`${c.padEnd(width)}${String(using.length).padEnd(11)}${String(count).padEnd(8)}${share}%${mark}`)
  }
  return lines.join('\n') + '\n'
}
