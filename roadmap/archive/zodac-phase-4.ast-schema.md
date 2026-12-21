# AST JSON, version 5 (the delta from version 4)

This file is plan data for `roadmap/zodac-phase-4.md`. The step that owns `docs/ast-schema.md` merges it into that document, which becomes the version 5 contract; everything version 4 says stays unless a line below changes it. `E` is the `Semantics.Expr` the Lean reader's `Expr.erase` produces (`roadmap/zodac-phase-4.lean/Semantics/Core.lean.txt` defines the forms). Readers accept only version 5.

## Module

```json
{ "version": 5, "source": string, "imports": [Import], "types": [TypeDecl], "functions": [FunctionDecl] }
Import = { "source": string, "module": string, "types": [TypeDecl], "functions": [Signature] }
Signature = { "name": string, "typeParams": [string], "params": [{ "name": string, "type": Type }], "result": Type }
```

**Every key new in version 5 is omitted when it is empty or null:** `imports` when there are none, `typeParams` and `args` when `[]`, `recursion` and `lifted` when `null`. Key order is the order shown. A version 4 file therefore becomes a valid version 5 file by changing only `"version": 4` to `"version": 5`. Readers treat a missing key as its empty value.

- The module's own Lean name is not in the AST: `translate` and `check-statements` take it as an argument, as in version 4.
- `imports`: one entry per theorem file this file imports, directly or transitively, in dependency order: a module appears after every module it imports, and once. `source` is the imported file's path relative to the source root; `module` its Lean module name, from the `modules` map the caller passes to `compileFile` (the CLI builds it from `zodac.config.json`). `types` and `functions` are ALL of that module's declarations (exported or not, since its Lean namespace is opened whole), written as in its own AST, functions as signatures without bodies. A reader resolves a name in the module's own declarations first, then in the imports in order; the frontend guarantees a top-level name is declared once across a module and its whole import closure (S116), so the order never decides.
- `types`: a type is still declared before any other type that uses it; the one exception is a union naming itself in a variant's field (directly, or through `array` or `nullable`). `equals` on a recursive union is rejected (S112).
- `functions`: in source order, except that each lifted lambda (below) is listed immediately before the function it was lifted from. A function calls only functions listed before it, functions of its imports, and itself (no mutual recursion: Lean definitions stay in order).

## Type declarations

```json
TypeDecl = { "kind": "record", "name": string, "typeParams": [string], "fields": [Field] }
         | { "kind": "union", "name": string, "typeParams": [string], "tag": string, "variants": [{ "fields": [Field] }] }
         | { "kind": "brand", ... as version 4 ... }
```

`typeParams` is omitted for a non-generic alias. Brands take no type parameters. A union variant's field may name the union itself (a recursive union); a record that reaches itself through its own fields is rejected (S131).

## Types

New kinds, and two version 4 kinds gain `args`:

```json
     | { "kind": "record", "name": string, "args": [Type] }
     | { "kind": "union", "name": string, "args": [Type] }
     | { "kind": "typeVar", "name": string }
     | { "kind": "function", "params": [Type], "result": Type }
     | { "kind": "uncons", "element": Type }
```

| Type | TypeScript | Lean |
| --- | --- | --- |
| `record`/`union` with `args` | `Pair<bigint, Spend>` | `Pair Int Spend`; `args` is omitted for a non-generic type |
| `typeVar` | a type parameter `T` of the enclosing function or type | `T`, bound as `{T : Type}` |
| `function` | `(x: A, y: B) => R` | `A → B → R` |
| `uncons` | the standard library's `Uncons<T>`: `{ readonly head: T; readonly tail: readonly T[] }` | `Semantics.Uncons T` |

## Function declarations

```json
FunctionDecl = { "name": string, "typeParams": [string], "params": [{ "name": string, "type": Type }], "result": Type,
                 "recursion": null | { "kind": "union" | "uncons" | "countdown", "param": string },
                 "lifted": null | { "parent": string, "captures": [string] },
                 "body": Expr }
```

