import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { DIAGNOSTICS, LEAN_KEYWORDS, RESERVED_NAMES, STDLIB_NAMES, diagnostic, formatDiagnostic } from '../src/diagnostics.ts'

const repoRoot = path.resolve(import.meta.dirname, '../../..')

test('the table has exactly the codes S100 to S128 except the retired S117, each with reason and rewrite', () => {
  const expected = Array.from({ length: 29 }, (_, i) => `S${100 + i}`).filter((code) => code !== 'S117')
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
        'The subset has bigint and boolean values, readonly records, arrays and discriminated unions, T | null, Result, brands, OrderedMap, const, if, ?:, switch, calls to earlier functions, reduce, map, filter, concat, for...of loops over let accumulators, and length, elementAt, slice, range, sortBy, equals, emptyMap, get, set, remove, size and entries from @zodac/stdlib.',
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

test('failure and calls carry their exact reasons', () => {
  expect([DIAGNOSTICS.S104.reason, DIAGNOSTICS.S108.reason]).toStrictEqual([
    'Failure is not in the subset.',
    'Calls reach only earlier functions in the same file, and never recursively.',
  ])
})

test('the codes for loops, accumulators, names and raw array access carry their exact texts', () => {
  const { S102, S103, S109, S116, S127, S128 } = DIAGNOSTICS
  expect({ S102, S103, S109, S116, S127, S128 }).toStrictEqual({
    S102: {
      reason: 'A let is allowed only as an accumulator that a later for...of loop in the same function updates.',
      rewrite: 'Use const, or update the let only inside a for...of loop that follows it.',
    },
    S103: {
      reason:
        'The only loop is for...of over an array or range(start, end), whose body only updates let accumulators: no while, do, C-style for, for...in, loop inside a loop, or break, continue or return inside a loop.',
      rewrite: 'Write for (const x of xs) or for (const i of range(start, end)) with let accumulators declared before it, and return after the loop.',
    },
    S109: {
      reason: 'The only assignment is to a let accumulator, inside the for...of loop that updates it.',
      rewrite: 'Assign the let only inside its loop with =, +=, -= or *=, or build a new value with const.',
    },
    S116: {
      reason:
        'Names become Lean identifiers: letters and digits with single underscores between them, never a reserved word, a @zodac/stdlib export or a name the Lean semantics defines, imported or not. Names with __ are kept for generated code.',
      rewrite: 'Rename it to letters and digits, joined by single underscores, that are not reserved.',
    },
    S127: {
      reason: "An array's length and index are number in JavaScript, and xs[i] is undefined past the end.",
      rewrite: 'Use length(xs) or elementAt(xs, i) from @zodac/stdlib.',
    },
    S128: {
      reason: 'A loop body may pass at most 8 if statements along any path: each if copies the rest of the body into both branches.',
      rewrite: 'Split the loop body: move part of it into a function and call it from the loop.',
    },
  })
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
    reason: 'A let is allowed only as an accumulator that a later for...of loop in the same function updates.',
    rewrite: 'Use const, or update the let only inside a for...of loop that follows it.',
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
  const semantics = ['getField', 'eval', 'evalFields', 'evalArgs', 'lookup', 'binop', 'choose', 'noCalls', 'Encode', 'Value', 'Expr', 'FunDecl', 'Calls', 'Env']
  for (const name of ['for', 'return', 'extends', 'casesOn', 'ctorIdx', 'none', 'some', 'Option', 'Except', 'List', 'Nat', 'true', ...semantics]) {
    expect(RESERVED_NAMES.has(name)).toBe(true)
  }
  expect(RESERVED_NAMES.has('amount')).toBe(false)
  expect(RESERVED_NAMES.has('decide')).toBe(false)
  expect(RESERVED_NAMES.has('month_totals')).toBe(false)
})

test('STDLIB_NAMES is exactly what @zodac/stdlib exports', () => {
  const source = fs.readFileSync(path.join(repoRoot, 'packages/stdlib/src/index.ts'), 'utf8')
  const exported = [...source.matchAll(/^export (?:declare )?(?:type|function|const|let|class|interface) (\w+)/gm)].map((m) => m[1])
  expect(source).not.toMatch(/^export (?!(?:declare )?(?:type|function|const|let|class|interface) \w)/m)
  expect([...STDLIB_NAMES].sort()).toStrictEqual(exported.sort())
})

test('every standard library export is reserved, whether a file imports it or not', () => {
  for (const name of STDLIB_NAMES) expect(RESERVED_NAMES.has(name), name).toBe(true)
})

test('every name open Semantics makes visible is reserved', () => {
  const names: unknown = JSON.parse(fs.readFileSync(path.join(repoRoot, 'packages/frontend/src/semantics-names.json'), 'utf8'))
  expect(Array.isArray(names) && names.length > 0 && names.every((name) => typeof name === 'string')).toBe(true)
  for (const name of names as readonly string[]) expect(RESERVED_NAMES.has(name), name).toBe(true)
})

test('no standard library export is a Lean keyword, and every Lean keyword is reserved', () => {
  expect([...STDLIB_NAMES].filter((name) => LEAN_KEYWORDS.has(name))).toStrictEqual([])
  for (const keyword of LEAN_KEYWORDS) expect(RESERVED_NAMES.has(keyword), keyword).toBe(true)
  expect(LEAN_KEYWORDS.has('theorem')).toBe(true)
})
