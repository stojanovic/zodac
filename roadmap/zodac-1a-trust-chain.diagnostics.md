# Subset diagnostics, phase 1

Every rejection carries a stable code, the construct found, why the subset excludes it, and the in-subset rewrite. The `Reason` and `Rewrite` columns are the exact strings `DIAGNOSTICS` holds. The lint plugin (plan 1b) reuses these codes.

| Code | Construct | Reason | Rewrite |
| --- | --- | --- | --- |
| S100 | a TypeScript error | The file must pass tsc --strict before the subset is checked. | Fix the TypeScript error first. |
| S101 | the number type or a numeric literal | Floating point is not in the subset: every quantity is a scaled whole number held as a bigint. | Use bigint: write 15000n, and type it bigint. |
| S102 | let or var | Values never change in the subset. | Use const. |
| S103 | a for, while or do loop | Loops are not in phase 1. | Use xs.reduce((acc, x) => ..., init). |
| S104 | throw or try | Failure is not in phase 1. | Return a value for every input. |
| S105 | any, unknown, null, undefined, an optional property or a union type | Absent and untyped values are not in the subset. | Use bigint or a declared record type. |
| S106 | a condition that is not a comparison of two bigint values | Truthiness differs between JavaScript and Lean. | Compare explicitly, for example x > 0n. |
| S107 | == or !=, or === and !== on values that are not bigint | Loose equality coerces, and JavaScript compares records by reference. | Use === or !== on bigint values. |
| S108 | a call to a function not declared above in the same file, or a method call other than reduce | Calls reach only earlier functions in the same file; recursion and imports come in later phases. | Declare the function above its first use, or inline it. |
| S109 | an assignment, ++, -- or a property write | Values never change in the subset. | Build a new record instead. |
| S110 | / or % | Division needs a rule for zero and for negative operands, which arrives with Result in phase 2. | Restructure the calculation without division. |
| S111 | a property or array type without readonly | Theorem files take only readonly data. | Add readonly, or use readonly T[]. |
| S112 | a construct outside the phase 1 subset | The phase 1 subset has bigint values, readonly records and arrays, const, if, ?:, calls to earlier functions and reduce. | Rewrite it with the constructs listed in the reason. |
| S113 | an import or a re-export | Theorem files import nothing in phase 1. | Copy the needed function into this file. |
| S114 | an object literal that does not list exactly the fields of a declared record type | A record value names every field of its declared type, once. | Write every field of the declared record type, without spread, methods or computed keys. |
| S115 | a string type or string literal | Strings are not in phase 1. | Use a bigint id. |
| S116 | a name that is not letters and digits, or is reserved | Names become Lean identifiers. | Rename it to letters and digits that are not a reserved word. |
| S117 | a boolean value: true, false, &&, \|\|, !, the boolean type, or a comparison outside a condition | Boolean values are not in phase 1. | Use nested if statements or ?: with a comparison as the condition. |
| S118 | a parameter or return type that is not written out | Types become the Lean signature. | Annotate every parameter and the return type. |
| S119 | a type used above its declaration, or a type that is not a declared record alias | Lean declares structures in order. | Declare the record type above its first use, as type T = { readonly ... }. |
| S120 | a missing return, or statements after a return | Every path must end in exactly one return. | End each branch with return, and put nothing after it. |

## Reserved words (S116)

A name is rejected if it is in this list, or shadows a function, a type, or a name already in scope:

`abbrev at axiom by calc class decide def deriving do else end example export extend from fun have if import in inductive instance let match mk mutual namespace noncomputable open partial private protected section show structure syntax then theorem universe variable where with Type Prop Sort List Int Bool String Nat true false encode getField eval evalFields evalArgs lookup binop choose noCalls Encode Value Expr FunDecl Calls Result Env unless local using mut macro elab exists forall sorry admit opaque attribute notation prefix infix infixl infixr postfix suffices nomatch include omit initialize lemma termination_by decreasing_by`

Added after the plan 1a review, which found Lean keywords that are valid TypeScript names (`unless`, `forall` and others) passing the frontend and breaking the generated Lean.
