import { expect, test } from 'vitest'
import * as stdlib from '../src/index.ts'
import {
  type Checked,
  divide,
  elementAt,
  emptyMap,
  entries,
  equals,
  err,
  get,
  length,
  nonZero,
  ok,
  range,
  remainder,
  remove,
  set,
  size,
  slice,
  sortBy,
  max,
  min,
  uncons,
} from '../src/index.ts'

test('ok and err build the two Result variants', () => {
  expect(ok(1n)).toEqual({ ok: true, value: 1n })
  const e = { kind: 'anything' }
  expect(err(e)).toEqual({ ok: false, error: e })
})

test('nonZero rejects zero and keeps any other value', () => {
  expect(nonZero(0n)).toBeNull()
  expect(nonZero(-3n)).toBe(-3n)
})

test('divide and remainder truncate toward zero', () => {
  expect(divide(-7n, 2n)).toEqual({ ok: true, value: -3n })
  expect(remainder(-7n, 2n)).toEqual({ ok: true, value: -1n })
})

test('divide and remainder by zero return divisionByZero', () => {
  expect(divide(5n, 0n)).toEqual({ ok: false, error: { kind: 'divisionByZero' } })
  expect(remainder(5n, 0n)).toEqual({ ok: false, error: { kind: 'divisionByZero' } })
})

test('Checked widens to its base type but a plain value does not narrow to it', () => {
  function brandDirection(checked: Checked<bigint, 'X'>, plain: bigint): bigint {
    const widened: bigint = checked
    // @ts-expect-error a plain bigint carries no brand
    const narrowed: Checked<bigint, 'X'> = plain
    return widened + narrowed
  }
  expect(brandDirection(2n as Checked<bigint, 'X'>, 3n)).toBe(5n)
})

const xs = [10n, 20n, 30n]

test('length counts the elements as a bigint', () => {
  expect(length(xs)).toBe(3n)
})

test('elementAt returns null below 0 and at or past the end', () => {
  expect(elementAt(xs, -1n)).toBeNull()
  expect(elementAt(xs, 3n)).toBeNull()
  expect(elementAt(xs, 0n)).toBe(10n)
  expect(elementAt(xs, 2n)).toBe(30n)
})

test('slice clamps both bounds and never counts from the end', () => {
  expect(slice(xs, -5n, 2n)).toEqual([10n, 20n])
  expect(slice(xs, 1n, 99n)).toEqual([20n, 30n])
  expect(slice(xs, 2n, 1n)).toEqual([])
  expect(slice(xs, -1n, 3n)).toEqual([10n, 20n, 30n])
})

test('range is half-open and empty when start is not below end', () => {
  expect(range(3n, 3n)).toEqual([])
  expect(range(5n, 2n)).toEqual([])
  expect(range(-2n, 2n)).toEqual([-2n, -1n, 0n, 1n])
})

test('sortBy is stable', () => {
  const rs = [
    { id: 1, k: 2n },
    { id: 2, k: 1n },
    { id: 3, k: 2n },
    { id: 4, k: 1n },
  ]
  expect(sortBy(rs, (r) => r.k).map((r) => r.id)).toEqual([2, 4, 1, 3])
})

test('set keeps the keys in order', () => {
  const m = set(set(set(emptyMap<string>(), 5n, 'a'), 1n, 'b'), 3n, 'c')
  expect(m.map((e) => e.key)).toEqual([1n, 3n, 5n])
})

test('set on an existing key replaces its value', () => {
  const m = set(set(emptyMap<string>(), 1n, 'a'), 1n, 'b')
  expect(m).toEqual([{ key: 1n, value: 'b' }])
})

test('remove of a missing key leaves the map equal', () => {
  const m = set(emptyMap<string>(), 1n, 'a')
  expect(remove(m, 2n)).toEqual(m)
})

test('get returns the value of a present key and null for a missing one', () => {
  const m = set(emptyMap<string>(), 1n, 'a')
  expect(get(m, 1n)).toBe('a')
  expect(get(m, 2n)).toBeNull()
})

test('size is the entry count as a bigint', () => {
  expect(size(set(set(emptyMap<string>(), 1n, 'a'), 2n, 'b'))).toBe(2n)
})

test('entries returns the entries in key order', () => {
  const m = set(set(emptyMap<string>(), 2n, 'b'), 1n, 'a')
  expect(entries(m)).toEqual([
    { key: 1n, value: 'a' },
    { key: 2n, value: 'b' },
  ])
})

test('equals compares records by field name and arrays element by element', () => {
  expect(equals({ a: 1n, b: 2n }, { b: 2n, a: 1n })).toBe(true)
  expect(equals([1n, 2n], [1n])).toBe(false)
  expect(equals([[{ a: 1n }], [{ b: 2n }]], [[{ a: 1n }], [{ b: 2n }]])).toBe(true)
})

test('uncons is null for an empty array and splits head from tail otherwise', () => {
  expect(uncons([])).toBeNull()
  expect(uncons([1n, 2n])).toEqual({ head: 1n, tail: [2n] })
})

test('uncons returns a new tail array', () => {
  const input = [1n, 2n]
  const u = uncons(input)
  expect(u?.tail).not.toBe(input)
  expect(input).toEqual([1n, 2n])
})

test('min and max handle equal, smaller, larger and negative values', () => {
  expect(min(2n, 2n)).toBe(2n)
  expect(max(2n, 2n)).toBe(2n)
  expect(min(1n, 3n)).toBe(1n)
  expect(min(3n, 1n)).toBe(1n)
  expect(max(1n, 3n)).toBe(3n)
  expect(max(3n, 1n)).toBe(3n)
  expect(min(-5n, 2n)).toBe(-5n)
  expect(max(-5n, -2n)).toBe(-2n)
})

test('every export is a plain identifier the subset could import', () => {
  for (const name of Object.keys(stdlib)) {
    expect(name).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/)
    expect(name.endsWith('_')).toBe(false)
    expect(name.includes('__')).toBe(false)
  }
})
