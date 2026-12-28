import { inspect, isDeepStrictEqual } from 'node:util'
import fc from 'fast-check'

export type Comparison = {
  readonly inputs: fc.Arbitrary<unknown>
  readonly original: (input: never) => unknown
  readonly port: (input: never) => unknown
  /** Inputs that always run, before the random ones. */
  readonly cases?: readonly { readonly name: string; readonly input: unknown }[]
  /** By name, whether a difference is an expected one, and optionally why. A side that threw is given as its error. */
  readonly differences?: Readonly<Record<string, IsExpected | { readonly when: IsExpected; readonly because: string }>>
  /** The right result, or undefined where it is not known. It is asked on every input, also where both sides agree. */
  readonly expected?: (input: never) => unknown
}

type IsExpected = (original: never, port: never, input: never) => boolean

type Outcome = { readonly value: unknown } | { readonly error: unknown }

/** The first place where two lists or records differ, with what the port has there and what it was compared with. */
export type Place = { readonly path: string; readonly other: 'original' | 'expected'; readonly values: readonly [other: unknown, port: unknown] }

export type Example = {
  readonly input: unknown
  readonly original: Outcome
  readonly port: Outcome
  /** The right result, where `expected` knows it. */
  readonly expected?: Outcome
  readonly at?: Place
}

export type Found = { readonly count: number; readonly smallest: Example }

/** `equal`, `refused` when both sides threw, `wrong` when `expected` says so, `unexplained`, or the name of an expected difference. */
type Verdict = { readonly kind: 'equal' | 'refused' | 'wrong' | 'unexplained' } | { readonly kind: 'named'; readonly name: string }

export type Named = { readonly name: string; readonly because?: string; readonly count: number; readonly smallest?: Example }