- `recursion`: `null` when the body never calls the function itself. Otherwise the frontend has checked the call is structural and names the parameter it decreases:
  - `union`: every self call passes, at `param`'s position, a field read of a variant of `param`'s recursive union type, inside the `match` arm that narrows to that variant;
  - `uncons`: every self call passes, at `param`'s position, `next.tail`, where `const next = uncons(param)` and the call sits where `next !== null`;
  - `countdown`: `param` is an `int`; every self call passes `param - 1n` at `param`'s position and sits in the else branch of a guard `if (param <= c)` for an integer literal `c ≥ 0` (so `param ≥ 1` wherever the call runs and `param.toNat` decreases; the then branch returns without a self call). Lean renders it with `termination_by param.toNat` and `decreasing_by omega`.
- `lifted`: `null` for a source function. For a lambda the frontend lifted, `parent` is the function it appeared in and `captures` the names it reads from the enclosing scope, in first-use order. Its `params` are the captures (with their types) followed by the lambda's own parameters. Its name is `<parent>__lambda<N>`, `N` counting the parent's lifted lambdas from 1 in source order.

## Expressions

New kinds, with their keys in order:

| `kind` | Other keys, in order | Meaning | E |
| --- | --- | --- | --- |
| `closure` | `fn`; `captures` (names) | a function value: a named function used as a value (`captures` is `[]`), or a lifted lambda with the values of its captures | `.closure fn captures` |
| `apply` | `fn` (an Expr of `function` type); `args` | calling a function value: a parameter, a `const`, a field | `.apply f args` |
| `array` | `items` | an array literal without spread: `[]`, `[a]`, `[a, b]` | `[]` → `.array []`; `[a]` → `.array [a]`; `[a, b, …]` → `.concat (.array [a]) (.concat (.array [b]) …)` |
| `update` | `record` (always a `var`); `type` (a record name); `fields` (the overridden fields, in the record type's declared order) | `{ ...record, f: v }`. When the spread source is not a plain name, the frontend first binds it, `let update__<N> = <source>`, `N` counting the function's such bindings from 1 | `.record [(f, override's E, or .field (.var record) f), …]` in the record type's declared field order |
| `uncons` | `array` | `uncons(array)`, of type `nullable uncons` | `.uncons a` |
| `every` | `array`; `item`; `body` (type `bool`) | `array.every((item) => body)` | `.every a "item" b` |
| `some` | `array`; `item`; `body` (type `bool`) | `array.some((item) => body)` | `.any a "item" b` |

- `bin` gains `op` values `min` and `max`, written for the standard library's `min(a, b)` and `max(a, b)`: `.bin .min l r`, `.bin .max l r`.
- `call`'s `fn` may name a function of an import, or the function itself.
- **Array spread:** `[...xs, x]`, `[x, ...xs]` and `[...xs, ...ys]` are written with `concat` and `array`: each run of plain items is one `array`, joined left to right by `concat`.
- **A callback that is not an inline arrow** (`xs.filter(isSmall)`, `xs.map(f)`, `xs.filter(onOrBefore(d))`): the frontend binds the callback once, `let callback__<N> = <callback>` (a `closure`, a `call` returning a function, or a `var`), and the combinator's body becomes `apply(var callback__<N>, [var item__<N>])` with item `item__<N>` (`acc__<N>` too for `reduce`), `N` counting the function's such callbacks from 1. JavaScript evaluates the callback expression once, before iterating; so does this form.
- **Inline arrows passed to a combinator** stay as in version 4 (item and body). Any other arrow (passed to a user function, returned, stored in a record or array, bound to a `const`) is lifted.
- **`uncons` narrowing:** `const next = uncons(xs)` is a `let` of `nullable uncons`; after `if (next === null) return …` it is narrowed like any nullable, and `next.head` / `next.tail` are `field` reads.
