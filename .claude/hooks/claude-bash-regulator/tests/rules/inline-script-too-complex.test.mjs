import { describe, test, expect } from 'vitest'
import { inlineBody, isTooComplex, MAX_INLINE_CHARS } from '../../src/rules/inline-script-too-complex.mjs'

describe('inlineBody', () => {
  test.each([
    [['node', '-e', 'console.log(1)'], 'console.log(1)'],
    [['python3', '-c', 'print(1)'], 'print(1)'],
    [['node', '--eval=console.log(1)'], 'console.log(1)'],
    [['node', '-econsole.log(1)'], 'console.log(1)'],
  ])('%j -> %s', (tokens, expected) => {
    expect(inlineBody(tokens)).toBe(expected)
  })

  test('a non-interpreter has no inline body', () => {
    expect(inlineBody(['cat', '-e', 'x'])).toBeNull()
  })

  test('sh -c is excluded on purpose (the parser recurses into it instead)', () => {
    expect(inlineBody(['sh', '-c', 'git fetch'])).toBeNull()
  })
})

describe('isTooComplex', () => {
  test('a short one-liner is fine', () => {
    expect(isTooComplex('print(1)')).toBe(false)
  })

  test('anything multi-line is too complex regardless of length', () => {
    expect(isTooComplex('a\nb')).toBe(true)
  })

  test(`over ${MAX_INLINE_CHARS} characters on one line is too complex`, () => {
    expect(isTooComplex('x'.repeat(MAX_INLINE_CHARS))).toBe(false)
    expect(isTooComplex('x'.repeat(MAX_INLINE_CHARS + 1))).toBe(true)
  })

  test('no inline body is not too complex', () => {
    expect(isTooComplex(null)).toBe(false)
  })
})
