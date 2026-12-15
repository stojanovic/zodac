# Subset diagnostics, phase 2

Every rejection carries a stable code, the construct found, why the subset excludes it, and the in-subset rewrite. For every code still in use, the `Reason` and `Rewrite` columns are the exact strings `DIAGNOSTICS` holds. A retired code keeps its row so older output can still be looked up; the frontend no longer reports it. The lint plugin (plan 1b) reuses these codes.

| Code | Construct | Reason | Rewrite |
| --- | --- | --- | --- |
| S100 | a TypeScript error | The file must pass tsc --strict before the subset is checked. | Fix the TypeScript error first. |
| S101 | the number type or a numeric literal | Floating point is not in the subset: every quantity is a scaled whole number held as a bigint. | Use bigint: write 15000n, and type it bigint. |
| S102 | let or var | Values never change in the subset. | Use const. |
| S103 | a for, while or do loop | Loops are not in the subset. | Use xs.reduce((acc, x) => ..., init). |
| S104 | throw or try | Failure is not in the subset. | Return a value for every input. |
| S105 | any, unknown, undefined, an optional property, or a union type other than T \| null | Only null is an absent value, and only through === null, !== null and ??. | Type it T \| null and test it with === null, or use ??; never undefined, ?. or an optional property. |
| S106 | a condition, or an operand of &&, \|\| or !, that is not a boolean | Truthiness differs between JavaScript and Lean. | Compare explicitly, for example x > 0n. |
| S107 | == or !=, or === and !== on records or arrays | Loose equality coerces, and JavaScript compares records by reference. | Use === or !== on bigint, boolean, tag or null values. |
| S108 | a call to a function not declared above in the same file, or a method call other than reduce | Calls reach only earlier functions in the same file, and never recursively. | Declare the function above its first use, or inline it. |
| S109 | an assignment, ++, -- or a property write | Values never change in the subset. | Build a new record instead. |
| S110 | / or % with a divisor that is not a NonZero | Division needs a divisor known not to be zero, and truncates toward zero as JavaScript does. | Divide by a NonZero from nonZero(n), or use divide(a, b) and remainder(a, b) from @zodac/stdlib. |
| S111 | a property or array type without readonly | Theorem files take only readonly data. | Add readonly, or use readonly T[]. |
| S112 | a construct outside the subset | The subset has bigint and boolean values, readonly records, arrays and discriminated unions, T \| null, Result, brands, const, if, ?:, switch, calls to earlier functions and reduce. | Rewrite it with the constructs listed in the reason. |
| S113 | an import other than unrenamed named imports from @zodac/stdlib, or a re-export | Theorem files import only @zodac/stdlib. | Copy the needed function into this file, or import it from @zodac/stdlib. |
| S114 | an object literal that does not list exactly the fields of a declared record type | A record value names every field of its declared type, once. | Write every field of the declared record type, without spread, methods or computed keys. |
| S115 | a string type, or a string literal that is not a union's tag value | A string is allowed only as a union's tag value. | Use a string literal only as a tag; use a bigint id otherwise. |
| S116 | a name that is not letters and digits, or is reserved | Names become Lean identifiers. | Rename it to letters and digits that are not a reserved word. |
| S117 | retired in phase 2: booleans are values | Boolean values are not in phase 1. | Use nested if statements or ?: with a comparison as the condition. |
| S118 | a parameter or return type that is not written out | Types become the Lean signature. | Annotate every parameter and the return type. |
| S119 | a type used above its declaration, or a type that is not a declared record alias | Lean declares structures in order. | Declare the record type above its first use, as type T = { readonly ... }. |
| S120 | a missing return, or statements after a return | Every path must end in exactly one return. | End each branch with return, and put nothing after it. |
| S121 | a switch on a union's tag, without a default, that misses a variant | A switch on a union's tag without a default must cover every variant. | Add a case for each missing variant, or a default. |
| S122 | a cast to a checked brand outside its constructor | A cast to a checked brand is allowed only inside its one constructor. | Build the value with the brand's constructor function. |
| S123 | a Checked brand without exactly one constructor of the required form | A Checked brand needs exactly one constructor of the form return predicate ? (n as Brand) : null. | Write function brand(n: bigint): Brand \| null { return predicate ? (n as Brand) : null }. |
| S124 | a union type alias that is not a union of object types tagged by a common literal field | A union's tag is a field every variant has, typed with a distinct literal. | Give every variant a kind field with its own string literal type. |
| S125 | a switch case that does not end in return, or a statement after a switch | Every case of a switch ends in return. | End each case with return, and put nothing after the switch. |
| S126 | two cases naming the same tag | Each case names a different tag of the union. | Remove the duplicate case or fix its tag. |

## Reserved words (S116)

A name is rejected if it is in this list, or shadows a function, a type, or a name already in scope:

`abbrev at axiom by calc class def deriving do else end example export extend from fun have if import in inductive instance let match mk mutual namespace noncomputable open partial private protected section show structure syntax then theorem universe variable where with Type Prop Sort List Int Bool String Nat true false encode getField eval evalFields evalArgs lookup binop choose noCalls Encode Value Expr FunDecl Calls Result Env NonZero DivisionByZero unless local using mut macro elab exists forall sorry admit opaque attribute notation prefix infix infixl infixr postfix suffices nomatch include omit initialize lemma termination_by decreasing_by for return rec unsafe nofun try catch finally break continue extends casesOn recOn noConfusion ctorIdx none some Option Except`

A name declared inside a narrowed scope (a switch case, a tag test, or `if (r.ok)` and `if (!r.ok)` on a Result) is also rejected when it equals a field of the narrowed variant, the tag included, or `value` and `error` for a Result: the generated Lean binds those fields by their own names.

Added after the plan 1a review, which found Lean keywords that are valid TypeScript names (`unless`, `forall` and others) passing the frontend and breaking the generated Lean.
