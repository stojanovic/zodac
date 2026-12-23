import { type AstExpr, type AstModule, exprChildren } from '@zodac/frontend'
import { drawRequests, type ModuleInputs } from './inputs.ts'
import { type CompiledMutant, compileMutants, type SourceMutant } from './mutants.ts'
import { loadFunctions, sourceModule, type SourceModule, withImports } from './project.ts'
import { describe, mutate, type Mutant, type MutantResult, type Spec } from './runner.ts'

export type Score = {
  readonly killed: number
  readonly survived: number
  readonly notTested: number
  readonly invalid: number
  readonly rejected: number
}

export type Survivor = {
  readonly file: string
  readonly line: number
  readonly column: number
  /** Without its module. */
  readonly function: string
  readonly change: string
  readonly score: 'rules' | 'checks'
}

/** One per theorem that refutes the mutant, by the theorem's full name. */
export type Kill = Survivor & { readonly theorem: string; readonly input: unknown; readonly sides: string }

export type MutationResult = {
  readonly scores: { readonly rules: Score; readonly checks: Score }
  readonly survivors: readonly Survivor[]
  readonly kills: readonly Kill[]
  /** By full name, as two property files can use one short name. A listed theorem that kills nothing has 0. */
  readonly killsByProperty: Readonly<Record<string, number>>
  /** Why a listed theorem judged no mutant, by its full name. */
  readonly unjudged: Readonly<Record<string, string>>
}

export type PropertyFile = {
  /** The Lean module of the property file, already built. */
  readonly module: string
  readonly covers: readonly string[]
  /** The listed theorems, without the namespace. */
  readonly theorems: readonly string[]
}

export type MutationRun = {
  /** The Lean project directory. */
  readonly lean: string
  /** The module to change. */
  readonly module: string
  /** Every configured module, in dependency order. */
  readonly modules: readonly SourceModule[]
  readonly properties: readonly PropertyFile[]
  readonly runs: number
  readonly seed: number
  readonly inputs?: ModuleInputs
  /** Full names of the functions that only check inputs. */
  readonly checks: readonly string[]
  /** Instead of every mutant of the module's source. */
  readonly mutants?: readonly SourceMutant[]
}

/** A listed property has a counterexample on the unchanged module, so no kill would mean anything. */
export class BaselineError extends Error {}

const NEAR_MISS = 0.2
const LEAST_JUDGED = 30
const UNCHANGED = 'unchanged'

type Outcome = 'killed' | 'survived' | 'notTested' | 'invalid' | 'rejected'

/** What the theorems of one property file say of each mutant that compiled, by the mutant's id. */
type Answers = {
  readonly namespace: string
  readonly statements: readonly string[]
  readonly results: ReadonlyMap<string, MutantResult>
  readonly unjudged: ReadonlyMap<string, string>
}

export async function mutateModule(run: MutationRun): Promise<MutationResult> {
  const { module, modules, properties, checks } = run
  const compiled = compileMutants(modules, module, run.mutants)
  const covering = properties.filter((file) => file.covers.includes(module))
  const answers: Answers[] = []
  for (const file of covering) answers.push(await answersOf(run, file, compiled))
  const checkOnly = checkFunctions({ modules, checks, statements: answers.flatMap((each) => each.statements) })

  const scores = { rules: emptyScore(), checks: emptyScore() }
  const survivors: Survivor[] = []
  const kills: Kill[] = []
  const killsByProperty: Record<string, number> = Object.fromEntries(
    covering.flatMap((file) => file.theorems.map((theorem) => [namespaceOf(file.module) + theorem, 0])),
  )
  const source = sourceModule(modules, module).ast.source
  compiled.forEach(({ mutant, ...rest }, k) => {
    const score = checkOnly.has(`${module}.${mutant.fn}`) ? 'checks' : 'rules'
    const place: Survivor = { file: source, line: mutant.line, column: mutant.column, function: mutant.fn, change: mutant.label, score }
    const results = answers.flatMap(({ namespace, results: byId, unjudged }) => {
      const result = byId.get(idOf(k, mutant))
      if (result === undefined) return []
      const lost = (result.skipped ?? []).some(({ theorem }) => !unjudged.has(theorem))
      return [{ result, lost, kills: confirmed(result).map((kill) => ({ ...kill, theorem: namespace + kill.theorem })) }]
    })
    const refuted = results.flatMap((each) => each.kills)
    for (const { theorem, input, sides } of refuted) {
      kills.push({ ...place, theorem, input, sides })
      killsByProperty[theorem] = (killsByProperty[theorem] ?? 0) + 1
    }
    const judged = results.map((each) => each.result)
    // A theorem that judges the unchanged module but not this mutant might have refuted it.
    const unkilled = results.some((each) => each.lost) ? 'invalid' : unrefuted(judged)
    const outcome = 'rejected' in rest ? 'rejected' : refuted.length > 0 ? 'killed' : unkilled
    scores[score][outcome] += 1
    if (outcome === 'survived') survivors.push(place)
  })
  const unjudged = Object.fromEntries(answers.flatMap((each) => [...each.unjudged].map(([theorem, reason]) => [each.namespace + theorem, reason])))
  return { scores, survivors, kills, killsByProperty, unjudged }
}

