import { createHash } from 'node:crypto'

/** What the real implementation did on one input, both in codec JSON. */
export type HeldCase = {
  readonly input: unknown
  readonly outcome: 'held' | 'failed' | 'no-premise' | 'invalid'
  /** The parts of the statement the input reached, in the order of the statement. */
  readonly parts?: readonly { readonly part: string; readonly sides: string }[]
}

/** The counterexample that killed a mutant, with the part of the statement that is false for it. */
export type KilledCase = { readonly input: unknown; readonly part: string; readonly sides: string }

/** `origin` is the expected answer: only `printedExamples` may be shown to the person who judges. */
export type Example = {
  readonly id: string
  readonly input: unknown
  readonly part: string
  readonly sides: string
  readonly origin: 'held' | 'killed'
}

export type Examples = { readonly cases: readonly Example[]; readonly note?: string }

export type PrintedExamples = {
  readonly theorem: string
  readonly cases: readonly Omit<Example, 'origin'>[]
  readonly note?: string
}

export type Answer = 'right' | 'wrong'

/** Without an `answer` the case was not judged; without an `expected` there is no such case. */
export type Difference = { readonly id: string; readonly expected?: Answer; readonly answer?: string }

type Request = { readonly held: readonly HeldCase[]; readonly killed: readonly KilledCase[]; readonly count: number; readonly seed: number }

type Candidate = Example & { readonly key: string; readonly rank: string }

/** `parts` are those of the real cases, in the order they first appear. */
type Turns = { readonly kills: readonly Candidate[]; readonly parts: readonly string[]; readonly slots: number }

const ID_LENGTH = 12
const SEPARATOR = ', right '

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex')

const compare = <T extends string | bigint>(a: T, b: T): number => (a < b ? -1 : a > b ? 1 : 0)

function isRecord(json: unknown): json is Record<string, unknown> {
  return typeof json === 'object' && json !== null && !Array.isArray(json)
}

function integer(json: unknown): bigint | undefined {
  if (!isRecord(json) || Object.keys(json).length !== 1 || typeof json.$bigint !== 'string') return undefined
  return BigInt(json.$bigint)
}

// The codec sorts field names and Lean may not: one order for both, or the order would tell where a case comes from.
function sorted(json: unknown): unknown {
  if (Array.isArray(json)) return json.map(sorted)
  if (!isRecord(json)) return json
  return Object.fromEntries(
    Object.keys(json)
      .toSorted()
      .map((name) => [name, sorted(json[name])]),
  )
}

// An integer that a JSON number cannot hold exactly is shown as its digits.
function readable(json: unknown): unknown {
  const value = integer(json)
  if (value !== undefined) return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString()
  if (Array.isArray(json)) return json.map(readable)
  if (!isRecord(json)) return json
  return Object.fromEntries(Object.entries(json).map(([name, field]) => [name, readable(field)]))
}

/** The sum of the integer differences, or undefined when the values differ in anything else. */
function distance(left: unknown, right: unknown): bigint | undefined {
  const a = integer(left)
  const b = integer(right)
  if (a !== undefined && b !== undefined) return a > b ? a - b : b - a
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return left === right ? 0n : undefined
  const names = Object.keys(left)
  if (Array.isArray(left) !== Array.isArray(right) || names.length !== Object.keys(right).length) return undefined
  let total = 0n
  for (const name of names) {
    if (!Object.hasOwn(right, name)) return undefined
    const part = distance((left as Record<string, unknown>)[name], (right as Record<string, unknown>)[name])
    if (part === undefined) return undefined
    total += part
  }
  return total
}

function parsed(text: string): { readonly json: unknown } | undefined {
  try {
    return { json: JSON.parse(text) as unknown }
  } catch {
    return undefined
  }
}

function gap(sides: string): bigint | undefined {
  if (!sides.startsWith('left ')) return undefined
  // A string value can contain the separator, so the right place is the one that leaves JSON on both sides.
  for (let at = sides.indexOf(SEPARATOR); at !== -1; at = sides.indexOf(SEPARATOR, at + 1)) {
    const left = parsed(sides.slice('left '.length, at))
    const right = parsed(sides.slice(at + SEPARATOR.length))
    if (left !== undefined && right !== undefined) return distance(left.json, right.json)
  }
  return undefined
}

function nearestFirst(candidates: readonly Candidate[]): Candidate[] {
  return candidates
    .map((candidate) => ({ candidate, gap: gap(candidate.sides) }))
    .toSorted((a, b) => {
      if (a.gap === undefined || b.gap === undefined) return Number(a.gap === undefined) - Number(b.gap === undefined)
      return compare(a.gap, b.gap)
    })
    .map(({ candidate }) => candidate)
}

