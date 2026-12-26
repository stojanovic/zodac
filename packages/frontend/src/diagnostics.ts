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
    reason: 'Loose equality coerces, and JavaScript compares records by reference.',
    rewrite: 'Use === or !== on bigint, boolean, tag or null values.',
  },
  S108: {
    construct: 'a call to a function not declared above in the same file or imported, or a method call other than reduce, map, filter, concat, every or some',
    reason:
      'Calls reach earlier functions of the file, functions imported from other theorem files, the function itself through structural recursion, and function values.',
    rewrite: 'Declare the function above its first use or import it, and call a function value through a parameter, const or field of function type.',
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
      'The subset has bigint and boolean values, readonly records, arrays and discriminated unions, T | null, Result, brands, OrderedMap, generics, function values, const, if, ?:, switch, calls to earlier, imported or structurally recursive functions, reduce, map, filter, concat, every, some, record and array spread, for...of loops over let accumulators, and length, elementAt, slice, range, sortBy, equals, emptyMap, get, set, remove, size, entries, uncons, min and max from @zodac/stdlib.',
    rewrite: 'Rewrite it with the constructs listed in the reason.',
  },
  S113: {
    construct: 'an import other than named imports from @zodac/stdlib or from a relative theorem file, a default or namespace import, or a re-export',
    reason: "Theorem files import only @zodac/stdlib and other theorem files (.theorem.ts, .zodac.ts or .lean.ts), by name, with the file's real extension.",
    rewrite: "Write import { name } from './other.lean.ts' or from '@zodac/stdlib'.",
  },
  S114: {
    construct: 'an object literal that does not list exactly the fields of a declared record type, other than one leading spread of a value of that type',
    reason: 'A record value names every field of its declared type once, or spreads one value of that type first and overrides some of its fields.',
    rewrite: 'Write every field of the declared record type, or { ...value, field: newValue } with value of the same type.',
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
    construct: "retired in phase 4: a loop body's ifs share the rest of the body",
    reason: 'A loop body may hold any number of if statements.',
    rewrite: 'No rewrite needed.',
  },
  S129: {
    construct: 'an import cycle between theorem files',
    reason: 'Each theorem file becomes a Lean module, and Lean modules cannot import each other in a cycle.',
    rewrite: 'Move the shared declarations into a third file that both import.',
  },
  S134: {
    construct: 'imports of two theorem files neither of which imports the other',
    reason: "A module's Lean call table extends its last import's table, so every other imported file must be one the last import also imports.",
    rewrite: 'Import the files in a chain: make the last imported file import the others, or move what this file uses into one of them.',
  },
  S135: {
    construct: "a union's tag compared inside an expression: k.kind === 'a' && b, return k.kind === 'a', rule.scope.kind === 'a'",
    reason: "A union's tag is compared only as the whole condition of an if or a ternary, on a variable that holds the union.",
    rewrite: 'Write a function that takes the union as its parameter, switches on the tag and returns true or false, and call it here.',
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
    construct: 'null checks joined by && or || that lead to the same code on more than 32 paths',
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

export function diagnostic(code: DiagnosticCode, at: { readonly file: string; readonly line: number; readonly column: number }, construct: string): Diagnostic {
  const { reason, rewrite } = DIAGNOSTICS[code]
  return { code, file: at.file, line: at.line, column: at.column, construct, reason, rewrite }
}

function namesIn(file: string, names: unknown): readonly string[] {
  if (!Array.isArray(names) || names.length === 0 || !names.every((name) => typeof name === 'string')) {
    throw new Error(`${file} must be a non-empty array of names`)
  }
  return names
}

// Lean reads a token as a keyword wherever it stands, and the translator never escapes a name. A Lean test keeps the
// list equal to Lean's token table. The other five are no tokens, but Lean or its libraries give them a meaning.
export const LEAN_KEYWORDS: ReadonlySet<string> = new Set([...namesIn('lean-tokens.json', tokensJson), ...'admit extend lemma mk rec'.split(' ')])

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

export function formatDiagnostic(d: Diagnostic): string {
  return `${d.file}:${d.line}:${d.column} ${d.code} ${d.construct}: ${d.reason} Rewrite: ${d.rewrite}`
}