const emptyScore = (): Record<Outcome, number> => ({ killed: 0, survived: 0, notTested: 0, invalid: 0, rejected: 0 })

const idOf = (k: number, { line, column, label }: SourceMutant): string => `${k} ${line}:${column} ${label}`

const namespaceOf = (module: string): string => module.slice(0, module.lastIndexOf('.') + 1)

const confirmed = ({ kills = [] }: MutantResult) => kills.filter((kill) => kill.kernel === false)

/**
 * Of a mutant without a confirmed kill. One property file that could not judge it leaves open whether it survives, and
 * so does a counterexample the kernel could not decide.
 */
function unrefuted(results: readonly MutantResult[]): Outcome {
  if (results.some(({ status, kills = [] }) => status === 'invalid' || status === 'timeout' || kills.some((kill) => kill.kernel === null))) return 'invalid'
  const judged = results.reduce((total, { status, tested = 0 }) => total + (status === 'untested' ? 0 : tested), 0)
  return judged < LEAST_JUDGED ? 'notTested' : 'survived'
}

async function answersOf(run: MutationRun, file: PropertyFile, compiled: readonly CompiledMutant[]): Promise<Answers> {
  const { lean, module, modules, runs, seed, inputs = {} } = run
  const described = new Map(describe({ lean, module: file.module }).map((entry) => [entry.theorem, entry]))
  const missing = file.theorems.filter((theorem) => !described.has(theorem))
  if (missing.length > 0) throw new Error(`${file.module} has no theorem ${missing.join(', ')}`)
  const listed = file.theorems.flatMap((theorem) => described.get(theorem) ?? [])
  const specs = new Map(listed.flatMap(({ theorem, spec }): [string, Spec][] => (spec === undefined ? [] : [[theorem, spec]])))
  const covered = withImports(modules, file.covers)
  const { requests, undrawn } = drawRequests(specs, { functions: await loadFunctions(covered), inputs, nearMiss: NEAR_MISS, runs, seed })

  const { ast: unchanged } = sourceModule(modules, module)
  const mutants = compiled.flatMap((each, k): Mutant[] => {
    if (!('ast' in each)) return []
    const { ast, mutant } = each
    return [{ id: idOf(k, mutant), module, ast, ...(changesTypes(ast, unchanged) ? {} : { fn: mutant.fn }) }]
  })
  const [baseline, ...results] = await mutate({
    lean,
    modules: covered.map((each) => ({ module: each.module, file: leanFile(each.module) })),
    properties: { module: file.module, file: leanFile(file.module) },
    requests,
    all: true,
    mutants: [{ id: UNCHANGED, module, ast: unchanged }, ...mutants],
  })
  assertHolds(baseline, { module, properties: file.module })
  return {
    namespace: namespaceOf(file.module),
    statements: listed.flatMap(({ statement }) => statement ?? []),
    results: new Map(results.map((result) => [result.mutant, result])),
    unjudged: new Map([
      ...listed.flatMap(({ theorem, spec, reason }): [string, string][] => (spec === undefined ? [[theorem, reason ?? 'its inputs cannot be drawn']] : [])),
      ...undrawn,
      ...(baseline?.skipped ?? []).map(({ theorem, reason }): [string, string] => [theorem, reason]),
    ]),
  }
}

