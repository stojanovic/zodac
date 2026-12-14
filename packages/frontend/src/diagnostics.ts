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
  S103: { reason: 'Loops are not in phase 1.', rewrite: 'Use xs.reduce((acc, x) => ..., init).' },
  S104: { reason: 'Failure is not in phase 1.', rewrite: 'Return a value for every input.' },
  S105: {
    reason: 'Absent and untyped values are not in the subset.',
    rewrite: 'Use bigint or a declared record type.',
  },
  S106: {
    reason: 'Truthiness differs between JavaScript and Lean.',
    rewrite: 'Compare explicitly, for example x > 0n.',
  },
  S107: {
    reason: 'Loose equality coerces, and JavaScript compares records by reference.',
    rewrite: 'Use === or !== on bigint values.',
  },
  S108: {
    reason: 'Calls reach only earlier functions in the same file; recursion and imports come in later phases.',
    rewrite: 'Declare the function above its first use, or inline it.',
  },
  S109: { reason: 'Values never change in the subset.', rewrite: 'Build a new record instead.' },
  S110: {
    reason: 'Division needs a rule for zero and for negative operands, which arrives with Result in phase 2.',
    rewrite: 'Restructure the calculation without division.',
  },
  S111: {
    reason: 'Theorem files take only readonly data.',
    rewrite: 'Add readonly, or use readonly T[].',
  },
  S112: {
    reason: 'The phase 1 subset has bigint values, readonly records and arrays, const, if, ?:, calls to earlier functions and reduce.',
    rewrite: 'Rewrite it with the constructs listed in the reason.',
  },
  S113: {
    reason: 'Theorem files import nothing in phase 1.',
    rewrite: 'Copy the needed function into this file.',
  },
  S114: {
    reason: 'A record value names every field of its declared type, once.',
    rewrite: 'Write every field of the declared record type, without spread, methods or computed keys.',
  },
  S115: { reason: 'Strings are not in phase 1.', rewrite: 'Use a bigint id.' },
  S116: {
    reason: 'Names become Lean identifiers.',
    rewrite: 'Rename it to letters and digits that are not a reserved word.',
  },
  S117: {
    reason: 'Boolean values are not in phase 1.',
    rewrite: 'Use nested if statements or ?: with a comparison as the condition.',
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
    'abbrev at axiom by calc class decide def deriving do else end example export extend from fun ' +
    'have if import in inductive instance let match mk mutual namespace noncomputable open partial ' +
    'private protected section show structure syntax then theorem universe variable where with ' +
    'Type Prop Sort List Int Bool String Nat true false encode getField eval evalFields evalArgs ' +
    'lookup binop choose noCalls Encode Value Expr FunDecl Calls Result Env ' +
    // Lean keywords and commands that are also valid TypeScript names: the translator never escapes a name.
    'unless local using mut macro elab exists forall sorry admit opaque attribute notation prefix infix ' +
    'infixl infixr postfix suffices nomatch include omit initialize lemma termination_by decreasing_by'
  ).split(' '),
)

export function formatDiagnostic(d: Diagnostic): string {
  return `${d.file}:${d.line}:${d.column} ${d.code} ${d.construct}: ${d.reason} Rewrite: ${d.rewrite}`
}
