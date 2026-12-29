import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { CALENDAR, CALENDAR_NAMES } from '../src/calendar.ts'
import { DIAGNOSTICS, LEAN_KEYWORDS, RESERVED_NAMES, STDLIB_NAMES, diagnostic, formatDiagnostic } from '../src/diagnostics.ts'
import semanticsNames from '../src/semantics-names.json' with { type: 'json' }

const repoRoot = path.resolve(import.meta.dirname, '../../..')

test('the table has exactly the codes S100 to S140 except the retired S117, S134 and S135, each with reason and rewrite', () => {
  const expected = Array.from({ length: 41 }, (_, i) => `S${100 + i}`).filter((code) => !['S117', 'S134', 'S135'].includes(code))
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
      reason: "A switch on a union's tag or on fixed text without a default must cover every variant or value.",
      rewrite: 'Add a case for each missing one, or a default.',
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
    S126: {
      reason: 'Each case names a different tag of the union or value of the fixed text type.',
      rewrite: "Write each value once and as its text, such as case 'open', not as a constant.",
    },
  })
})

test('the reworded codes carry their exact texts', () => {
  expect({
    S105: DIAGNOSTICS.S105,
    S107: DIAGNOSTICS.S107,
    S108: DIAGNOSTICS.S108,
    S112: DIAGNOSTICS.S112,
    S113: DIAGNOSTICS.S113,
    S114: DIAGNOSTICS.S114,
    S115: DIAGNOSTICS.S115,
  }).toStrictEqual({
    S105: {
      reason: 'Only null is an absent value, and only through === null, !== null and ??.',
      rewrite: 'Type it T | null and test it with === null, or use ??; never undefined, ?. or an optional property.',
    },
    S107: {
      reason: 'Loose equality coerces, so it can call two different values equal.',
      rewrite: 'Use === or !==, and equals from @zodacjs/stdlib for records and lists.',
    },
    S108: {
      construct:
        'a call to a function not declared above in the same file or imported, or a method call other than reduce, map, filter, concat, every, some or includes',
      reason:
        'Calls reach earlier functions of the file, functions imported from other theorem files, the function itself through structural recursion, and function values.',
      rewrite: 'Declare the function above its first use or import it, and call a function value through a parameter or const of function type.',
    },
    S112: {
      reason:
        'The subset has bigint and boolean values, text ids and fixed text, readonly records, arrays and discriminated unions, T | null, Result, brands, OrderedMap, generics, function values, const, a record taken apart as { a, b }, if, ?:, switch, calls to earlier, imported or structurally recursive functions, reduce, map, filter, concat, every, some, includes, record and array spread, for...of loops over let accumulators, and length, elementAt, slice, range, sortBy, equals, emptyMap, get, set, remove, size, entries, uncons, min, max and the calendar from @zodacjs/stdlib.',
      rewrite: 'Rewrite it with the constructs listed in the reason.',
    },
    S113: {
      construct: 'an import other than named imports from @zodacjs/stdlib or from a relative theorem file, a default or namespace import, or a re-export',
      reason:
        "Theorem files import only @zodacjs/stdlib and other theorem files (.theorem.ts, .zodac.ts or .lean.ts), by name, with the file's real extension.",
      rewrite: "Write import { name } from './other.lean.ts' or from '@zodacjs/stdlib'.",
    },
    S114: {
      construct: 'an object literal that does not list exactly the fields of a declared record type, other than one leading spread of a value of that type',
      reason: 'A record value names every field of its declared type once, or spreads one value of that type first and overrides some of its fields.',
      rewrite: 'Write every field of the declared record type, or { ...value, field: newValue } with value of the same type.',
    },
    S115: {
      construct: 'text that is measured, ordered, joined, searched or written as a template, or a string literal with no fixed text type',
      reason: 'Text is only held, passed on and compared with === and !==: JavaScript and Lean disagree on its length and order, and joined ids can collide.',
      rewrite: "Declare known values as type State = 'open' | 'closed' and annotate what holds one, and keep an id as a whole string.",
    },
  })
})

