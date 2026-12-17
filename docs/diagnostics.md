# Subset diagnostics, phase 2

Every rejection carries a stable code, the construct found, why the subset excludes it, and the in-subset rewrite. For every code still in use, the `Reason` and `Rewrite` columns are the exact strings `DIAGNOSTICS` holds. A retired code keeps its row so older output can still be looked up; the frontend no longer reports it. The lint plugin (plan 1b) reuses these codes.

| Code | Construct | Reason | Rewrite |
| --- | --- | --- | --- |
| S100 | a TypeScript error | The file must pass tsc --strict before the subset is checked. | Fix the TypeScript error first. |
| S101 | the number type or a numeric literal | Floating point is not in the subset: every quantity is a scaled whole number held as a bigint. | Use bigint: write 15000n, and type it bigint. |
| S102 | var, or a let that no later for...of loop updates | A let is allowed only as an accumulator that a later for...of loop in the same function updates. | Use const, or update the let only inside a for...of loop that follows it. |
| S103 | a while, do, C-style for or for...in loop, a loop inside a loop, or break, continue or return inside a loop | The only loop is for...of over an array or range(start, end), whose body only updates let accumulators: no while, do, C-style for, for...in, loop inside a loop, or break, continue or return inside a loop. | Write for (const x of xs) or for (const i of range(start, end)) with let accumulators declared before it, and return after the loop. |
| S104 | throw or try | Failure is not in the subset. | Return a value for every input. |
| S105 | any, unknown, undefined, an optional property, or a union type other than T \| null | Only null is an absent value, and only through === null, !== null and ??. | Type it T \| null and test it with === null, or use ??; never undefined, ?. or an optional property. |
| S106 | a condition, or an operand of &&, \|\| or !, that is not a boolean | Truthiness differs between JavaScript and Lean. | Compare explicitly, for example x > 0n. |
| S107 | == or !=, or === and !== on records or arrays | Loose equality coerces, and JavaScript compares records by reference. | Use === or !== on bigint, boolean, tag or null values. |
| S108 | a call to a function not declared above in the same file, or a method call other than reduce | Calls reach only earlier functions in the same file, and never recursively. | Declare the function above its first use, or inline it. |
| S109 | an assignment other than to a let accumulator inside its loop, ++, -- or a property write | The only assignment is to a let accumulator, inside the for...of loop that updates it. | Assign the let only inside its loop with =, +=, -= or *=, or build a new value with const. |
| S110 | / or % with a divisor that is not a NonZero | Division needs a divisor known not to be zero, and truncates toward zero as JavaScript does. | Divide by a NonZero from nonZero(n), or use divide(a, b) and remainder(a, b) from @zodac/stdlib. |
| S111 | a property or array type without readonly | Theorem files take only readonly data. | Add readonly, or use readonly T[]. |
| S112 | a construct outside the subset | The subset has bigint and boolean values, readonly records, arrays and discriminated unions, T \| null, Result, brands, OrderedMap, const, if, ?:, switch, calls to earlier functions, reduce, map, filter, concat, for...of loops over let accumulators, and length, elementAt, slice, range, sortBy, equals, emptyMap, get, set, remove, size and entries from @zodac/stdlib. | Rewrite it with the constructs listed in the reason. |
| S113 | an import other than unrenamed named imports from @zodac/stdlib, or a re-export | Theorem files import only @zodac/stdlib. | Copy the needed function into this file, or import it from @zodac/stdlib. |
| S114 | an object literal that does not list exactly the fields of a declared record type | A record value names every field of its declared type, once. | Write every field of the declared record type, without spread, methods or computed keys. |
| S115 | a string type, or a string literal that is not a union's tag value | A string is allowed only as a union's tag value. | Use a string literal only as a tag; use a bigint id otherwise. |
| S116 | a name that is not letters and digits joined by single underscores, or is reserved | Names become Lean identifiers: letters and digits with single underscores between them, never a reserved word, a @zodac/stdlib export or a name the Lean semantics defines, imported or not. Names with __ are kept for generated code. | Rename it to letters and digits, joined by single underscores, that are not reserved. |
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
| S127 | array length or index access: xs.length, xs[i] | An array's length and index are number in JavaScript, and xs[i] is undefined past the end. | Use length(xs) or elementAt(xs, i) from @zodac/stdlib. |
| S128 | a ninth if along one path of a loop body | A loop body may pass at most 8 if statements along any path: each if copies the rest of the body into both branches. | Split the loop body: move part of it into a function and call it from the loop. |

## Reserved words (S116)

A name is rejected if it is in one of these lists, or shadows a function, a type, or a name already in scope:

- Lean keywords and names: `abbrev at axiom by calc class def deriving do else end example export extend from fun have if import in inductive instance let match mk mutual namespace noncomputable open partial private protected section show structure syntax then theorem universe variable where with Type Prop Sort unless local using mut macro elab exists forall sorry admit opaque attribute notation prefix infix infixl infixr postfix suffices nomatch include omit initialize lemma termination_by decreasing_by for return rec unsafe nofun try catch finally break continue extends List Int Bool String Nat true false encode casesOn recOn noConfusion noConfusionType ctorIdx ctorElim ctorElimType ofNat none some Option Except rfl Semantics`
- Every `@zodac/stdlib` export, whether the file imports it or not: `Brand Checked Result ok err NonZero nonZero divide remainder DivisionByZero length elementAt slice range sortBy equals Entry OrderedMap emptyMap get set remove size entries`
- Every public name `open Semantics` makes visible: the list in `packages/frontend/src/semantics-names.json`, generated from the built Lean environment.

A name declared inside a narrowed scope (a switch case, a tag test, or `if (r.ok)` and `if (!r.ok)` on a Result) is also rejected when it equals a field of the narrowed variant, the tag included, or `value` and `error` for a Result: the generated Lean binds those fields by their own names.

Added after the plan 1a review, which found Lean keywords that are valid TypeScript names (`unless`, `forall` and others) passing the frontend and breaking the generated Lean.
