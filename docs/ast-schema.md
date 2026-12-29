# AST JSON, version 6

Version 4 added collections: `map`, `filter` and `concat` methods; the standard library's `length`, `elementAt`, `slice`, `range`, `sortBy` and `equals`; the ordered map `OrderedMap<V>` and its functions; and `for…of` loops, which the frontend writes as folds. Version 5 adds imports between theorem files, generic types and functions, function values, structural recursion, array literals and spread, record spread, `every` and `some`, `uncons`, and the standard library's `min` and `max`. Version 6 adds text: the types `text` and `choice`, the declaration `choice`, the `type` of a `str`, a `match` on a choice, and tags of any text. Readers accept only version 6.

The contract between the frontend (TypeScript, writes it) and the Lean side (`Ast.Json` reads it; `translate` and `check-statements` consume it). `lean/Golden/Purchase.ast.json`, `lean/Golden/Decision.ast.json` and `lean/Golden/Ledger.ast.json` are complete examples and test references.

The file is `JSON.stringify(module, null, 2)` plus a trailing newline. Key order inside every object is the order listed here. Readers must not depend on it; writers must produce it.

## Module

```json
{ "version": 5, "source": "examples/golden/src/purchase.theorem.ts", "imports": [Import], "types": [TypeDecl], "functions": [FunctionDecl] }
Import    = { "source": string, "module": string, "types": [TypeDecl], "functions": [Signature], "joined": true }
Signature = { "name": string, "typeParams": [string], "params": [{ "name": string, "type": Type }], "result": Type }
```

**Every key added since version 4 is omitted when it is empty or null:** `imports` when there are none, `joined` when it is not `true`, `typeParams` and `args` when `[]`, `recursion` and `lifted` when `null`, `type` of a `str` that is a tag. Key order is the order shown. A version 4 or 5 file therefore becomes a valid version 6 file by changing only its `version`. Readers treat a missing key as its empty value.

- `source`: the theorem file's path relative to the source root the frontend was given, with `/` separators.
- The module's own Lean name is not in the AST: `translate` and `check-statements` take it as an argument.
- `imports`: one entry per theorem file this file imports, directly or transitively, in dependency order: a module appears after every module it imports, and once.
  - `source` is the imported file's path relative to the source root; `module` its Lean module name, from the `modules` map the caller passes to `compileFile` (the CLI builds it from `zodac.config.json`).
  - `types` and `functions` are all of that module's declarations, exported or not, since its Lean namespace is opened whole. They are written as in its own AST, functions as signatures without bodies.
  - `joined` marks an import that is neither the last one nor imported by the last one. The module's call table adds its functions, because the last import's table does not hold them.
  - The calendar functions of `@zodacjs/stdlib` are an import too: `source` `@zodacjs/stdlib/calendar`, `module` `Zodac.Calendar`. The other functions of `@zodacjs/stdlib` are nodes of the AST.
  - A top-level `const` is not in the AST, of this file or an imported one: its literal stands at each place that reads it.
  - A reader resolves a name in the module's own declarations first, then in the imports in order. The frontend declares a top-level name once across a module and its whole import closure (S116), so the order never decides; the Lean reader rejects a type or function name declared twice.
- `types`: the file's type aliases, in source order, then one generated record per loop that updates two or more accumulators (see Loops), in the order of their functions and, within a function, of their loops. A type is declared before any type or function that uses it, with one exception: a union without type parameters may name itself as a variant's field type, directly (through `array`, `nullable` or anything else it is S131). `equals` on a recursive union is rejected (S112).
- `functions`: function declarations in source order, except that each lifted lambda (see Function declarations) is listed immediately before the function it was lifted from. A function calls only functions listed before it, functions of its imports, and itself: there is no mutual recursion, so Lean definitions stay in order.

## Type declarations

```json
TypeDecl = { "kind": "record", "name": string, "typeParams": [string], "fields": [Field] }
         | { "kind": "union", "name": string, "typeParams": [string], "tag": string, "variants": [{ "fields": [Field] }] }
         | { "kind": "brand", "name": string, "base": Type, "check": null | { "param": string, "predicate": Expr } }
         | { "kind": "choice", "name": string, "values": [string] }
Field    = { "name": string, "type": Type }
```

