import { inspect, isDeepStrictEqual } from 'node:util'
import fc from 'fast-check'

export type Comparison = {
  readonly inputs: fc.Arbitrary<unknown>
  readonly original: (input: never) => unknown
  readonly port: (input: never) => unknown
  /** Inputs that always run, before the random ones. */
  readonly cases?: readonly { readonly name: string; readonly input: unknown }[]
  /** By name, whether a difference is an expected one. A side that threw is given as its error. */
  readonly differences?: Readonly<Record<string, (original: never, port: never, input: never) => boolean>>
}

type Outcome = { readonly value: unknown } | { readonly error: unknown }

export type Example = { readonly input: unknown; readonly original: Outcome; readonly port: Outcome }

export type Found = { readonly count: number; readonly smallest: Example }

/** `equal`, `refused` when both sides threw, `unexplained`, or the name of an expected difference. */
type Verdict = { readonly kind: 'equal' | 'refused' | 'unexplained' } | { readonly kind: 'named'; readonly name: string }

export type PortReport = {
  readonly seed: number
  readonly inputs: number
  readonly equal: number
  /** Inputs both sides threw on. */
  readonly refused: Found | undefined
  readonly named: readonly (Found & { readonly name: string })[]
  readonly unexplained: Found | undefined
  readonly cases: readonly (Example & { readonly name: string; readonly verdict: string })[]
}

export type PortOptions = {
  readonly runs: number
  readonly seed: number
  /** Told the number of random inputs done, at most once per `everyMs`. */
  readonly progress?: (done: number) => void
  readonly everyMs?: number
}

const EVERY_MS = 10_000
const SHRINK_MS = 30_000
// Shrinking starts from one input and can miss a smaller one beside it, so it starts from the shortest of this many.
const WEIGHED = 1000
const KEYS = ['inputs', 'original', 'port', 'cases', 'differences']

/** What a file exports as `comparison`, checked, as a wrong one could compare nothing and seem to agree. */
export function comparisonOf(value: unknown): Comparison {
  if (typeof value !== 'object' || value === null) throw new Error("the file has to export 'comparison', an object with inputs, original and port")
  const unknown = Object.keys(value).find((key) => !KEYS.includes(key))
  if (unknown !== undefined) throw new Error(`unknown key '${unknown}' in comparison: use ${KEYS.join(', ')}`)
  const { inputs, original, port, cases = [], differences = {} } = value as Record<string, unknown>
  if (typeof (inputs as { generate?: unknown } | undefined)?.generate !== 'function') throw new Error("'inputs' has to be a fast-check arbitrary")
  for (const [name, side] of Object.entries({ original, port })) if (typeof side !== 'function') throw new Error(`'${name}' has to be a function`)
  if (!Array.isArray(cases)) throw new Error("'cases' has to be a list")
  const names = new Set<string>()
  for (const each of cases as readonly { name?: unknown; input?: unknown }[]) {
    if (typeof each?.name !== 'string' || each.name === '') throw new Error("every case needs a 'name'")
    if (!('input' in each)) throw new Error(`the case '${each.name}' has no 'input'`)
    if (names.has(each.name)) throw new Error(`two cases are called '${each.name}'`)
    names.add(each.name)
  }
  if (typeof differences !== 'object' || differences === null) throw new Error("'differences' has to be an object of functions by name")
  for (const [name, test] of Object.entries(differences)) if (typeof test !== 'function') throw new Error(`the difference '${name}' has to be a function`)
  return value as Comparison
}

/** A copy that a side may change. Only an object of a class of its own is shared, as copying it would lose its methods. */
function copyOf(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value
  if (Array.isArray(value)) return value.map(copyOf)
  if (value instanceof Date) return new Date(value)
  if (value instanceof Map) return new Map([...value].map(([key, item]) => [copyOf(key), copyOf(item)]))
  if (value instanceof Set) return new Set([...value].map(copyOf))
  const prototype: unknown = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyOf(item)]))
}

/** `Object.is` tells `0` from `-0`, and no calculation is wrong for giving the other one. */
function withoutNegativeZero(value: unknown): unknown {
  if (value === 0) return 0
  if (Array.isArray(value)) return value.map(withoutNegativeZero)
  if (typeof value !== 'object' || value === null || Object.getPrototypeOf(value) !== Object.prototype) return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutNegativeZero(item)]))
}