export type PortReport = {
  readonly seed: number
  readonly inputs: number
  readonly equal: number
  /** Inputs both sides threw on. */
  readonly refused: Found | undefined
  /** Every name, also one that no random input reached. */
  readonly named: readonly Named[]
  readonly unexplained: Found | undefined
  /** The random inputs `expected` had a result for, and those on which the port gave another one. */
  readonly judged?: { readonly count: number; readonly wrong: Found | undefined }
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
const KEYS = ['inputs', 'original', 'port', 'expected', 'cases', 'differences']
const VERDICTS: ReadonlySet<string> = new Set(['equal', 'refused', 'wrong', 'unexplained'])

/** What a file exports as `comparison`, checked, as a wrong one could compare nothing and seem to agree. */
export function comparisonOf(value: unknown): Comparison {
  if (typeof value !== 'object' || value === null) throw new Error("the file has to export 'comparison', an object with inputs, original and port")
  const unknown = Object.keys(value).find((key) => !KEYS.includes(key))
  if (unknown !== undefined) throw new Error(`unknown key '${unknown}' in comparison: use ${KEYS.join(', ')}`)
  const { inputs, original, port, expected, cases = [], differences = {} } = value as Record<string, unknown>
  if (typeof (inputs as { generate?: unknown } | undefined)?.generate !== 'function') throw new Error("'inputs' has to be a fast-check arbitrary")
  for (const [name, side] of Object.entries({ original, port })) if (typeof side !== 'function') throw new Error(`'${name}' has to be a function`)
  if (expected !== undefined && typeof expected !== 'function') throw new Error("'expected' has to be a function")
  if (!Array.isArray(cases)) throw new Error("'cases' has to be a list")
  const names = new Set<string>()
  for (const each of cases as readonly { name?: unknown; input?: unknown }[]) {
    if (typeof each?.name !== 'string' || each.name === '') throw new Error("every case needs a 'name'")
    if (!('input' in each)) throw new Error(`the case '${each.name}' has no 'input'`)
    if (names.has(each.name)) throw new Error(`two cases are called '${each.name}'`)
    names.add(each.name)
  }
  if (typeof differences !== 'object' || differences === null) throw new Error("'differences' has to be an object of functions by name")
  for (const [name, each] of Object.entries(differences as Record<string, unknown>)) {
    if (VERDICTS.has(name)) throw new Error(`a difference cannot be called '${name}', as the report uses that word itself`)
    const { when, because } = (typeof each === 'object' && each !== null ? each : { when: each, because: '' }) as Record<string, unknown>
    if (typeof when !== 'function' || typeof because !== 'string') {
      throw new Error(`the difference '${name}' has to be a function, or an object with 'when', a function, and 'because', a text`)
    }
  }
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

const isSame = (a: unknown, b: unknown): boolean => isDeepStrictEqual(withoutNegativeZero(a), withoutNegativeZero(b))

const isSameOutcome = (a: Outcome, b: Outcome): boolean => 'value' in a && 'value' in b && isSame(a.value, b.value)

/** What `expected` says is right, if it knows. */
function expectedOf(comparison: Comparison, input: unknown): Outcome | undefined {
  let value: unknown
  try {
    value = comparison.expected?.(copyOf(input) as never)
  } catch (error) {
    throw new Error(`'expected' failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
  if (typeof (value as { then?: unknown } | null | undefined)?.then === 'function') throw new Error("'expected' returns a promise")
  return value === undefined ? undefined : { value }
}

const isPlain = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype

/** The path to the first place two values differ, and what they have there. The path is empty when it is the values themselves. */
function firstDifference(a: unknown, b: unknown): { readonly path: string; readonly values: readonly [unknown, unknown] } {
  const inside = (keys: readonly string[], step: (key: string) => string) => {
    const [x, y] = [a, b] as readonly Readonly<Record<string, unknown>>[]
    const key = keys.find((each) => !isSame(x?.[each], y?.[each]) || Object.hasOwn(x ?? {}, each) !== Object.hasOwn(y ?? {}, each))
    if (key === undefined) return undefined
    const { path, values } = firstDifference(x?.[key], y?.[key])
    return { path: `${step(key)}${path}`, values }
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const shared = Array.from({ length: Math.min(a.length, b.length) }, (_, i) => `${i}`)
    return inside(shared, (key) => `[${key}]`) ?? { path: '.length', values: [a.length, b.length] }
  }
  if (isPlain(a) && isPlain(b)) {
    const found = inside([...new Set([...Object.keys(a), ...Object.keys(b)])], (key) => `.${key}`)
    if (found !== undefined) return found
  }
  return { path: '', values: [a, b] }
}

function placeOf({ original, port, expected }: Example): Place | undefined {
  const [name, other] = expected !== undefined && !isSameOutcome(expected, port) ? (['expected', expected] as const) : (['original', original] as const)
  if ('error' in other || 'error' in port || isSame(other.value, port.value)) return undefined
  const { path, values } = firstDifference(other.value, port.value)
  return path === '' ? undefined : { path, other: name, values }
}

function verdictOf(comparison: Comparison, { input, original, port, expected }: Example): Verdict {
  if (expected !== undefined && !isSameOutcome(expected, port)) return { kind: 'wrong' }
  if ('error' in original && 'error' in port) return { kind: 'refused' }
  if (isSameOutcome(original, port)) return { kind: 'equal' }
  for (const [name, difference] of Object.entries(comparison.differences ?? {})) {
    const isExpected = typeof difference === 'function' ? difference : difference.when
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
  const expected = expectedOf(comparison, input)
  const sides = { input, original: outcomeOf('original', comparison, input), port: outcomeOf('port', comparison, input) }
  const example = expected === undefined ? sides : { ...sides, expected }
  const verdict = verdictOf(comparison, example)
  return { example, key: verdict.kind === 'named' ? `named ${verdict.name}` : verdict.kind }
}

function located(example: Example): Example {
  const at = placeOf(example)
  return at === undefined ? example : { ...example, at }
}

/** Runs both sides on the fixed cases and on random inputs, and sorts what they give. The same seed gives the same report. */
export function comparePort(comparison: Comparison, { runs, seed, progress, everyMs = EVERY_MS }: PortOptions): PortReport {
  const cases = (comparison.cases ?? []).map(({ name, input }) => {
    const { example, key } = judge(comparison, input)
    return { name, verdict: key.replace(/^named /, ''), ...located(example) }
  })

  const counts = new Map<string, { count: number; run: number; size: number }>()
  let [done, told, judged] = [0, performance.now(), 0]
  const everyInput = fc.property(comparison.inputs, (input) => {
    const { key, example } = judge(comparison, input)
    if (example.expected !== undefined) judged += 1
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
    return { count: found.count, smallest: located(judge(comparison, counterexample[0]).example) }
  }
  return {
    seed,
    inputs: runs,
    equal: counts.get('equal')?.count ?? 0,
    refused: smallestOf('refused'),
    named: Object.entries(comparison.differences ?? {}).map(([name, difference]) => ({
      name,
      ...(typeof difference === 'function' ? {} : { because: difference.because }),
      ...(smallestOf(`named ${name}`) ?? { count: 0 }),
    })),
    unexplained: smallestOf('unexplained'),
    ...(comparison.expected === undefined ? {} : { judged: { count: judged, wrong: smallestOf('wrong') } }),
    cases,
  }
}