- **`typeParams`:** the type parameters of a generic alias, omitted for a non-generic one. Brands take no type parameters. The frontend writes none, and no `args`: it rejects a generic alias (S112), because the translator has no Lean form for one.
- **`record`:** a type alias of an object type, as in version 2. A record that reaches itself through its own fields is rejected (S131).
- **`union`:** a discriminated union. A variant's field may be the union itself (a recursive union), when the union has no type parameters.
  - `tag` is the name of the field every variant uses as its discriminant.
  - Each variant lists all of its fields in declared order, the tag field included. The tag field's type is a `literal`.
  - Tag values are strings of any text apart from those of S139, or the booleans `true` and `false`.
  - Two variants never share a tag value.
- **`brand`:**
  - `Brand<Base, 'Name'>` has `"check": null`.
  - `Checked<Base, 'Name'>` has `check`. `param` and `predicate` are the parameter and condition of the brand's one constructor, which has the shape `function c(param: Base): Name | null { return predicate ? (param as Name) : null }`. That constructor is also listed under `functions`.
  - `base` is `int`, or `text` for a brand without a check.
- **`choice`:** fixed text, `type State = 'open' | 'in-progress'`. `values` holds two or more texts in source order, no two the same. A reader rejects fewer and a repeated one. The same union written out where a type is used, with or without `null`, is the declared choice with those values (S119 when there is none).

## Types

```json
Type = { "kind": "int" }
     | { "kind": "bool" }
     | { "kind": "text" }
     | { "kind": "choice", "name": string }
     | { "kind": "record", "name": string, "args": [Type] }
     | { "kind": "union", "name": string, "args": [Type] }
     | { "kind": "brand", "name": string }
     | { "kind": "array", "element": Type }
     | { "kind": "nullable", "inner": Type }
     | { "kind": "result", "value": Type, "error": Type }
     | { "kind": "library", "name": "NonZero" | "DivisionByZero" }
     | { "kind": "literal", "value": string | boolean }
     | { "kind": "orderedMap", "value": Type }
     | { "kind": "entry", "value": Type }
     | { "kind": "typeVar", "name": string }
     | { "kind": "function", "params": [Type], "result": Type }
     | { "kind": "uncons", "element": Type }
```

| Type | TypeScript | Lean |
| --- | --- | --- |
| `int` | `bigint` | `Int` |
| `bool` | `boolean` | `Bool` |
| `text` | `string`: an id, only held, passed on and compared for equality | `String` |
| `choice` | a `choice` declaration | its inductive |
| `record` | a `record` declaration | its structure |
| `union` | a `union` declaration | its inductive |
| `record`/`union` with `args` | `Pair<bigint, Spend>` | `Pair Int Spend`; `args` is omitted for a non-generic type |
| `typeVar` | a type parameter `T` of the enclosing function or type | `T`, bound as `{T : Type}` |
| `function` | `(x: A, y: B) => R` | `A → B → R` |
| `uncons` | the standard library's `Uncons<T>`: `{ readonly head: T; readonly tail: readonly T[] }` | `Semantics.Uncons T` |
| `brand` | a `brand` declaration | checked: `abbrev Name := { param : Int // predicate }`; unchecked: `abbrev Name := Int`, or `String` |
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

## Function declarations

```json
FunctionDecl = { "name": string, "typeParams": [string], "params": [{ "name": string, "type": Type }], "result": Type,
                 "recursion": null | { "kind": "union" | "uncons" | "countdown", "param": string },
                 "lifted": null | { "parent": string, "captures": [string] },
                 "body": Expr }
```

- `typeParams`: the function's type parameters, omitted when it has none.
- `recursion`: `null` when the body never calls the function itself. Otherwise the frontend has checked the call is structural and names the parameter it decreases:
  - `union`: every self call passes, at `param`'s position, a field read of a variant of `param`'s recursive union type, inside the `match` arm that narrows to that variant;
  - `uncons`: every self call passes, at `param`'s position, `next.tail`, where `const next = uncons(param)` and the call sits where `next !== null`;
  - `countdown`: `param` is an `int`; every self call passes `param - 1n` at `param`'s position and sits in the else branch of a guard `if (param <= c)` for an integer literal `c ≥ 0`, so `param ≥ 1` wherever the call runs and `param.toNat` decreases; the then branch returns without a self call. Lean renders it with `termination_by param.toNat` and `decreasing_by omega`.
