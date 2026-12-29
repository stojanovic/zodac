import { type Checked, type OrderedMap, elementAt, emptyMap, get, length, set, uncons } from '@zodacjs/stdlib'

export type Celsius = Checked<bigint, 'Celsius'>
export type Mode = { readonly kind: 'fast' } | { readonly kind: 'slow'; readonly step: bigint }
export type Reading = { readonly station: bigint; readonly value: bigint; readonly checked: boolean }

export function celsius(n: bigint): Celsius | null {
  return n >= -90n && !(n > 60n) && n !== -1n ? (n as Celsius) : null
}

export function warmer(degrees: bigint, base: Celsius): bigint {
  return base + degrees
}

export function warmerTwice(degrees: bigint, base: Celsius): bigint {
  return warmer(degrees, base) + warmer(1n, base)
}

export function sumOf<T>(items: readonly T[], amount: (item: T) => bigint): bigint {
  return items.reduce((sum, item) => sum + amount(item), 0n)
}

export function checkedSum(readings: readonly Reading[]): bigint {
  return sumOf(
    readings.filter((reading) => reading.checked && reading.value > -40n),
    (reading) => reading.value,
  )
}

export function chosenSum(readings: readonly Reading[], other: bigint): bigint {
  return sumOf(readings, (reading) => (reading.checked ? other : reading.value - reading.value))
}

export function allCheckedSomeCold(readings: readonly Reading[]): boolean {
  return readings.every((reading) => reading.checked) && readings.some((reading) => reading.value < 0n)
}

export function knownStations(readings: readonly Reading[], positions: readonly bigint[]): bigint {
  return length(
    positions.map((position) => {
      const reading = elementAt(readings, position)
      if (reading === null) return -1n
      return reading.station
    }),
  )
}

export function twoMaps(key: bigint, reading: Reading): bigint {
  const values: OrderedMap<bigint> = set(emptyMap(), key, reading.value)
  const readings: OrderedMap<Reading> = set(emptyMap(), key, reading)
  const value = get(values, key)
  const found = get(readings, key)
  if (found === null) return 0n
  return (value ?? 0n) + found.station
}

export function differs(reading: Reading, most: bigint): boolean {
  return reading.checked !== reading.value > most
}

export function agrees(reading: Reading, most: bigint): Reading {
  return { ...reading, checked: reading.checked === reading.value <= most }
}

export function keptLast(n: bigint, sum: bigint, rate: bigint): bigint {
  if (n <= 0n) return sum
  return keptLast(n - 1n, sum + (rate + rate), rate)
}

export function keptUnread(rate: bigint, n: bigint, sum: bigint): bigint {
  if (n <= 0n) return sum
  return keptUnread(rate, n - 1n, sum + n)
}

export function keptInCondition(n: bigint, sum: bigint, most: bigint): bigint {
  if (n <= 0n) return sum
  if (sum > most) return most
  return keptInCondition(n - 1n, sum + n, most)
}

export function clashing(f: (x: bigint) => bigint, fv: bigint, hf: bigint): bigint {
  return f(fv + hf)
}

export function clashingTable(t: bigint, f: (x: bigint) => bigint, ht: bigint): bigint {
  return f(t) * ht
}

export function sumWith(readings: readonly Reading[], amount: (reading: Reading) => bigint): bigint {
  const next = uncons(readings)
  if (next === null) return 0n
  return amount(next.head) + sumWith(next.tail, amount)
}

export function countWith(n: bigint, sum: bigint, step: (n: bigint) => bigint): bigint {
  if (n <= 0n) return sum
  return countWith(n - 1n, sum + step(n), step)
}

export function stationsTwice(readings: readonly Reading[], positions: readonly bigint[]): bigint {
  const found = positions.map((position) => {
    const reading = elementAt(readings, position)
    if (reading === null) return 0n
    return reading.station
  })
  const values = positions.map((position) => {
    const reading = elementAt(readings, position + 1n)
    if (reading === null) return 1n
    return reading.value
  })
  return length(found.filter((station) => station > 0n)) + length(values)
}

export function readingsOrNone(reading: Reading, other: bigint | null): readonly (bigint | null)[] {
  return [reading.value, null, other]
}

export function spreadNullable(x: bigint, ys: readonly (bigint | null)[]): readonly (bigint | null)[] {
  return [x, ...ys]
}

export function spreadBoth(x: bigint, ys: readonly (bigint | null)[]): readonly (bigint | null)[] {
  return [...ys, x, null, ...ys, 1n]
}

export function nestedEmpty(xs: readonly bigint[]): readonly (readonly bigint[] | null)[] {
  return [xs, [], [1n, 2n], null]
}

export function constRead(n: bigint, sum: bigint, rate: bigint): bigint {
  if (n <= 0n) return sum
  const next = sum + rate
  return constRead(n - 1n, next, rate)
}

export function coalesceRead(n: bigint, sum: bigint, cap: bigint | null): bigint {
  if (n <= 0n) return sum
  const most = cap ?? 100n
  return coalesceRead(n - 1n, sum + most, cap)
}

export function nullTest(n: bigint, sum: bigint, cap: bigint | null): bigint {
  if (n <= 0n) return sum
  if (cap === null) return sum
  return nullTest(n - 1n, sum + cap, cap)
}

export function nullInArgument(n: bigint, sum: bigint, cap: bigint | null): bigint {
  if (n <= 0n) return sum
  return nullInArgument(n - 1n, cap === null ? sum + 1n : sum + cap, cap)
}

export function firstNull(cap: bigint | null, n: bigint, sum: bigint): bigint {
  if (cap === null) return sum
  if (n <= 0n) return sum
  return firstNull(cap, n - 1n, sum + cap)
}

export function switchKept(n: bigint, sum: bigint, mode: Mode): bigint {
  if (n <= 0n) return sum
  switch (mode.kind) {
    case 'fast':
      return switchKept(n - 1n, sum + 10n, mode)
    case 'slow':
      return switchKept(n - 1n, sum + mode.step, mode)
  }
}

export function paramT(t: (x: bigint) => bigint): bigint {
  return t(1n)
}

export function both(h: (x: bigint) => bigint, v: (x: bigint) => bigint): bigint {
  return h(1n) + v(2n)
}

export function callsBoth(n: bigint): bigint {
  return both(
    (x) => x + n,
    (x) => x * 2n,
  )
}
