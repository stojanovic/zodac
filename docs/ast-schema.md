# AST JSON, version 4

Version 4 adds collections: `map`, `filter` and `concat` methods; the standard library's `length`, `elementAt`, `slice`, `range`, `sortBy` and `equals`; the ordered map `OrderedMap<V>` and its functions; and `for…of` loops, which the frontend writes as folds. Readers accept only version 4.

The contract between the frontend (TypeScript, writes it) and the Lean side (`Ast.Json` reads it; `translate` and `check-statements` consume it). `lean/Golden/Purchase.ast.json`, `lean/Golden/Decision.ast.json` and `lean/Golden/Ledger.ast.json` are complete examples and test references.

The file is `JSON.stringify(module, null, 2)` plus a trailing newline. Key order inside every object is the order listed here. Readers must not depend on it; writers must produce it.

## Module

```json
{ "version": 4, "source": "examples/golden/src/purchase.theorem.ts", "types": [TypeDecl], "functions": [FunctionDecl] }
```

- `source`: the theorem file's path relative to the source root the frontend was given, with `/` separators.
- `types`: the file's type aliases, in source order, then one generated record per loop that updates two or more accumulators (see Loops), in the order of their functions and, within a function, of their loops. A type is declared before any type or function that uses it.
- `functions`: function declarations in source order. A function calls only functions listed before it.

## Type declarations

```json
TypeDecl = { "kind": "record", "name": string, "fields": [Field] }
         | { "kind": "union", "name": string, "tag": string, "variants": [{ "fields": [Field] }] }
         | { "kind": "brand", "name": string, "base": Type, "check": null | { "param": string, "predicate": Expr } }
Field    = { "name": string, "type": Type }
```

- **`record`:** a type alias of an object type, as in version 2.
- **`union`:** a discriminated union.
  - `tag` is the name of the field every variant uses as its discriminant.
  - Each variant lists all of its fields in declared order, the tag field included. The tag field's type is a `literal`.
  - Tag values are names: string literals that match the name rule below, or the booleans `true` and `false`.
  - Two variants never share a tag value.
- **`brand`:**
  - `Brand<Base, 'Name'>` has `"check": null`.
  - `Checked<Base, 'Name'>` has `check`. `param` and `predicate` are the parameter and condition of the brand's one constructor, which has the shape `function c(param: Base): Name | null { return predicate ? (param as Name) : null }`. That constructor is also listed under `functions`.
  - `base` is `int` in phase 2.

## Types

```json
Type = { "kind": "int" }
     | { "kind": "bool" }
     | { "kind": "record", "name": string }
     | { "kind": "union", "name": string }
     | { "kind": "brand", "name": string }
     | { "kind": "array", "element": Type }
     | { "kind": "nullable", "inner": Type }
     | { "kind": "result", "value": Type, "error": Type }
     | { "kind": "library", "name": "NonZero" | "DivisionByZero" }
     | { "kind": "literal", "value": string | boolean }
     | { "kind": "orderedMap", "value": Type }
     | { "kind": "entry", "value": Type }
FunctionDecl = { "name": string, "params": [{ "name": string, "type": Type }], "result": Type, "body": Expr }
```

| Type | TypeScript | Lean |
| --- | --- | --- |
| `int` | `bigint` | `Int` |
| `bool` | `boolean` | `Bool` |
| `record` | a `record` declaration | its structure |
| `union` | a `union` declaration | its inductive |
| `brand` | a `brand` declaration | checked: `abbrev Name := { param : Int // predicate }`; unchecked: `abbrev Name := Int` |
| `array` | `readonly T[]` | `List T` |
| `nullable` | `T \| null`, where `inner` is never `nullable` | `Option T` |
| `result` | the standard library's `Result<T, E>` | `Except E T` |
| `library` | the standard library's `NonZero` or `DivisionByZero` | `Semantics.NonZero` (`{ n : Int // n ≠ 0 }`) or `Semantics.DivisionByZero` |
| `literal` | a tag field's literal type; only inside a union variant's fields | none: it becomes the constructor |
| `orderedMap` | the standard library's `OrderedMap<V>`: a readonly array of `{ key, value }` sorted by `key`, each key once | `Semantics.IntMap V` (`List (Int × V)`) |
| `entry` | the standard library's `Entry<V>`, `{ readonly key: bigint; readonly value: V }`; only as the element type of `entries(m)` | `Int × V` |