/**
 * Whether a mutant must be run against every theorem, not only those that reach its function: a brand's check is part
 * of its type, which a theorem can use without the function the check was written in.
 */
export const changesTypes = (mutant: AstModule, unchanged: AstModule): boolean => JSON.stringify(mutant.types) !== JSON.stringify(unchanged.types)

const leanFile = (module: string): string => `${module.replaceAll('.', '/')}.lean`

function assertHolds(baseline: MutantResult | undefined, names: { readonly module: string; readonly properties: string }): void {
  const where = `${names.properties} on the unchanged ${names.module}`
  const [failed] = baseline?.kills ?? []
  if (failed !== undefined) {
    throw new BaselineError(`${failed.theorem} of ${where} is false for the input ${JSON.stringify(failed.input)}: ${failed.conjunct}: ${failed.sides}`)
  }
  if (baseline?.status !== 'survived' && baseline?.status !== 'untested') {
    throw new Error(`cannot run ${where}: ${baseline?.status ?? 'no answer'}: ${baseline?.reason ?? 'no reason given'}`)
  }
}

/**
 * The full names of the functions scored as checks: the listed ones, and those only they reach. A path from a
 * statement that goes through a check does not count as another way to reach a function.
 */
export function checkFunctions(from: {
  readonly modules: readonly SourceModule[]
  readonly checks: readonly string[]
  readonly statements: readonly string[]
}): ReadonlySet<string> {
  const { modules, statements } = from
  const callees = new Map<string, readonly string[]>()
  for (const each of modules) for (const fn of each.ast.functions) callees.set(`${each.module}.${fn.name}`, calleesOf(each, fn.body))
  const checks = new Set(from.checks)
  for (const name of checks) if (!callees.has(name)) throw new Error(`no configured module has the check function ${name}`)
  const direct = [...callees.keys()].filter((name) => statements.some((statement) => mentionsName(statement, name)))
  const otherwise = reachable(direct, callees, checks)
  return new Set([...reachable([...checks], callees)].filter((name) => checks.has(name) || !otherwise.has(name)))
}

function reachable(roots: readonly string[], callees: ReadonlyMap<string, readonly string[]>, stops: ReadonlySet<string> = new Set()): ReadonlySet<string> {
  const found = new Set<string>()
  const queue = [...roots]
  for (const name of queue) {
    if (found.has(name) || stops.has(name)) continue
    const next = callees.get(name)
    if (next === undefined) throw new Error(`${name} is called, but its module is not configured`)
    found.add(name)
    queue.push(...next)
  }
  return found
}

function calleesOf({ module, ast }: SourceModule, body: AstExpr): readonly string[] {
  const own = new Set(ast.functions.map((fn) => fn.name))
  return calledIn(body).map((name) => {
    if (own.has(name)) return `${module}.${name}`
    const from = ast.imports?.find((each) => each.functions.some((fn) => fn.name === name))
    if (from === undefined) throw new Error(`${module} calls ${name}, which it neither declares nor imports`)
    return `${from.module}.${name}`
  })
}

function calledIn(e: AstExpr): readonly string[] {
  return [...(e.kind === 'call' || e.kind === 'closure' ? [e.fn] : []), ...exprChildren(e).flatMap(calledIn)]
}

const LEAN_NAME = /[\p{L}_][\p{L}\p{N}_.'!?]*/gu

// Lean leaves out the part of a name an open namespace gives. A variable that shares a function's name counts as the
// function, which can only move a mutant into the rules score.
function mentionsName(statement: string, name: string): boolean {
  return (statement.replaceAll(/[«»]/g, '').match(LEAN_NAME) ?? []).some((token) => token === name || name.endsWith(`.${token}`))
}
