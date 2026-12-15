import { expect, test } from 'vitest'
import { DIAGNOSTICS, RESERVED_NAMES, diagnostic, formatDiagnostic } from '../src/diagnostics.ts'

test('the table has exactly the codes S100 to S126 except the retired S117, each with reason and rewrite', () => {
  const expected = Array.from({ length: 27 }, (_, i) => `S${100 + i}`).filter((code) => code !== 'S117')
  expect(Object.keys(DIAGNOSTICS).sort()).toEqual(expected)
  for (const entry of Object.values(DIAGNOSTICS)) {
    expect(entry.reason.length).toBeGreaterThan(0)
    expect(entry.rewrite.length).toBeGreaterThan(0)
  }
})

test('the codes for unions, brands and switch carry their exact texts', () => {
  expect({
    S121: DIAGNOSTICS.S121,
    S122: DIAGNOSTICS.S122,
    S123: DIAGNOSTICS.S123,
    S124: DIAGNOSTICS.S124,
    S125: DIAGNOSTICS.S125,
    S126: DIAGNOSTICS.S126,
  }).toStrictEqual({
    S121: {
      reason: "A switch on a union's tag without a default must cover every variant.",
      rewrite: 'Add a case for each missing variant, or a default.',
    },
    S122: {
      reason: 'A cast to a checked brand is allowed only inside its one constructor.',
      rewrite: "Build the value with the brand's constructor function.",
    },
    S123: {
      reason: 'A Checked brand needs exactly one constructor of the form return predicate ? (n as Brand) : null.',
      rewrite: 'Write function brand(n: bigint): Brand | null { return predicate ? (n as Brand) : null }.',
    },
    S124: {
      reason: "A union's tag is a field every variant has, typed with a distinct literal.",
      rewrite: 'Give every variant a kind field with its own string literal type.',
    },
    S125: { reason: 'Every case of a switch ends in return.', rewrite: 'End each case with return, and put nothing after the switch.' },
    S126: { reason: 'Each case names a different tag of the union.', rewrite: 'Remove the duplicate case or fix its tag.' },
  })
})

test('the reworded codes carry their exact texts', () => {
  expect({ S105: DIAGNOSTICS.S105, S107: DIAGNOSTICS.S107, S112: DIAGNOSTICS.S112, S113: DIAGNOSTICS.S113, S115: DIAGNOSTICS.S115 }).toStrictEqual({
    S105: {
      reason: 'Only null is an absent value, and only through === null, !== null and ??.',
      rewrite: 'Type it T | null and test it with === null, or use ??; never undefined, ?. or an optional property.',
    },
    S107: {
      reason: 'Loose equality coerces, and JavaScript compares records by reference.',
      rewrite: 'Use === or !== on bigint, boolean, tag or null values.',
    },
    S112: {
      reason:
        'The subset has bigint and boolean values, readonly records, arrays and discriminated unions, T | null, Result, brands, const, if, ?:, switch, calls to earlier functions and reduce.',
      rewrite: 'Rewrite it with the constructs listed in the reason.',
    },
    S113: {
      reason: 'Theorem files import only @zodac/stdlib.',
      rewrite: 'Copy the needed function into this file, or import it from @zodac/stdlib.',
    },
    S115: {
      reason: "A string is allowed only as a union's tag value.",
      rewrite: 'Use a string literal only as a tag; use a bigint id otherwise.',
    },
  })
})

test('loops, failure and calls carry their exact reasons', () => {
  expect([DIAGNOSTICS.S103.reason, DIAGNOSTICS.S104.reason, DIAGNOSTICS.S108.reason]).toStrictEqual([
    'Loops are not in the subset.',
    'Failure is not in the subset.',
    'Calls reach only earlier functions in the same file, and never recursively.',
  ])
})

test('no reason or rewrite names a phase', () => {
  for (const entry of Object.values(DIAGNOSTICS)) {
    expect(`${entry.reason} ${entry.rewrite}`).not.toMatch(/phase/i)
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
    'src/p.theorem.ts:12:9 S110 /: Division needs a divisor known not to be zero, and truncates toward zero as JavaScript does. Rewrite: Divide by a NonZero from nonZero(n), or use divide(a, b) and remainder(a, b) from @zodac/stdlib.',
  )
})

test('RESERVED_NAMES holds the Lean and semantics names, not ordinary ones', () => {
  expect(RESERVED_NAMES.has('theorem')).toBe(true)
  expect(RESERVED_NAMES.has('encode')).toBe(true)
  expect(RESERVED_NAMES.has('mk')).toBe(true)
  for (const name of ['for', 'return', 'extends', 'casesOn', 'ctorIdx', 'none', 'some', 'Option', 'Except']) {
    expect(RESERVED_NAMES.has(name)).toBe(true)
  }
  expect(RESERVED_NAMES.has('amount')).toBe(false)
  expect(RESERVED_NAMES.has('decide')).toBe(false)
})
