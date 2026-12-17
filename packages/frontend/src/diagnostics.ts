import { readFileSync } from 'node:fs'

export const DIAGNOSTICS = {
  S100: {
    reason: 'The file must pass tsc --strict before the subset is checked.',
    rewrite: 'Fix the TypeScript error first.',
  },
  S101: {
    reason: 'Floating point is not in the subset: every quantity is a scaled whole number held as a bigint.',
    rewrite: 'Use bigint: write 15000n, and type it bigint.',
  },
  S102: {
    reason: 'A let is allowed only as an accumulator that a later for...of loop in the same function updates.',
    rewrite: 'Use const, or update the let only inside a for...of loop that follows it.',
  },
  S103: {
    reason:
      'The only loop is for...of over an array or range(start, end), whose body only updates let accumulators: no while, do, C-style for, for...in, loop inside a loop, or break, continue or return inside a loop.',
    rewrite: 'Write for (const x of xs) or for (const i of range(start, end)) with let accumulators declared before it, and return after the loop.',
  },
  S104: { reason: 'Failure is not in the subset.', rewrite: 'Return a value for every input.' },
  S105: {
    reason: 'Only null is an absent value, and only through === null, !== null and ??.',
    rewrite: 'Type it T | null and test it with === null, or use ??; never undefined, ?. or an optional property.',
  },
  S106: {
    reason: 'Truthiness differs between JavaScript and Lean.',
    rewrite: 'Compare explicitly, for example x > 0n.',
  },
  S107: {
    reason: 'Loose equality coerces, and JavaScript compares records by reference.',
    rewrite: 'Use === or !== on bigint, boolean, tag or null values.',
  },
  S108: {
    reason: 'Calls reach only earlier functions in the same file, and never recursively.',
    rewrite: 'Declare the function above its first use, or inline it.',
  },
  S109: {
    reason: 'The only assignment is to a let accumulator, inside the for...of loop that updates it.',
    rewrite: 'Assign the let only inside its loop with =, +=, -= or *=, or build a new value with const.',
  },
  S110: {
    reason: 'Division needs a divisor known not to be zero, and truncates toward zero as JavaScript does.',
    rewrite: 'Divide by a NonZero from nonZero(n), or use divide(a, b) and remainder(a, b) from @zodac/stdlib.',
  },
  S111: {
    reason: 'Theorem files take only readonly data.',
    rewrite: 'Add readonly, or use readonly T[].',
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
  S114: {
    reason: 'A record value names every field of its declared type, once.',
    rewrite: 'Write every field of the declared record type, without spread, methods or computed keys.',
  },
  S115: {
    reason: "A string is allowed only as a union's tag value.",
    rewrite: 'Use a string literal only as a tag; use a bigint id otherwise.',
  },
  S116: {
    reason:
      'Names become Lean identifiers: letters and digits with single underscores between them, never a reserved word, a @zodac/stdlib export or a name the Lean semantics defines, imported or not. Names with __ are kept for generated code.',
    rewrite: 'Rename it to letters and digits, joined by single underscores, that are not reserved.',
  },
  S118: {
    reason: 'Types become the Lean signature.',
    rewrite: 'Annotate every parameter and the return type.',
  },
  S119: {
    reason: 'Lean declares structures in order.',
    rewrite: 'Declare the record type above its first use, as type T = { readonly ... }.',
  },
  S120: {
    reason: 'Every path must end in exactly one return.',
    rewrite: 'End each branch with return, and put nothing after it.',
  },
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
  S127: {
    reason: "An array's length and index are number in JavaScript, and xs[i] is undefined past the end.",
    rewrite: 'Use length(xs) or elementAt(xs, i) from @zodac/stdlib.',
  },
  S128: {
    reason: 'A loop body may pass at most 8 if statements along any path: each if copies the rest of the body into both branches.',
    rewrite: 'Split the loop body: move part of it into a function and call it from the loop.',
  },
} as const satisfies Record<string, { readonly reason: string; readonly rewrite: string }>

export type DiagnosticCode = keyof typeof DIAGNOSTICS

export type Diagnostic = {
  readonly code: DiagnosticCode
  readonly file: string
  readonly line: number
  readonly column: number
  readonly construct: string
  readonly reason: string
  readonly rewrite: string
}

export function diagnostic(code: DiagnosticCode, at: { readonly file: string; readonly line: number; readonly column: number }, construct: string): Diagnostic {
  const { reason, rewrite } = DIAGNOSTICS[code]
  return { code, file: at.file, line: at.line, column: at.column, construct, reason, rewrite }
}

// Lean keywords and commands that are also valid TypeScript names: the translator never escapes a name.
export const LEAN_KEYWORDS: ReadonlySet<string> = new Set(
  (
    'abbrev at axiom by calc class def deriving do else end example export extend from fun ' +
    'have if import in inductive instance let match mk mutual namespace noncomputable open partial ' +
    'private protected section show structure syntax then theorem universe variable where with Type Prop Sort ' +
    'unless local using mut macro elab exists forall sorry admit opaque attribute notation prefix infix ' +
    'infixl infixr postfix suffices nomatch include omit initialize lemma termination_by decreasing_by ' +
    // Lean keywords TypeScript accepts as a name, and its own keywords too as a field name or a tag.
    'for return rec unsafe nofun try catch finally break continue extends'
  ).split(' '),
)

// Reserved whether imported or not: library types TypeScript matches by structure, so a user alias with one of these names would pass for the library's.
export const STDLIB_NAMES: ReadonlySet<string> = new Set(
  (
    'Brand Checked Result ok err NonZero nonZero divide remainder DivisionByZero ' +
    'length elementAt slice range sortBy equals Entry OrderedMap emptyMap get set remove size entries'
  ).split(' '),
)

// Every name `open Semantics` makes visible in the generated Lean, generated from the built environment.
function semanticsNames(): readonly string[] {
  const names: unknown = JSON.parse(readFileSync(new URL('./semantics-names.json', import.meta.url), 'utf8'))
  if (!Array.isArray(names) || names.length === 0 || !names.every((name) => typeof name === 'string')) {
    throw new Error('semantics-names.json must be a non-empty array of names')
  }
  return names
}

export const RESERVED_NAMES: ReadonlySet<string> = new Set([
  ...LEAN_KEYWORDS,
  ...STDLIB_NAMES,
  ...semanticsNames(),
  ...(
    'List Int Bool String Nat true false encode ' +
    // Lean declares these for every inductive, so a constructor or field of that name clashes with them.
    'casesOn recOn noConfusion noConfusionType ctorIdx ctorElim ctorElimType ofNat ' +
    // The translator writes these itself: for T | null and Result, as every fold-back lemma's proof, and as the
    // namespace each generated file opens.
    'none some Option Except rfl Semantics'
  ).split(' '),
])

export function formatDiagnostic(d: Diagnostic): string {
  return `${d.file}:${d.line}:${d.column} ${d.code} ${d.construct}: ${d.reason} Rewrite: ${d.rewrite}`
}
