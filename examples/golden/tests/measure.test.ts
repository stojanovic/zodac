import { expect, test } from 'vitest'
import { countTheorems, median } from '../cost/measure.ts'

test('countTheorems counts lines that start a theorem, with or without attributes', () => {
  const text = [
    'theorem a : True := trivial',
    '@[simp] theorem b : True := trivial',
    '@[simp, grind] theorem c : True := trivial',
    '  theorem indented : True := trivial',
    'lemma d : True := trivial',
    '-- theorem in a comment',
    'private theorem e : True := trivial',
    'theorems : Nat := 0',
  ].join('\n')
  expect(countTheorems(text)).toBe(3)
})

test('countTheorems is zero on text without theorems', () => {
  expect(countTheorems('')).toBe(0)
})

test('median picks the middle of an odd count regardless of order', () => {
  expect(median([30, 10, 20])).toBe(20)
})

test('median averages the two middle values of an even count', () => {
  expect(median([4, 1, 3, 2])).toBe(2.5)
})

test('median does not reorder its input', () => {
  const values = [3, 1, 2]
  median(values)
  expect(values).toEqual([3, 1, 2])
})

test('median of no values is an error', () => {
  expect(() => median([])).toThrow()
})