- An `entry` has two fields, `key` (an `int`) and `value`; a `field` read of either is a plain `field` node.
- `value` of an `orderedMap` or `entry` is never `nullable`: `get` returns `T | null`, and a nullable value would make a missing key and a stored `null` the same.
- `elementAt` on an array whose element type is `nullable` is rejected for the same reason (S112).

## Expressions

The version 2 kinds keep their keys. In the table, **E** is the expression the Lean reader produces with `Expr.erase`; that is the `Semantics.Expr` that `eval` runs and the equivalence theorem's AST constant holds.

| `kind` | Other keys, in order | Meaning | E |
| --- | --- | --- | --- |
| `int` | `value` | bigint literal | `.int n` |
| `bool` | `value`: `true` or `false` | boolean literal | `.bool b` |
| `str` | `value` | a tag value; appears only as a union record's tag field value or in a `match` arm | `.str s` |
| `null` | none | `null` | `.null` |
| `var` | `name` | parameter, `const`, or fold accumulator or item | `.var name` |
| `bin` | `op`: `add` `sub` `mul` `div` `mod`; `left`; `right` | arithmetic. For `div` and `mod`, `right` has type `library NonZero` | `.bin .op l r` |
| `cmp` | `op`: `lt` `le` `gt` `ge` `eq` `ne`; `left`; `right` | comparison, a value of type `bool`. Ordering compares `int`s; `eq` and `ne` compare two `int`s, two `bool`s or a value with `null` | `.bin .op l r` |
| `and`, `or` | `left`; `right` | `&&`, `\|\|` on `bool`s, short-circuiting | `.and l r`, `.or l r` |
| `not` | `operand` | `!` on a `bool` | `.not a` |
| `if` | `cond` (type `bool`); `then`; `else` | `if` statement or `?:` | `.ite c t e` |
| `let` | `name`; `type`; `value`; `body` | `const name = value`, then the rest of the block | `.let_ name v body` |
| `record` | `type` (a record or union name); `fields` in the record type's declared order, or the variant's, tag field included | object literal | `.record [(name, e), ...]` |
| `field` | `record`; `name` | property read | `.field r name` |
| `call` | `fn`; `args` | call to an earlier function in the same file | `.call fn [args]` |
| `fold` | `array`; `init`; `acc`; `item`; `body` | `array.reduce((acc, item) => body, init)` | `.foldl array init acc item body` |
| `match` | `on` (a variable's name, of union type); `union`; `arms`: `[{ "tag", "body" }]`; `default`: Expr or `null` | `switch (on.tag)`, or an `if` testing `on.tag === 'x'` / `!==` | see below |
| `ifNull` | `value` (a `var` of nullable type); `then`; `else` | `if (x === null) then else`; `!==` swaps the branches | `.ite (.bin .eq v .null) t e` |
| `coalesce` | `value`; `fallback` | `value ?? fallback` | `.ite (.bin .eq v .null) f v` |
| `cast` | `brand`; `value` | `value as Brand`. For a checked brand, only inside its constructor | `v` |
| `ok` | `value` | the standard library's `ok(value)` | `.record [("ok", .bool true), ("value", v)]` |
| `err` | `error` | the standard library's `err(error)` | `.record [("ok", .bool false), ("error", e)]` |
| `divide` | `op`: `div` `mod`; `left`; `right` (an `int`) | the standard library's `divide(left, right)` or `remainder(left, right)` | `.ite (.bin .eq r (.int 0)) (.record [("ok", .bool false), ("error", .record [("kind", .str "divisionByZero")])]) (.record [("ok", .bool true), ("value", .bin .op l r)])` |
| `matchResult` | `on` (a variable's name, of result type); `ok`; `err` | `if (on.ok) ok else err`; `!on.ok` swaps the branches | `.ite (.field (.var on) "ok") o e` |

The collection kinds, with their keys in order. `item` is a name bound in `body` or `key`, like a fold's `item`.

| `kind` | Other keys, in order | Meaning | E |
| --- | --- | --- | --- |
| `map` | `array`; `item`; `body` | `array.map((item) => body)` | `.map a "item" b` |
| `filter` | `array`; `item`; `body` (type `bool`) | `array.filter((item) => body)` | `.filter a "item" b` |
| `concat` | `left`; `right` (arrays of one element type) | `left.concat(right)` | `.concat l r` |
| `length` | `array` | `length(array)`, an `int` | `.length a` |
| `elementAt` | `array`; `index` (an `int`) | `elementAt(array, index)`, of type `nullable` element: `null` when `index < 0` or `index ≥ length` | `.elementAt a i` |
| `slice` | `array`; `start`; `end` (`int`s) | `slice(array, start, end)`: both bounds clamped to `[0, length]`, empty when `start ≥ end` | `.slice a s e` |
| `range` | `start`; `end` (`int`s) | `range(start, end)`: `start, start + 1, …, end - 1`, an array of `int`; empty when `start ≥ end` | `.range s e` |
| `sortBy` | `array`; `item`; `key` (type `int`) | `sortBy(array, (item) => key)`: stable, ascending by `key` | `.sortBy a "item" k` |
| `equals` | `type` (the operands' type); `left`; `right` | `equals(left, right)`, a `bool` | `.equals S l r`, `S` the shape of `type` (below) |
| `emptyMap` | `value` (the map's value type) | `emptyMap()` | `.emptyMap` |
| `get` | `map`; `key` | `get(map, key)`, of type `nullable` value | `.mapGet m k` |
| `set` | `map`; `key`; `value` | `set(map, key, value)` | `.mapSet m k v` |
| `remove` | `map`; `key` | `remove(map, key)` | `.mapRemove m k` |
| `size` | `map` | `size(map)`, an `int` | `.length m` |
| `entries` | `map` | `entries(map)`, an array of `entry` | `m` |

- **`match`:**
  - **Arms and default:**
    - Each arm's `tag` is one variant's tag value. Arms are in source order, and every variant has at most one arm.
    - With `"default": null`, there is one arm per variant.
    - With a default, the default covers the variants that have no arm.
    - An `if` testing `on.tag === 'x'` is a `match` with one arm (`x`, the then branch) and the else branch as `default`. `!==` puts the else branch in the arm.
  - **Erased:** for each arm in order, `.ite (.bin .eq (.field (.var on) tag) T) body rest`, where `T` is `.str tag`, or `.bool tag` for a boolean tag. The last `rest` is the default. With no default, the last arm is that final `rest`, untested.
  - **Inside an arm,** a field read on `on` reads the narrowed variant.
- **Unary minus:** `-x` is written as `{ "kind": "bin", "op": "sub", "left": { "kind": "int", "value": "0" }, "right": x }`.
- **Standard library calls:**
  - `nonZero(n)` is written as `{ "kind": "if", "cond": { "kind": "cmp", "op": "ne", "left": n, "right": { "kind": "int", "value": "0" } }, "then": { "kind": "cast", "brand": "NonZero", "value": n }, "else": { "kind": "null" } }`.
  - `ok`, `err`, `divide` and `remainder` have their own kinds above.
  - `length`, `elementAt`, `slice`, `range`, `sortBy`, `equals`, `emptyMap`, `get`, `set`, `remove`, `size` and `entries` have their own kinds above; `map`, `filter` and `concat` are methods. No other standard-library name appears in an AST.
- **Callbacks** (`map`, `filter`, `sortBy`, and `fold` as before) are inline arrows with one parameter (two for `fold`) and an expression or block body; the frontend never writes a function value.
- **`equals`:** `type` is the type both operands have; the frontend rejects `equals` on two different types. The reader computes the shape `S` from `type` and the module's declarations:

  | `type` | Shape |
  | --- | --- |
  | `int`, `bool`, `brand`, `literal`, `library NonZero` | `.scalar` |
  | `record R` | `.record [(f, shape of f's type), …]`, R's fields in declared order |
  | `union U` with tag `t` | `.union "t" [(T, [(f, shape), …]), …]`: one entry per variant in declared order, `T` its tag value (`.str "v"` or `.bool b`), and its fields other than the tag in declared order |
  | `array t` | `.array (shape of t)` |
  | `nullable t` | `.nullable (shape of t)` |
  | `result v e` | `.union "ok" [(.bool true, [("value", shape of v)]), (.bool false, [("error", shape of e)])]` |
  | `library DivisionByZero` | `.record [("kind", .scalar)]` |
  | `orderedMap v` | `.array (.record [("key", .scalar), ("value", shape of v)])` |
  | `entry v` | `.record [("key", .scalar), ("value", shape of v)]` |

  `eval` compares records field by field by name, so the order of keys in a value never matters.
- **`===` and `!==`** on records and arrays stay rejected (S107); `equals` is the only structural comparison.
- **Raw `xs.length` and `xs[i]`** never appear: the frontend rejects them (S127).

## Loops

`for (const x of xs) { … }` has no node of its own. The frontend writes it as one `fold`, where `xs` is an array expression or a `range(a, b)` call.

- **Accumulators:** the `let` variables the loop body assigns. Each is declared with `let` in the same function before the loop, as an ordinary `let` node with its initial value. Only loop bodies assign them.
- **One accumulator `a`:** the loop becomes `let a = fold(xs, var a, acc "a", item "x", body)`, a `let` of `a`'s own type that rebinds `a`. The rest of the function follows as its `body`.
- **Several accumulators `a1 … an`:** the frontend adds a record declaration to `types`:
  - its name is `<function>__loop<N>`, with `N` counting the function's loops from 1 in source order;
  - its fields are `<ai>__loop<N>`, one per accumulator in declaration order, with the accumulator's type.

  The loop becomes `let loop<N>__state = fold(xs, record <function>__loop<N> { <ai>__loop<N>: var ai, … }, acc "loop<N>__state", item "x", body)`, typed with the generated record, then `let ai = field(var loop<N>__state, "<ai>__loop<N>")` for each accumulator in order, then the rest of the function.
- **The body** is written from the loop's statements, in order. Each accumulator `a` is first the expression `S(a)`: `var a` with one accumulator, `field(var loop<N>__state, "<a>__loop<N>")` with several.
  - `a = e` (also `a += e`, `a -= e`, `a *= e`, as `bin` with `a`): `e` with each accumulator read replaced by its current expression. As the last statement on its path, the result goes straight into the final value; otherwise it is `let a = …` and `a`'s expression becomes `var a`.
  - `const y = e`: `let y = e`, with accumulator reads replaced the same way.
  - `if (c) { S1 } else { S2 }`, then the rest `R`: `if c then (S1; R) else (S2; R)`, so `R` is written once into each branch. A missing `else` is an empty `S2`. `if (x === null)` and `!== null` on a nullable `const` become `ifNull`, as elsewhere.
  - At the end of each path, the final value: the accumulator's current expression with one accumulator, or `record <function>__loop<N>` with every field's current expression with several.
- **Not allowed in a loop body:** `return`, `break`, `continue` (S103), another loop (S103), assignment to anything but this loop's accumulators (S109), and a name that shadows an accumulator (S116).

## Names

Every name the source declares (type, field, function, parameter, `const`, `let`, fold `acc` and `item`, callback parameter, string tag value) matches `/^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/`: single underscores between letters or digits, never two in a row, never first or last. It is not a reserved word (S116). The reserved words gain every `@zodac/stdlib` export and every public name `open Semantics` makes visible (the list in `semantics-names.json`, generated from the built Lean environment), whether the file imports them or not.

Every generated name contains `__`, so it never equals a source name. The frontend generates the loop record `<function>__loop<N>`, its fields `<a>__loop<N>`, and the loop state `loop<N>__state`; the translator's own (`f__ast`, `table__f`, `f__correct`, `table__f__skip`, `T.encode__mk`, `T.field__x`, `U.encode__v` and the binders) are listed in the render rules. Readers accept a name that matches `/^[A-Za-z][A-Za-z0-9]*(__?[A-Za-z0-9]+)*$/`. The Lean side never escapes identifiers.