function outcomeOf(side: 'original' | 'port', comparison: Comparison, input: unknown): Outcome {
  let value: unknown
  try {
    value = comparison[side](copyOf(input) as never)
  } catch (error) {
    return { error }
  }
  if (typeof (value as { then?: unknown } | null | undefined)?.then === 'function') {
    throw new Error(`${side} returns a promise: compare the pure calculation inside it`)
  }
  return { value }
}

const given = (outcome: Outcome): unknown => ('error' in outcome ? outcome.error : outcome.value)

function verdictOf(comparison: Comparison, { input, original, port }: Example): Verdict {
  if ('error' in original && 'error' in port) return { kind: 'refused' }
  if ('value' in original && 'value' in port && isDeepStrictEqual(withoutNegativeZero(original.value), withoutNegativeZero(port.value))) {
    return { kind: 'equal' }
  }
  for (const [name, isExpected] of Object.entries(comparison.differences ?? {})) {
    let answer: unknown
    try {
      answer = isExpected(given(original) as never, given(port) as never, copyOf(input) as never)
    } catch (error) {
      throw new Error(`the difference '${name}' failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
    if (typeof answer !== 'boolean') throw new Error(`the difference '${name}' gives '${String(answer)}', not true or false`)
    if (answer) return { kind: 'named', name }
  }
  return { kind: 'unexplained' }
}

function judge(comparison: Comparison, input: unknown): { readonly example: Example; readonly key: string } {
  const example = { input, original: outcomeOf('original', comparison, input), port: outcomeOf('port', comparison, input) }
  const verdict = verdictOf(comparison, example)
  return { example, key: verdict.kind === 'named' ? `named ${verdict.name}` : verdict.kind }
}

/** Runs both sides on the fixed cases and on random inputs, and sorts what they give. The same seed gives the same report. */
export function comparePort(comparison: Comparison, { runs, seed, progress, everyMs = EVERY_MS }: PortOptions): PortReport {
  const cases = (comparison.cases ?? []).map(({ name, input }) => {
    const { example, key } = judge(comparison, input)
    return { name, verdict: key.replace(/^named /, ''), ...example }
  })

  const counts = new Map<string, { count: number; run: number; size: number }>()
  let [done, told] = [0, performance.now()]
  const everyInput = fc.property(comparison.inputs, (input) => {
    const { key } = judge(comparison, input)
    const found = counts.get(key) ?? { count: 0, run: done, size: Number.POSITIVE_INFINITY }
    if (key !== 'equal' && found.count < WEIGHED) {
      const size = inspect(input, { depth: null }).length
      if (size < found.size) Object.assign(found, { run: done, size })
    }
    found.count += 1
    counts.set(key, found)
    done += 1
    if (progress !== undefined && performance.now() - told >= everyMs) {
      told = performance.now()
      progress(done)
    }
  })
  const ran = fc.check(everyInput, { seed, numRuns: runs, endOnFailure: true })
  // The sides' own exceptions are results, so what ends the run is a fault in the comparison itself.
  if (ran.failed) throw ran.errorInstance ?? new Error('the inputs could not be drawn')

  /** The shortest input seen with this verdict, made as small as fast-check can while the verdict stays. */
  const smallestOf = (key: string): Found | undefined => {
    const found = counts.get(key)
    if (found === undefined) return undefined
    const isOther = fc.property(comparison.inputs, (input) => judge(comparison, input).key !== key)
    const { counterexample } = fc.check(isOther, { seed, path: `${found.run}`, numRuns: 1, interruptAfterTimeLimit: SHRINK_MS })
    if (counterexample === null) throw new Error('an input gave another result the second time: both sides have to depend on their input alone')
    return { count: found.count, smallest: judge(comparison, counterexample[0]).example }
  }
  return {
    seed,
    inputs: runs,
    equal: counts.get('equal')?.count ?? 0,
    refused: smallestOf('refused'),
    named: Object.keys(comparison.differences ?? {}).flatMap((name) => {
      const found = smallestOf(`named ${name}`)
      return found === undefined ? [] : [{ name, ...found }]
    }),
    unexplained: smallestOf('unexplained'),
    cases,
  }
}