function distinct(candidates: readonly Candidate[]): Candidate[] {
  const seen = new Set<string>()
  return candidates.filter(({ key }) => !seen.has(key) && seen.add(key))
}

/** Real cases that show the parts in turn: a part that only one kind of case shows would tell the kinds apart. */
function takeTurns(pool: readonly Candidate[], { kills, parts, slots }: Turns): Candidate[] {
  const taken = new Set(kills.map(({ key }) => key))
  const shown = [...new Set([...kills.map(({ part }) => part), ...parts])]
  const picked: Candidate[] = []
  while (picked.length < slots) {
    const part = shown[picked.length % shown.length]
    const unused = pool.filter(({ key }) => !taken.has(key))
    const next = unused.find((candidate) => candidate.part === part) ?? unused[0]
    if (next === undefined) break
    picked.push(next)
    taken.add(next.key)
  }
  return picked
}

/** Half the cases from each side, in an order fixed by the seed, and no input twice. */
export function exampleCases({ held, killed, count, seed }: Request): Examples {
  const candidate = ({ input, part, sides }: KilledCase, origin: Example['origin']): Candidate => {
    const canonical = sorted(input)
    const key = JSON.stringify(canonical)
    const id = sha256(JSON.stringify([key, part, sides])).slice(0, ID_LENGTH)
    return { id, input: readable(canonical), part, sides, origin, key, rank: sha256(`pick ${seed} ${id}`) }
  }
  const byRank = (a: Candidate, b: Candidate) => compare(a.rank, b.rank)

  const real = held.flatMap(({ input, outcome, parts = [] }) =>
    outcome === 'held' ? parts.map(({ part, sides }) => candidate({ input, part, sides }, 'held')) : [],
  )
  const heldPool = nearestFirst(real.toSorted(byRank))
  const heldKeys = new Set(heldPool.map(({ key }) => key))
  // Inputs only the kills have come first, so a scarce held input is not used up by a kill.
  const killedPool = distinct(
    killed.map((kill) => candidate(kill, 'killed')).toSorted((a, b) => Number(heldKeys.has(a.key)) - Number(heldKeys.has(b.key)) || byRank(a, b)),
  )

  const half = Math.floor(count / 2)
  const kills = killedPool.slice(0, half)
  const reals = takeTurns(heldPool, { kills, parts: real.map(({ part }) => part), slots: count - kills.length })
  const taken = new Set([...kills, ...reals].map(({ key }) => key))
  const extra = killedPool.filter(({ key }) => !taken.has(key)).slice(0, count - kills.length - reals.length)

  // A second hash: ordering by `rank` would put the kills first, since they were picked for their low ranks.
  const cases = [...kills, ...reals, ...extra]
    .map(({ id, input, part, sides, origin }) => ({ example: { id, input, part, sides, origin }, place: sha256(`order ${seed} ${id}`) }))
    .toSorted((a, b) => compare(a.place, b.place))
    .map(({ example }) => example)

  const notes = [
    ...(kills.length < half || extra.length > 0 ? ['One of the two kinds of case had too few, so the rest were filled from the other.'] : []),
    ...(cases.length < count ? [`Only ${cases.length} of ${count} cases were available.`] : []),
  ]
  return { cases, ...(notes.length > 0 ? { note: notes.join(' ') } : {}) }
}

/** What the person who judges sees: nothing in it tells the two kinds apart. */
export function printedExamples(theorem: string, { cases, note }: Examples): PrintedExamples {
  return {
    theorem,
    cases: cases.map(({ id, input, part, sides }) => ({ id, input, part, sides })),
    ...(note === undefined ? {} : { note }),
  }
}

export function judge({ cases, answers }: { readonly cases: readonly Example[]; readonly answers: Readonly<Record<string, string>> }): Difference[] {
  const ids = new Set(cases.map(({ id }) => id))
  const judged = cases.flatMap(({ id, origin }): Difference[] => {
    const expected = origin === 'held' ? 'right' : 'wrong'
    const answer = Object.hasOwn(answers, id) ? answers[id] : undefined
    if (answer === expected) return []
    return [{ id, expected, ...(answer === undefined ? {} : { answer }) }]
  })
  const unknown = Object.entries(answers).flatMap(([id, answer]) => (ids.has(id) ? [] : [{ id, answer }]))
  return [...judged, ...unknown]
}
