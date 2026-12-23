import { drawRequests, type ModuleInputs, unusedInputs } from './inputs.ts'
import { loadFunctions, type SourceModule } from './project.ts'
import { type Counterexample, describe, run, type Tested } from './runner.ts'

export type PropertyResult =
  | { readonly status: 'passed'; readonly cases: number; readonly met: number; readonly unreached: readonly string[] }
  | { readonly status: 'failed'; readonly cases: number; readonly met: number; readonly counterexample: Counterexample }
  | { readonly status: 'not-tested'; readonly reason: string; readonly cases: number; readonly met: number }

export type PropertyTest = {
  /** The Lean project directory. */
  readonly lean: string
  /** The Lean module of the property file, already built. */
  readonly module: string
  /** The modules its properties are about. */
  readonly modules: readonly SourceModule[]
  /** The listed theorems, without the namespace. */
  readonly theorems: readonly string[]
  readonly runs: number
  readonly seed: number
  readonly inputs?: ModuleInputs
}

const LEAST_PERCENT_MET = 10

/** Evaluates each listed theorem in Lean on `runs` random inputs. A theorem the module does not have is an error. */
export async function testProperties(test: PropertyTest): Promise<Readonly<Record<string, PropertyResult>>> {
  const { lean, module, theorems, runs, seed, inputs = {} } = test
  const described = new Map(describe({ lean, module }).map((entry) => [entry.theorem, entry]))
  const missing = theorems.filter((theorem) => !described.has(theorem))
  if (missing.length > 0) throw new Error(`${module} has no theorem ${missing.join(', ')}`)
  const specs = new Map(
    theorems.flatMap((theorem) => {
      const spec = described.get(theorem)?.spec
      return spec === undefined ? [] : [[theorem, spec] as const]
    }),
  )
  // A statement without a spec may be the one that takes the value.
  const unused = specs.size === theorems.length ? unusedInputs(specs.values(), inputs) : []
  if (unused.length > 0) {
    throw new Error(
      `the inputs of ${module} name ${unused.join(', ')}, and no listed property takes a value or a list of it: use the full name of a record or union a property takes, as a brand or an alias has none in Lean`,
    )
  }
  const functions = await loadFunctions(test.modules)
  const { requests, undrawn } = drawRequests(specs, { functions, inputs, runs, seed })
  const tested = new Map(run({ lean, module, requests }).map((result) => [result.theorem, result]))
  return Object.fromEntries(
    theorems.map((theorem): [string, PropertyResult] => {
      const result = tested.get(theorem)
      if (result !== undefined) return [theorem, verdict(result)]
      const reason = undrawn.get(theorem) ?? described.get(theorem)?.reason ?? 'Lean cannot evaluate the statement'
      return [theorem, { status: 'not-tested', reason, cases: 0, met: 0 }]
    }),
  )
}

function verdict(result: Tested): PropertyResult {
  const { inputs: cases = 0, held = 0, failed = 0, counterexample } = result
  const met = held + failed
  if (counterexample !== undefined) return { status: 'failed', cases, met, counterexample }
  if (failed > 0) throw new Error(`Lean reports ${failed} failed inputs of ${result.theorem} without a counterexample`)
  const reason = doubt(result, { cases, met })
  if (reason !== undefined) return { status: 'not-tested', reason, cases, met }
  return { status: 'passed', cases, met, unreached: result.conjuncts.filter((conjunct) => conjunct.reached === 0).map((conjunct) => conjunct.text) }
}

/** Why a run without a counterexample is no evidence for the property, if it is none. */
function doubt(result: Tested, { cases, met }: { readonly cases: number; readonly met: number }): string | undefined {
  if (result.status === 'timeout') return `Lean passed its time limit on the input ${JSON.stringify(result.input)}`
  if (result.status === 'untestable') return result.reason ?? 'Lean cannot evaluate the statement'
  if (result.invalid > 0) return `Lean could not read ${result.invalid} of ${cases} inputs: ${result.firstInvalid ?? 'no detail given'}`
  if (met === 0 || met * 100 < cases * LEAST_PERCENT_MET) return `only ${met} of ${cases} inputs met the assumptions, fewer than ${LEAST_PERCENT_MET}%`
  if (result.status !== 'tested') return result.reason ?? `Lean reports the status ${result.status}`
  return undefined
}
