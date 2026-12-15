export const DIAGNOSTICS = {
  S100: {
    reason: 'The file must pass tsc --strict before the subset is checked.',
    rewrite: 'Fix the TypeScript error first.',
  },
  S101: {
    reason: 'Floating point is not in the subset: every quantity is a scaled whole number held as a bigint.',
    rewrite: 'Use bigint: write 15000n, and type it bigint.',
  },
  S102: { reason: 'Values never change in the subset.', rewrite: 'Use const.' },
  S103: { reason: 'Loops are not in the subset.', rewrite: 'Use xs.reduce((acc, x) => ..., init).' },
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
  S109: { reason: 'Values never change in the subset.', rewrite: 'Build a new record instead.' },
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
      'The subset has bigint and boolean values, readonly records, arrays and discriminated unions, T | null, Result, brands, const, if, ?:, switch, calls to earlier functions and reduce.',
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
    reason: 'Names become Lean identifiers.',
    rewrite: 'Rename it to letters and digits that are not a reserved word.',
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

export const RESERVED_NAMES: ReadonlySet<string> = new Set(
  (
    'abbrev at axiom by calc class def deriving do else end example export extend from fun ' +
    'have if import in inductive instance let match mk mutual namespace noncomputable open partial ' +
    'private protected section show structure syntax then theorem universe variable where with ' +
    'Type Prop Sort List Int Bool String Nat true false encode getField eval evalFields evalArgs ' +
    'lookup binop choose noCalls Encode Value Expr FunDecl Calls Result Env ' +
    // Library types TypeScript matches by structure: a user alias with one of these names would pass for the library's.
    'NonZero DivisionByZero ' +
    // Lean keywords and commands that are also valid TypeScript names: the translator never escapes a name.
    'unless local using mut macro elab exists forall sorry admit opaque attribute notation prefix infix ' +
    'infixl infixr postfix suffices nomatch include omit initialize lemma termination_by decreasing_by ' +
    // Lean keywords TypeScript accepts as a name, and its own keywords too as a field name or a tag.
    'for return rec unsafe nofun try catch finally break continue extends ' +
    // Lean declares these for every inductive, so a constructor or field of that name clashes with them.
    'casesOn recOn noConfusion ctorIdx ' +
    // The translator writes these itself for T | null and Result.
    'none some Option Except'
  ).split(' '),
)

export function formatDiagnostic(d: Diagnostic): string {
  return `${d.file}:${d.line}:${d.column} ${d.code} ${d.construct}: ${d.reason} Rewrite: ${d.rewrite}`
}
