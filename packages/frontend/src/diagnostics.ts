import tokensJson from './lean-tokens.json' with { type: 'json' }
import semanticsJson from './semantics-names.json' with { type: 'json' }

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
  S109: {
    reason: 'The only assignment is to a let accumulator, inside the for...of loop that updates it.',
    rewrite: 'Assign the let only inside its loop with =, +=, -= or *=, or build a new value with const.',
  },
  S110: {
    reason: 'Division needs a divisor known not to be zero, and truncates toward zero as JavaScript does.',
    rewrite: 'Divide by a literal other than zero or by a NonZero from nonZero(n), or use divide(a, b) and remainder(a, b) from @zodacjs/stdlib.',
  },
  S111: {
    reason: 'Theorem files take only readonly data.',
    rewrite: 'Add readonly, or use readonly T[].',
  },
  S112: {
    reason:
      'The subset has bigint and boolean values, text ids and fixed text, readonly records, arrays and discriminated unions, T | null, Result, brands, OrderedMap, generics, function values, const, a record taken apart as { a, b }, if, ?:, switch, calls to earlier, imported or structurally recursive functions, reduce, map, filter, concat, every, some, includes, record and array spread, for...of loops over let accumulators, and length, elementAt, slice, range, sortBy, equals, emptyMap, get, set, remove, size, entries, uncons, min, max and the calendar from @zodacjs/stdlib.',
    rewrite: 'Rewrite it with the constructs listed in the reason.',
  },
  S113: {
    construct: 'an import other than named imports from @zodacjs/stdlib or from a relative theorem file, a default or namespace import, or a re-export',
    reason: "Theorem files import only @zodacjs/stdlib and other theorem files (.theorem.ts, .zodac.ts or .lean.ts), by name, with the file's real extension.",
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
  S116: {
    reason:
      'Names become Lean identifiers: letters and digits with single underscores between them, never a reserved word, a @zodacjs/stdlib export or a name the Lean semantics defines, imported or not. Names with __ are kept for generated code.',
    rewrite: 'Rename it to letters and digits, joined by single underscores, that are not reserved.',
  },
  S118: {
    reason: 'Types become the Lean signature.',
    rewrite: 'Annotate every parameter and the return type.',
  },
  S119: {
    reason: 'Lean declares types in order, and each needs a name.',
    rewrite: "Declare the type above its first use, as type T = { readonly ... } or type T = 'a' | 'b'.",
  },
  S120: {
    reason: 'Every path must end in exactly one return.',
    rewrite: 'End each branch with return, and put nothing after it.',
  },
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
  S127: {
    reason: "An array's length and index are number in JavaScript, and xs[i] is undefined past the end.",
    rewrite: 'Use length(xs) or elementAt(xs, i) from @zodacjs/stdlib.',
  },
  S128: {
    construct: "retired in phase 4: a loop body's ifs share the rest of the body",
    reason: 'A loop body may hold any number of if statements.',
    rewrite: 'No rewrite needed.',
  },
  S129: {
    construct: 'an import cycle between theorem files',
    reason: 'Each theorem file becomes a Lean module, and Lean modules cannot import each other in a cycle.',
    rewrite: 'Move the shared declarations into a third file that both import.',
  },
  S136: {
    construct: 'a Checked condition that computes: n % 2n === 0n, n + 1n > 5n, n > 0n && true',
    reason: "A Checked brand's condition becomes part of its Lean type, so it only compares its parameter with literals.",
    rewrite: 'Compare the parameter itself with literals, joined by &&, || and !, or check the rest in a function that returns null or a Result.',
  },
  S137: {
    construct: 'a function type without parameters: g: () => bigint',
    reason: 'Lean has no function without a parameter, only the value it would return.',
    rewrite:
      'Pass the value itself: write g: bigint, use g instead of g(), and call the function where the value is passed. A declared function without parameters, such as maxAmount(): bigint, is allowed.',
  },
  S138: {
    construct: 'null checks or tag comparisons joined by && or || that lead to the same code on more than 32 paths',
    reason: 'Each check becomes a case of its own in Lean, and the code several cases lead to is written once for each of them.',
    rewrite: 'Move the code after the checks into a function and call it, or write the checks as separate ifs that each return.',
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
} as const satisfies Record<string, { readonly construct?: string; readonly reason: string; readonly rewrite: string }>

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

/** What a report says of its place, where the code's own text would be too general. */
export type Detail = { readonly reason: string; readonly rewrite: string }

export const FUNCTION_PLACE: Detail = {
  reason: 'A function value is a parameter of a function or its result. It cannot be in a record, a list, a T | null or another function type.',
  rewrite: "Give the function a parameter of its own, or give each choice a name, as in type Rate = 'flat' | 'daily', and switch on it.",
}

type At = { readonly file: string; readonly line: number; readonly column: number; readonly detail?: Detail | undefined }

export function diagnostic(code: DiagnosticCode, at: At, construct: string): Diagnostic {
  const { reason, rewrite } = at.detail ?? DIAGNOSTICS[code]
  return { code, file: at.file, line: at.line, column: at.column, construct, reason, rewrite }
}

function namesIn(file: string, names: unknown): readonly string[] {
  if (!Array.isArray(names) || names.length === 0 || !names.every((name) => typeof name === 'string')) {
    throw new Error(`${file} must be a non-empty array of names`)
  }
  return names
}

/** The words Lean reads as keywords wherever they stand. A Lean test keeps the list equal to Lean's token table. */
export const LEAN_TOKENS: ReadonlySet<string> = new Set(namesIn('lean-tokens.json', tokensJson))

// The translator quotes a token only where it is a field's name. The other five are no tokens, but Lean or its libraries give
// them a meaning.
export const LEAN_KEYWORDS: ReadonlySet<string> = new Set([...LEAN_TOKENS, ...'admit extend lemma mk rec'.split(' ')])

// Reserved whether imported or not: library types TypeScript matches by structure, so a user alias with one of these names would pass for the library's.
export const STDLIB_NAMES: ReadonlySet<string> = new Set(
  (
    'Brand Checked Result ok err NonZero nonZero divide remainder DivisionByZero ' +
    'length elementAt slice range sortBy equals Entry OrderedMap emptyMap get set remove size entries uncons min max Uncons'
  ).split(' '),
)

export const RESERVED_NAMES: ReadonlySet<string> = new Set([
  ...LEAN_KEYWORDS,
  ...STDLIB_NAMES,
  // Every name `open Semantics` makes visible in the generated Lean, generated from the built environment.
  ...namesIn('semantics-names.json', semanticsJson),
  ...(
    'List Int Bool String Nat true false encode ' +
    // Lean declares these for every inductive, so a constructor or field of that name clashes with them.
    'casesOn recOn noConfusion noConfusionType ctorIdx ctorElim ctorElimType ofNat ' +
    // The translator writes these itself: for T | null and Result, as every fold-back lemma's proof, and as the
    // namespace each generated file opens.
    'none some Option Except rfl Semantics'
  ).split(' '),
])

// What Lean declares beside the constructors of an inductive type. A tag or a fixed value with one of these names does not build.
const GENERATED_NAMES: ReadonlySet<string> = new Set(
  'rec recOn casesOn noConfusion noConfusionType ctorIdx ctorElim ctorElimType ofNat ofNat_ctorIdx'.split(' '),
)

/** Lean declares these beside the constructors of a type that contains itself. */
export const RECURSOR_NAMES: ReadonlySet<string> = new Set(['below', 'brecOn'])

/**
 * Whether Lean can name a constructor by this exact text. It ends a quoted name at » and reads \r\n as \n, a lone surrogate is no
 * character, and `encode__…`, `text__…`, `true__` and `false__` are names the generated code gives to something else.
 */
export function isLeanValue(text: string): boolean {
  return !GENERATED_NAMES.has(text) && !/[»\r\p{Cs}]|^(?:encode|text)__|^(?:true|false)__$/u.test(text)
}

export function formatDiagnostic(d: Diagnostic): string {
  return `${d.file}:${d.line}:${d.column} ${d.code} ${d.construct}: ${d.reason} Rewrite: ${d.rewrite}`
}
