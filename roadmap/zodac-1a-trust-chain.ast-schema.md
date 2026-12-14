# AST JSON, version 2

Version 2 (plan 1b) adds a `type` to every `let` (the type of its value) and to every `record` (the record type's name), so the translator can write typed `let`s and ascribe record literals. Readers accept only version 2.

The contract between the frontend (TypeScript, writes it) and the Lean side (`Ast.Json` reads it; `translate` and `check-statements` consume it). `lean/Golden/Purchase.ast.json` is a complete example and the test reference.

The file is `JSON.stringify(module, null, 2)` plus a trailing newline. Key order inside every object is the order listed here; readers must not depend on it, writers must produce it.

## Module

```json
{ "version": 2, "source": "examples/golden/src/purchase.theorem.ts", "types": [TypeDecl], "functions": [FunctionDecl] }
```

- `source`: the theorem file's path relative to the source root the frontend was given, with `/` separators.
- `types`: record type aliases in source order. A type is declared before any type or function that uses it.
- `functions`: function declarations in source order. A function calls only functions listed before it.

## Types

```json
TypeDecl     = { "name": string, "fields": [{ "name": string, "type": Type }] }
Type         = { "kind": "int" }
             | { "kind": "record", "name": string }
             | { "kind": "array", "element": Type }
FunctionDecl = { "name": string, "params": [{ "name": string, "type": Type }], "result": Type, "body": Expr }
```

`int` is TypeScript `bigint` and Lean `Int`. `record` names a TypeDecl. `array` is `readonly T[]` and Lean `List T`.

## Expressions

| `kind` | Other keys, in order | Meaning | Lean `Semantics.Expr` |
| --- | --- | --- | --- |
| `int` | `value`: canonical decimal string, `/^-?(0\|[1-9][0-9]*)$/`, never `"-0"` | bigint literal | `.int n` |
| `var` | `name` | parameter, `const`, or fold accumulator or item | `.var name` |
| `bin` | `op`: `add` `sub` `mul`; `left`; `right` | arithmetic | `.bin .add l r` |
| `cmp` | `op`: `lt` `le` `gt` `ge` `eq` `ne`; `left`; `right` | comparison; appears only as an `if` condition | `.bin .le l r` |
| `if` | `cond` (a `cmp`); `then`; `else` | `if` statement or `?:` | `.ite c t e` |
| `let` | `name`; `type` (a Type, the value's); `value`; `body` | `const name = value`, then the rest of the block | `.let_ name v body` |
| `record` | `type` (the record type's name); `fields`: `[{ "name", "value" }]` in the record type's declared order | object literal | `.record [(name, e), ...]` |
| `field` | `record`; `name` | property read | `.field r name` |
| `call` | `fn`; `args` | call to an earlier function in the same file | `.call fn [args]` |
| `fold` | `array`; `init`; `acc`; `item`; `body` | `array.reduce((acc, item) => body, init)` | `.foldl array init acc item body` |

Unary minus `-x` is written as `{ "kind": "bin", "op": "sub", "left": { "kind": "int", "value": "0" }, "right": x }`.

## Names

Every name (type, field, function, parameter, `const`, fold `acc` and `item`) matches `/^[A-Za-z][A-Za-z0-9]*$/` and is not a reserved word (see the diagnostics table, S116). The frontend enforces this, so the Lean side never escapes identifiers.
