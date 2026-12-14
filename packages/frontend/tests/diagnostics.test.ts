import { expect, test } from 'vitest'
import { DIAGNOSTICS, RESERVED_NAMES, diagnostic, formatDiagnostic } from '../src/diagnostics.ts'

test('the table has exactly the codes S100 to S120, each with reason and rewrite', () => {
  const expected = Array.from({ length: 21 }, (_, i) => `S${100 + i}`)
  expect(Object.keys(DIAGNOSTICS).sort()).toEqual(expected)
  for (const entry of Object.values(DIAGNOSTICS)) {
    expect(entry.reason.length).toBeGreaterThan(0)
    expect(entry.rewrite.length).toBeGreaterThan(0)
  }
})

test('diagnostic copies the reason and rewrite from the table', () => {
  const d = diagnostic('S102', { file: 'a.theorem.ts', line: 3, column: 5 }, 'let')
  expect(d).toEqual({
    code: 'S102',
    file: 'a.theorem.ts',
    line: 3,
    column: 5,
    construct: 'let',
    reason: 'Values never change in the subset.',
    rewrite: 'Use const.',
  })
})

test('formatDiagnostic gives one line with location, code, construct, reason and rewrite', () => {
  const d = diagnostic('S110', { file: 'src/p.theorem.ts', line: 12, column: 9 }, '/')
  expect(formatDiagnostic(d)).toBe(
    'src/p.theorem.ts:12:9 S110 /: Division needs a rule for zero and for negative operands, which arrives with Result in phase 2. Rewrite: Restructure the calculation without division.',
  )
})

test('RESERVED_NAMES holds the Lean and semantics names, not ordinary ones', () => {
  expect(RESERVED_NAMES.has('decide')).toBe(true)
  expect(RESERVED_NAMES.has('encode')).toBe(true)
  expect(RESERVED_NAMES.has('mk')).toBe(true)
  expect(RESERVED_NAMES.has('amount')).toBe(false)
})
