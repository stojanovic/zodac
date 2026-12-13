import { describe, test, expect } from 'vitest'
import { unwrapWrappers } from '../src/unwrap-wrappers.mjs'
import { wrappers } from '../src/wrappers.mjs'

const unwrap = (tokens) => unwrapWrappers(tokens, wrappers)

describe('unwrapWrappers', () => {
  test('leaves a plain command alone', () => {
    expect(unwrap(['npm', 'test'])).toEqual(['npm', 'test'])
  })

  test.each([[['time', 'npm', 'test']], [['nohup', 'npm', 'test']], [['xargs', 'npm', 'test']], [['env', 'npm', 'test']]])(
    '%j unwraps to the real command',
    (tokens) => {
      expect(unwrap(tokens)).toEqual(['npm', 'test'])
    },
  )

  test('strips glued wrapper flags', () => {
    expect(unwrap(['nice', '-n10', 'npm', 'test'])).toEqual(['npm', 'test'])
  })

  test('strips assignments both outside and inside a wrapper', () => {
    expect(unwrap(['FOO=1', 'env', 'BAR=2', 'npm', 'test'])).toEqual(['npm', 'test'])
  })

  test('unwraps nested wrappers', () => {
    expect(unwrap(['time', 'nohup', 'npm', 'test'])).toEqual(['npm', 'test'])
  })

  test('keeps a wrapper that has no command after it', () => {
    expect(unwrap(['env'])).toEqual(['env'])
    expect(unwrap(['env', '-0'])).toEqual(['env', '-0'])
  })

  // A chain is bounded by the command's own length, so there is no depth that outlasts the unwrapping
  // and leaves `env` for the rules to judge in place of the command it wraps.
  test.each([2, 8, 9, 40])('resolves a chain of %i wrappers to the real command', (depth) => {
    expect(unwrap([...new Array(depth).fill('env'), 'npx', 'prettier'])).toEqual(['npx', 'prettier'])
  })

  test.each([
    [['env', '-S', 'sam deploy']],
    [['env', '-Ssam deploy']],
    [['env', '--split-string=sam deploy']],
    [['env', '--split-string', 'sam deploy']],
    [['env', '-u', 'HOME', '-S', 'sam deploy']],
    // GNU env reads a cluster up to the first option that takes a value, so -S here is still -S.
    [['env', '-iSsam deploy']],
    [['env', '-0S', 'sam deploy']],
  ])('%j keeps the wrapper, because the option holds the command', (tokens) => {
    expect(unwrap(tokens)).toEqual(tokens)
  })

  // -u takes the rest of the token as its value, so there is no -S in `-uSHELL` to hide a command in.
  test.each([[['env', '-uSHELL', 'npm', 'test']], [['env', '-uS', 'npm', 'test']], [['env', '-CSomeDir', 'npm', 'test']]])(
    '%j is an option with a value, not a split-string, and still unwraps',
    (tokens) => {
      expect(unwrap(tokens)).toEqual(['npm', 'test'])
    },
  )

  test('sudo is NOT a wrapper, so `sudo x` is never re-evaluated as `x`', () => {
    expect(unwrap(['sudo', 'rm', 'x'])).toEqual(['sudo', 'rm', 'x'])
  })
})
