import { describe, test, expect } from 'vitest'
import { isSplitStringToken } from '../src/split-string.mjs'

describe('isSplitStringToken', () => {
  test.each(['-S', '-Snpm test', '--split-string', '--split-string=npm test', '-iS', '-iSnpm test', '-0S', '-i0Snpm test', '-vS'])(
    '"%s" carries a command',
    (token) => {
      expect(isSplitStringToken(token)).toBe(true)
    },
  )

  // The first short option that takes a value swallows the rest of the token, so any S after one of
  // them is part of that value, not an option.
  test.each(['-uSHELL', '-uS', '-CSomeDir', '-C/tmp/Stuff', '-uSomeVariable'])('"%s" is a value, not an option', (token) => {
    expect(isSplitStringToken(token)).toBe(false)
  })

  test.each(['-i', '-0', '--null', '--unset=PATH', '--chdir=/tmp', 'npm', '', '-', '--'])('"%s" is not a split-string at all', (token) => {
    expect(isSplitStringToken(token)).toBe(false)
  })
})
