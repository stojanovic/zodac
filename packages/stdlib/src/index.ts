// Candidate @zodacjs/stdlib: the whole package, as small as it must stay (it runs in production).
declare const brand: unique symbol

export type Brand<T, Name extends string> = T & { readonly [brand]: Name }
export type Checked<T, Name extends string> = Brand<T, Name>

export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E }

export function ok<T>(value: T): { readonly ok: true; readonly value: T } {
  return { ok: true, value }
}

export function err<E>(error: E): { readonly ok: false; readonly error: E } {
  return { ok: false, error }
}

export type NonZero = Checked<bigint, 'NonZero'>

export function nonZero(n: bigint): NonZero | null {
  return n !== 0n ? (n as NonZero) : null
}

export type DivisionByZero = { readonly kind: 'divisionByZero' }

export function divide(a: bigint, b: bigint): Result<bigint, DivisionByZero> {
  return b === 0n ? err({ kind: 'divisionByZero' }) : ok(a / b)
}

export function remainder(a: bigint, b: bigint): Result<bigint, DivisionByZero> {
  return b === 0n ? err({ kind: 'divisionByZero' }) : ok(a % b)
}

export function length<T>(xs: readonly T[]): bigint {
  return BigInt(xs.length)
}

// No negative-from-end: an index below 0 or at or past the end is null.
export function elementAt<T>(xs: readonly T[], i: bigint): T | null {
  return i < 0n || i >= BigInt(xs.length) ? null : (xs[Number(i)] as T)
}

function clamp(i: bigint, n: number): number {
  return i < 0n ? 0 : i > BigInt(n) ? n : Number(i)
}

// Both bounds are clamped to [0, length] first, so a negative bound never counts from the end.
export function slice<T>(xs: readonly T[], start: bigint, end: bigint): readonly T[] {
  return xs.slice(clamp(start, xs.length), clamp(end, xs.length))
}

export function range(start: bigint, end: bigint): readonly bigint[] {
  const out: bigint[] = []
  for (let i = start; i < end; i++) {
    out.push(i)
  }
  return out
}

// Stable: elements with equal keys keep their order, as Array.prototype.sort guarantees.
export function sortBy<T>(xs: readonly T[], key: (x: T) => bigint): readonly T[] {
  return xs
    .map((x) => ({ k: key(x), x }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
    .map((e) => e.x)
}

// Records field by field by name, arrays element by element, everything else with ===.
export function equals<T>(a: T, b: T): boolean {
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((x: unknown, i) => equals(x, b[i]))
  }
  if (typeof a === 'object' && a !== null) {
    if (typeof b !== 'object' || b === null || Array.isArray(b)) {
      return false
    }
    const ka = Object.keys(a)
    const rb = b as Record<string, unknown>
    return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(rb, k) && equals((a as Record<string, unknown>)[k], rb[k]))
  }
  return a === b
}

export type Uncons<T> = { readonly head: T; readonly tail: readonly T[] }

// The first element and the rest, or null for an empty array: recursion on `tail` is structural.
export function uncons<T>(xs: readonly T[]): Uncons<T> | null {
  return xs.length === 0 ? null : { head: xs[0] as T, tail: xs.slice(1) }
}

export function min(a: bigint, b: bigint): bigint {
  return a < b ? a : b
}

export function max(a: bigint, b: bigint): bigint {
  return a > b ? a : b
}

export type Entry<V> = { readonly key: bigint; readonly value: V }

// Sorted by key, each key once. Only the functions below build one.
export type OrderedMap<V> = readonly Entry<V>[]

export function emptyMap<V>(): OrderedMap<V> {
  return []
}

export function get<V>(m: OrderedMap<V>, key: bigint): V | null {
  const e = m.find((x) => x.key === key)
  return e === undefined ? null : e.value
}

export function set<V>(m: OrderedMap<V>, key: bigint, value: V): OrderedMap<V> {
  const i = m.findIndex((x) => key <= x.key)
  if (i === -1) {
    return [...m, { key, value }]
  }
  const rest = (m[i] as Entry<V>).key === key ? m.slice(i + 1) : m.slice(i)
  return [...m.slice(0, i), { key, value }, ...rest]
}

export function remove<V>(m: OrderedMap<V>, key: bigint): OrderedMap<V> {
  return m.filter((x) => x.key !== key)
}

export function size<V>(m: OrderedMap<V>): bigint {
  return BigInt(m.length)
}

export function entries<V>(m: OrderedMap<V>): readonly Entry<V>[] {
  return m
}

export {
  addDays,
  addMonths,
  addYears,
  type CalendarDate,
  dateOf,
  type Day,
  dayInMonth,
  dayOf,
  daysInMonth,
  endOfMonth,
  isLeapYear,
  monthsBetween,
  startOfMonth,
  weekdayOf,
} from './calendar.theorem.ts'