test('the codes for values Lean cannot name and for ids used as known values carry their exact texts', () => {
  const { S139, S140 } = DIAGNOSTICS
  expect({ S139, S140 }).toStrictEqual({
    S139: {
      construct: 'a tag or fixed value Lean cannot name: rec, recOn, casesOn, noConfusion, ofNat, or one that holds »',
      reason: 'Each value becomes a constructor in Lean, which gives every type a few names of its own and ends a quoted name at ».',
      rewrite: 'Use another text for this value.',
    },
    S140: {
      construct: "an id compared with a literal, id === 'system', or text of one type where another is expected",
      reason: 'An id is opaque: a theorem file never makes one up or gives one a meaning. In Lean each fixed text type is a type of its own.',
      rewrite: "Give values with a known meaning a type such as type Owner = 'system' | 'team', and use one type on both sides.",
    },
  })
})

test('failure carries its exact reason', () => {
  expect(DIAGNOSTICS.S104.reason).toBe('Failure is not in the subset.')
})

test('the codes for import cycles, suffix clashes, recursion, captured lets and bounded generics carry their exact texts', () => {
  const { S129, S130, S131, S132, S133, S136, S137, S138 } = DIAGNOSTICS
  expect({ S129, S130, S131, S132, S133, S136, S137, S138 }).toStrictEqual({
    S138: {
      construct: 'null checks or tag comparisons joined by && or || that lead to the same code on more than 32 paths',
      reason: 'Each check becomes a case of its own in Lean, and the code several cases lead to is written once for each of them.',
      rewrite: 'Move the code after the checks into a function and call it, or write the checks as separate ifs that each return.',
    },
    S137: {
      construct: 'a function type without parameters: g: () => bigint',
      reason: 'Lean has no function without a parameter, only the value it would return.',
      rewrite:
        'Pass the value itself: write g: bigint, use g instead of g(), and call the function where the value is passed. A declared function without parameters, such as maxAmount(): bigint, is allowed.',
    },
    S136: {
      construct: 'a Checked condition that computes: n % 2n === 0n, n + 1n > 5n, n > 0n && true',
      reason: "A Checked brand's condition becomes part of its Lean type, so it only compares its parameter with literals.",
      rewrite: 'Compare the parameter itself with literals, joined by &&, || and !, or check the rest in a function that returns null or a Result.',
    },
    S129: {
      construct: 'an import cycle between theorem files',
      reason: 'Each theorem file becomes a Lean module, and Lean modules cannot import each other in a cycle.',
      rewrite: 'Move the shared declarations into a third file that both import.',
    },
    S130: {
      construct: 'two theorem files with the same name apart from their suffix in one directory',
      reason: '.theorem.ts, .zodac.ts and .lean.ts mark the same kind of file, and both files would become the same Lean module.',
      rewrite: 'Rename one of the files.',
    },
    S131: {
      construct: 'recursion that is not structural, mutual recursion, or a record type that contains itself',
      reason:
        "A recursive call must pass a smaller value: a field of a variant of the parameter's recursive union, the tail from uncons(param), or param - 1n below a guard if (param <= c) with c >= 0, so Lean accepts that it ends.",
      rewrite: "Recurse on a union variant's field, on uncons(xs).tail, or on n - 1n after if (n <= 0n) return ..., or use a for...of loop or a fold.",
    },
    S132: {
      construct: 'a function value that reads a let variable',
      reason: 'JavaScript captures the variable, which later assignments change, while the Lean translation captures its value.',
      rewrite: 'Copy the variable into a const first and use the const in the function.',
    },
    S133: {
      construct: 'a type parameter with a constraint or default, or a generic function used as a value',
      reason: 'Type parameters are unbounded and become Lean type variables, and a function value has one concrete type.',
      rewrite: 'Remove the extends or default, and wrap a generic function in an arrow with concrete types before passing it.',
    },
  })
})