- `lifted`: `null` for a source function. For a lambda the frontend lifted, `parent` is the function it appeared in and `captures` the names it reads from the enclosing scope, in first-use order. Its `params` are the captures, with their types, followed by the lambda's own parameters. Its name is `<parent>__lambda<N>`, `N` counting the parent's lifted lambdas from 1 in source order.

## Expressions

The version 2 kinds keep their keys. In the table, **E** is the expression the Lean reader produces with `Expr.erase`; that is the `Semantics.Expr` that `eval` runs and the equivalence theorem's AST constant holds.

| `kind` | Other keys, in order | Meaning | E |
| --- | --- | --- | --- |
| `int` | `value` | bigint literal | `.int n` |
| `bool` | `value`: `true` or `false` | boolean literal | `.bool b` |
| `str` | `value`; `type`, a choice's name | with `type`, a value of that choice, which a reader checks. Without it, a union record's tag field value; the random programs also use it as an id, which no theorem file can write | `.str s` |
| `null` | none | `null` | `.null` |
| `var` | `name` | parameter, `const`, or fold accumulator or item | `.var name` |
| `bin` | `op`: `add` `sub` `mul` `div` `mod` `min` `max`; `left`; `right` | arithmetic. For `div` and `mod`, `right` has type `library NonZero` or is an `int` literal other than zero. `min` and `max` are the standard library's `min(a, b)` and `max(a, b)` | `.bin .op l r` |
| `cmp` | `op`: `lt` `le` `gt` `ge` `eq` `ne`; `left`; `right` | comparison, a value of type `bool`. Ordering compares `int`s; `eq` and `ne` compare two `int`s, two `bool`s, two ids of one type, two values of one choice, or a value with `null` | `.bin .op l r` |
| `and`, `or` | `left`; `right` | `&&`, `\|\|` on `bool`s, short-circuiting | `.and l r`, `.or l r` |
| `not` | `operand` | `!` on a `bool` | `.not a` |
| `if` | `cond` (type `bool`); `then`; `else` | `if` statement or `?:` | `.ite c t e` |
| `let` | `name`; `type`; `value`; `body` | `const name = value`, then the rest of the block | `.let_ name v body` |
| `record` | `type` (a record or union name); `fields` in the record type's declared order, or the variant's, tag field included | object literal | `.record [(name, e), ...]` |
| `field` | `record`; `name` | property read | `.field r name` |
| `call` | `fn`; `args` | call to an earlier function in the same file, a function of an import, or the function itself | `.call fn [args]` |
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

The version 5 kinds, with their keys in order:

| `kind` | Other keys, in order | Meaning | E |
| --- | --- | --- | --- |
| `closure` | `fn`; `captures` (names) | a function value: a named function used as a value (`captures` is `[]`), or a lifted lambda with the values of its captures | `.closure fn captures` |
| `apply` | `fn` (an Expr of `function` type); `args` | calling a function value: a parameter, a `const`, a field | `.apply f args` |
| `array` | `items` | an array literal without spread: `[]`, `[a]`, `[a, b]` | `[]` → `.array []`; `[a]` → `.array [a]`; `[a, b, …]` → `.concat (.array [a]) (.concat (.array [b]) …)` |
| `update` | `record` (always a `var`); `type` (a record name); `fields` (the overridden fields, in the record type's declared order) | `{ ...record, f: v }`. When the spread source is not a plain name, the frontend first binds it, `let update__<N> = <source>`, `N` counting the function's such bindings from 1 | `.record [(f, override's E, or .field (.var record) f), …]` in the record type's declared field order |
| `uncons` | `array` | `uncons(array)`, of type `nullable uncons` | `.uncons a` |
| `every` | `array`; `item`; `body` (type `bool`) | `array.every((item) => body)` | `.every a "item" b` |
| `some` | `array`; `item`; `body` (type `bool`) | `array.some((item) => body)` | `.any a "item" b` |

- **`update`:** a reader rejects an override that is not a field of the record type, appears twice, or is out of declared order, since the erased record lists every declared field once.
- **Array spread:** `[...xs, x]`, `[x, ...xs]` and `[...xs, ...ys]` are written with `concat` and `array`: each run of plain items is one `array`, joined left to right by `concat`.
- **`uncons` narrowing:** `const next = uncons(xs)` is a `let` of `nullable uncons`; after `if (next === null) return …` it is narrowed like any nullable, and `next.head` / `next.tail` are `field` reads.

- **`match`:**
  - **Arms and default:**
    - Each arm's `tag` is one variant's tag value. Arms are in source order, and every variant has at most one arm.
    - With `"default": null`, there is one arm per variant.
    - With a default, the default covers the variants that have no arm.
    - An `if` testing `on.tag === 'x'` is a `match` with one arm (`x`, the then branch) and the else branch as `default`. `!==` puts the else branch in the arm.
  - **Erased:** for each arm in order, `.ite (.bin .eq (.field (.var on) tag) T) body rest`, where `T` is `.str tag`, or `.bool tag` for a boolean tag. The last `rest` is the default. With no default, the last arm is that final `rest`, untested.
  - **Inside an arm,** a field read on `on` reads the narrowed variant. In a default it reads a field that every variant left has, where the matches on `on` around it have ruled the others out.
  - **A `switch` after tests on the same variable** may miss the variants they ruled out. Its last case is then written as the `default`, so that the `match` still covers the whole union, and a `switch` with one case is that case's body.
  - **On a choice,** `union` names the choice, `on` is a variable of that type and each `tag` one of its values. The variable itself is compared: `.ite (.bin .eq (.var on) (.str tag)) body rest`.
- **Unary minus:** `-x` is written as `{ "kind": "bin", "op": "sub", "left": { "kind": "int", "value": "0" }, "right": x }`.
- **Standard library calls:**
  - `nonZero(n)` is written as `{ "kind": "if", "cond": { "kind": "cmp", "op": "ne", "left": n, "right": { "kind": "int", "value": "0" } }, "then": { "kind": "cast", "brand": "NonZero", "value": n }, "else": { "kind": "null" } }`.
  - `ok`, `err`, `divide` and `remainder` have their own kinds above.
  - `length`, `elementAt`, `slice`, `range`, `sortBy`, `equals`, `emptyMap`, `get`, `set`, `remove`, `size`, `entries` and `uncons` have their own kinds above; `min` and `max` are `bin` operators; `map`, `filter`, `concat`, `every` and `some` are methods. No other standard-library name appears in an AST.
- **Inline arrows passed to a combinator** (`map`, `filter`, `sortBy`, `every`, `some`, and `fold` as before), with one parameter (two for `fold`) and an expression or block body, are written as the combinator's `item` and `body`. Any other arrow (passed to a user function, returned, stored in a record or array, bound to a `const`) is lifted to a function (see Function declarations) and written as a `closure`.
- **A callback that is not an inline arrow** (`xs.filter(isSmall)`, `xs.map(f)`, `xs.filter(onOrBefore(d))`): the frontend binds the callback once, `let callback__<N> = <callback>` (a `closure`, a `call` returning a function, or a `var`), and the combinator's body becomes `apply(var callback__<N>, [var item__<N>])` with item `item__<N>` (`acc__<N>` too for `reduce`), `N` counting the function's such callbacks from 1. JavaScript evaluates the callback expression once, before iterating; so does this form.
- **A `reduce` that starts from a narrower value than its accumulator** (`xs.reduce<bigint | null>(f, start)` with a `bigint` start): the `fold`'s `init` is `let init__fold = start` at the accumulator's type, with the body `var init__fold`. A `fold` has no type of its own, so readers take the accumulator's from `init`.
- **Null checks joined by `&&`, `||` and `!`,** when a later operand or a branch reads a name they found not to be null: one test per operand, nested. `a === null || b === null ? t : e` is `ifNull a t (ifNull b t e)`, and `a !== null && c ? t : e` is `ifNull a e (if c t e)`. The branch several tests lead to is written once for each, at most 32 times (S138). Where `a` is already known not to be null, `a === null` in such a branch is decided and `a ?? d` is `a`. As a value, the condition has `t` and `e` as `true` and `false`. When nothing reads the names, the condition stays an `and` or `or`. A tag comparison on a variable, `k.kind === 'a'`, is taken apart the same way when a later operand or a branch reads `k`, with a `match` in place of the `ifNull`.
- **A tag comparison as a value,** `k.kind === 'a'`, is `match k` with `true` for that variant and `false` as its default. The tag of a value read through fields, `rule.scope.kind === 'a'`, is a `match` on `let union__read = rule.scope`. Fixed text compared with a literal, `state === 'open'`, is a `match` on the choice in the same way, and a value that is no variable is bound first: `let choice__read = hold.state`.
- **A `T | null` compared with a value,** `c === v`, is `c !== null && c === v`: `ifNull c false (c === v)`, with a `match` in place of the inner `cmp` for a literal of fixed text. In a condition it is taken apart like a null check, so `c` is a `T` where the two are equal, and it counts as one for S138. A side that is no variable or literal is bound first, the left one before the right one. Two values that may both be null are equal when both are null.
- **`v ?? null`** is `v`.
- **A field of a union that is itself read through a field,** `b.stock.value`, is read from `let union__read = b.stock`.
- **`includes`:** `xs.includes(v)` is `some(xs, includes__item, includes__item === v)`, where either side may be null. A `v` that is neither a variable nor a literal is bound around it: `let includes__value = v`.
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
  | `uncons t` | `.record [("head", shape of t), ("tail", .array (shape of t))]` |
  | `record R` or `union U` with `args` | as without, each type parameter's shape being the shape of its argument, taken where the `equals` is written |
  | `typeVar`, `function`, a recursive union | none: the reader rejects the `equals` |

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
  - `if (c) { S1 } else { S2 }` with no statement after it in its own statement list: `if c then S1 else S2`, each branch ending in its final value. A missing `else` is an empty `S2`. `if (x === null)` and `!== null` on a nullable `const` become `ifNull`, as elsewhere.
  - `if (c) { S1 } else { S2 }`, then the rest `R`: the `if` is written once as a join value and `R` once after it. Each branch ends in its final value, as above.
    - One accumulator `a`: `let a = if c then <a after S1> else <a after S2>`, then `R`.
    - Several: `let loop<N>__join<K> = if c then record <function>__loop<N> {…} else record <function>__loop<N> {…}`, typed with the loop record, then `let ai = field(var loop<N>__join<K>, "<ai>__loop<N>")` for each accumulator in order, then `R`. `K` counts the loop's joined `if`s from 1 in source order.
    - In `R` every accumulator's expression is `var a`. A `const` declared in `S1` or `S2` is out of scope in `R`, and a narrowing made in a branch does not hold in `R`.
  - At the end of each path, the final value: the accumulator's current expression with one accumulator, or `record <function>__loop<N>` with every field's current expression with several.
- **Not allowed in a loop body:** `return`, `break`, `continue` (S103), another loop (S103), assignment to anything but this loop's accumulators (S109), and a name that shadows an accumulator (S116).

## Names

Every name the source declares (type, field, function, parameter, `const`, `let`, fold `acc` and `item`, callback parameter) matches `/^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/`: single underscores between letters or digits, never two in a row, never first or last. It is not a reserved word (S116). The reserved words gain every `@zodacjs/stdlib` export and every public name `open Semantics` makes visible (the list in `semantics-names.json`, generated from the built Lean environment), whether the file imports them or not.

Every generated name contains `__`, so it never equals a source name. The exception is `params`, the name of a parameter taken apart by a pattern, used only where the source does not use it. The frontend generates the loop record `<function>__loop<N>`, its fields `<a>__loop<N>`, the loop state `loop<N>__state`, the joined branches `loop<N>__join<K>`, the lifted lambda `<parent>__lambda<N>`, the bound spread source `update__<N>`, the bound callback `callback__<N>` with its `item__<N>` and `acc__<N>`, the bound start of a fold `init__fold`, the bound union of a tag comparison `union__read`, the bound fixed text `choice__read`, a value taken apart by a pattern (`fields__read` in a `const`, `item__fields` and `acc__fields` in a callback or a loop, and for a parameter `params`; the second one of a function, and each one where the source uses `params`, is `params__<N>` by its place), and the item and bound value of an `includes`, `includes__item` and `includes__value`; the translator's own (`f__ast`, `table__f`, `f__correct`, `table__f__skip`, `T.encode__mk`, `T.field__x`, `U.encode__v` and the binders) are listed in the render rules. Readers accept a name that matches `/^[A-Za-z][A-Za-z0-9]*(__?[A-Za-z0-9]+)*$/`. The Lean side escapes only tags and fixed values, which can be any text.
