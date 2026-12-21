import { describe, expect, test } from 'vitest'
import { compare } from '../src/compare.ts'
import type { Call, Outcome } from '../src/protocol.ts'

const calls: readonly Call[] = [
  { function: 'f', args: [1n] },
  { function: 'g', args: [{ b: 2n, a: [3n] }] },
]

const ok = (value: string): Outcome => ({ kind: 'ok', value })
const error = (message: string): Outcome => ({ kind: 'error', message })

describe('compare', () => {
  test('finds nothing when every side gives the same ok value', () => {
    expect(compare(calls, { node: [ok('1'), ok('2')], lean: [ok('1'), ok('2')] })).toEqual([])
  })

  test('reports a call whose ok values differ, with canonical args and every side', () => {
    const sides = { node: [ok('1'), ok('2')], lean: [ok('1'), ok('3')] }
    expect(compare(calls, sides)).toEqual([
      { call: calls[1], function: 'g', args: '[{"a":[{"$bigint":"3"}],"b":{"$bigint":"2"}}]', outcomes: { node: ok('2'), lean: ok('3') } },
    ])
  })

  test('reports an error on one side', () => {
    const found = compare(calls, { node: [error('Error: x'), ok('2')], lean: [ok('1'), ok('2')] })
    expect(found.map((d) => d.function)).toEqual(['f'])
  })

  test('reports the same error on every side', () => {
    const found = compare(calls, { node: [error('Error: x'), ok('2')], lean: [error('Error: x'), ok('2')] })
    expect(found.map((d) => d.function)).toEqual(['f'])
  })

  test('compares three sides', () => {
    const found = compare(calls, { a: [ok('1'), ok('2')], b: [ok('1'), ok('2')], c: [ok('1'), ok('9')] })
    expect(found.map((d) => d.function)).toEqual(['g'])
  })

  test('compares the lists a returned function gives for its argument lists', () => {
    const applied: readonly Call[] = [{ function: 'adder', args: [1n], then: [[2n], [3n]] }]
    const list = ok('[{"$bigint":"3"},{"$bigint":"4"}]')
    expect(compare(applied, { node: [list], lean: [list] })).toEqual([])
    const other = ok('[{"$bigint":"3"},{"$bigint":"5"}]')
    expect(compare(applied, { node: [list], lean: [other] }).map((d) => d.function)).toEqual(['adder'])
  })

  test('a list of the wrong length, or no list, for a call with then is never agreement, even when every side gives it', () => {
    const applied: readonly Call[] = [{ function: 'adder', args: [1n], then: [[2n], [3n]] }]
    for (const value of ['[]', '[{"$bigint":"3"}]', '[{"$bigint":"3"},{"$bigint":"4"},{"$bigint":"5"}]', '{"$bigint":"3"}', '{"$fn":"pool__0"}', 'null']) {
      expect(compare(applied, { node: [ok(value)], lean: [ok(value)] }), value).toHaveLength(1)
    }
    const none: readonly Call[] = [{ function: 'adder', args: [1n], then: [] }]
    expect(compare(none, { node: [ok('[]')], lean: [ok('[]')] })).toEqual([])
  })

  test('finds nothing for no calls', () => {
    expect(compare([], { node: [], lean: [] })).toEqual([])
  })

  test('throws when a side has a different number of outcomes', () => {
    expect(() => compare(calls, { node: [ok('1'), ok('2')], lean: [ok('1')] })).toThrow(/lean/)
    expect(() => compare(calls, { node: [ok('1'), ok('2')], lean: [ok('1'), ok('2'), ok('3')] })).toThrow(/lean/)
  })

  test('throws for fewer than two sides, which would claim agreement without a comparison', () => {
    expect(() => compare(calls, { node: [ok('1'), ok('2')] })).toThrow()
    expect(() => compare(calls, {})).toThrow()
  })
})
