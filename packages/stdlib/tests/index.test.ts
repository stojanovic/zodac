import { expect, test } from 'vitest'
import { type Checked, divide, err, nonZero, ok, remainder } from '../src/index.ts'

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
