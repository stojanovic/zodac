import { expect, test } from 'vitest'
import { randomFrom } from '../../src/programs/random.ts'

const numbers = (...parts: readonly (string | number)[]) => {
  const random = randomFrom(...parts)
  return Array.from({ length: 6 }, () => random.int(0, 1000))
}

test('the same parts give the same numbers on every machine', () => {
  expect(numbers(1, 'program', 0)).toEqual([732, 753, 417, 823, 354, 132])
  expect(numbers(1, 'program', 1)).toEqual([784, 238, 557, 337, 6, 500])
})

test('other parts give another sequence, also when their text joined is the same', () => {
  const sequences = [numbers('ab', 'c'), numbers('a', 'bc'), numbers('abc'), numbers(1), numbers('1'), numbers()]
  expect(new Set(sequences.map(String)).size).toBe(sequences.length)
})

test('int reaches both ends and nothing outside them', () => {
  const random = randomFrom('int')
  const seen = new Set(Array.from({ length: 500 }, () => random.int(-2, 2)))
  expect([...seen].toSorted((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2])
  expect(random.int(7, 7)).toBe(7)
  expect(() => random.int(1, 0)).toThrow(RangeError)
})

test('pick reaches every item and refuses an empty list', () => {
  const random = randomFrom('pick')
  expect(new Set(Array.from({ length: 200 }, () => random.pick(['a', 'b', 'c']))).size).toBe(3)
  expect(() => random.pick([])).toThrow(RangeError)
})

test('chance is never at 0, always at 100 and about half at 50', () => {
  const random = randomFrom('chance')
  const hits = (percent: number) => Array.from({ length: 1000 }, () => random.chance(percent)).filter(Boolean).length
  expect(hits(0)).toBe(0)
  expect(hits(100)).toBe(1000)
  expect(Math.abs(hits(50) - 500)).toBeLessThan(80)
})

test('shuffled keeps every item, changes the order and leaves its argument alone', () => {
  const items = Object.freeze([1, 2, 3, 4, 5, 6, 7, 7])
  const random = randomFrom('shuffled')
  const orders = Array.from({ length: 20 }, () => random.shuffled(items))
  for (const order of orders) expect(order.toSorted((a, b) => a - b)).toEqual(items)
  expect(new Set(orders.map(String)).size).toBeGreaterThan(15)
  expect(random.shuffled([])).toEqual([])
})