test('the retired S128 keeps its code, with texts saying a loop body may hold any number of ifs', () => {
  expect(DIAGNOSTICS.S128).toStrictEqual({
    construct: "retired in phase 4: a loop body's ifs share the rest of the body",
    reason: 'A loop body may hold any number of if statements.',
    rewrite: 'No rewrite needed.',
  })
})

test('the codes for loops, accumulators, names and raw array access carry their exact texts', () => {
  const { S102, S103, S109, S116, S127 } = DIAGNOSTICS
  expect({ S102, S103, S109, S116, S127 }).toStrictEqual({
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
        'Names become Lean identifiers: letters and digits with single underscores between them, never a reserved word, a @zodacjs/stdlib export or a name the Lean semantics defines, imported or not. Names with __ are kept for generated code.',
      rewrite: 'Rename it to letters and digits, joined by single underscores, that are not reserved.',
    },
    S127: {
      reason: "An array's length and index are number in JavaScript, and xs[i] is undefined past the end.",
      rewrite: 'Use length(xs) or elementAt(xs, i) from @zodacjs/stdlib.',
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
    'src/p.theorem.ts:12:9 S110 /: Division needs a divisor known not to be zero, and truncates toward zero as JavaScript does. Rewrite: Divide by a literal other than zero or by a NonZero from nonZero(n), or use divide(a, b) and remainder(a, b) from @zodacjs/stdlib.',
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
  for (const name of ['uncons', 'min', 'max', 'Uncons']) {
    expect(STDLIB_NAMES.has(name), name).toBe(true)
    expect(RESERVED_NAMES.has(name), name).toBe(true)
  }
  for (const name of ['until', 'while', 'repeat', 'steps', 'calls', 'matches', 'public']) expect(RESERVED_NAMES.has(name), name).toBe(true)
  expect(RESERVED_NAMES.has('amount')).toBe(false)
  expect(RESERVED_NAMES.has('decide')).toBe(false)
  expect(RESERVED_NAMES.has('month_totals')).toBe(false)
})

test('CALENDAR_NAMES is what @zodacjs/stdlib exports from the calendar, and its AST is the one the Lean was made from', () => {
  const source = fs.readFileSync(path.join(repoRoot, 'packages/stdlib/src/index.ts'), 'utf8')
  const [, listed = ''] = source.match(/^export \{([^}]+)\} from '\.\/calendar\.theorem\.ts'$/m) ?? []
  expect([...CALENDAR_NAMES].sort()).toStrictEqual([...listed.matchAll(/(?:type )?(\w+),/g)].map(([, name]) => name).sort())
  expect(CALENDAR.ast).toStrictEqual(JSON.parse(fs.readFileSync(path.join(repoRoot, 'lean/Zodac/Calendar.ast.json'), 'utf8')))
})

test('STDLIB_NAMES is exactly what the rest of @zodacjs/stdlib exports', () => {
  const [source = ''] = fs.readFileSync(path.join(repoRoot, 'packages/stdlib/src/index.ts'), 'utf8').split(/^export \{/m)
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

test('RESERVED_NAMES holds the names the JSON module gives, as the file on disk lists them', () => {
  const onDisk: unknown = JSON.parse(fs.readFileSync(path.join(repoRoot, 'packages/frontend/src/semantics-names.json'), 'utf8'))
  expect(semanticsNames).toStrictEqual(onDisk)
  const own = semanticsNames.filter((name) => !LEAN_KEYWORDS.has(name) && !STDLIB_NAMES.has(name))
  expect(own.length).toBeGreaterThan(0)
  for (const name of own) expect(RESERVED_NAMES.has(name), name).toBe(true)
})

test('no standard library export is a Lean keyword, and every Lean keyword is reserved', () => {
  expect([...STDLIB_NAMES].filter((name) => LEAN_KEYWORDS.has(name))).toStrictEqual([])
  for (const keyword of LEAN_KEYWORDS) expect(RESERVED_NAMES.has(keyword), keyword).toBe(true)
  expect(LEAN_KEYWORDS.has('theorem')).toBe(true)
})
