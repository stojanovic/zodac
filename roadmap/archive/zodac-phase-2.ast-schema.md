# AST JSON, version 3

Version 3 (phase 2) adds booleans, discriminated unions, `T | null`, `Result`, brands, division and the standard library's calls. Type declarations gain a `kind`. Readers accept only version 3.

The contract between the frontend (TypeScript, writes it) and the Lean side (`Ast.Json` reads it; `translate` and `check-statements` consume it). `lean/Golden/Purchase.ast.json` and `lean/Golden/Decision.ast.json` are complete examples and test references.

The file is `JSON.stringify(module, null, 2)` plus a trailing newline. Key order inside every object is the order listed here. Readers must not depend on it; writers must produce it.

## Module

```json
{ "version": 3, "source": "examples/golden/src/purchase.theorem.ts", "types": [TypeDecl], "functions": [FunctionDecl] }
```

- `source`: the theorem file's path relative to the source root the frontend was given, with `/` separators.
- `types`: the file's type aliases, in source order. A type is declared before any type or function that uses it.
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
  - No other standard-library name appears in an AST.

## Names

Every name (type, field, function, parameter, `const`, fold `acc` and `item`, string tag value) matches `/^[A-Za-z][A-Za-z0-9]*$/` and is not a reserved word (see the diagnostics table, S116). The frontend enforces this, so the Lean side never escapes identifiers.
