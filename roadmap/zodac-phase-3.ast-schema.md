# AST JSON, version 4: changes to `docs/ast-schema.md`

Apply these to `docs/ast-schema.md`. Everything not named here keeps its version 3 text.

## Title and version line (replace lines 1–3)

```markdown
# AST JSON, version 4

Version 4 adds collections: `map`, `filter` and `concat` methods; the standard library's `length`, `elementAt`, `slice`, `range`, `sortBy` and `equals`; the ordered map `OrderedMap<V>` and its functions; and `for…of` loops, which the frontend writes as folds. Readers accept only version 4.
```

In the second paragraph, add `lean/Golden/Ledger.ast.json` to the complete examples.

## Module (the `types` bullet)

Replace the `types` bullet with:

- `types`: the file's type aliases, in source order, then one generated record per loop that updates two or more accumulators (see Loops), in the order of their functions and, within a function, of their loops. A type is declared before any type or function that uses it.

## Types (add two kinds)

```json
     | { "kind": "orderedMap", "value": Type }
     | { "kind": "entry", "value": Type }
```

| Type | TypeScript | Lean |
| --- | --- | --- |
| `orderedMap` | the standard library's `OrderedMap<V>`: a readonly array of `{ key, value }` sorted by `key`, each key once | `Semantics.IntMap V` (`List (Int × V)`) |
| `entry` | the standard library's `Entry<V>`, `{ readonly key: bigint; readonly value: V }`; only as the element type of `entries(m)` | `Int × V` |

- An `entry` has two fields, `key` (an `int`) and `value`; a `field` read of either is a plain `field` node.
- `value` of an `orderedMap` or `entry` is never `nullable`: `get` returns `T | null`, and a nullable value would make a missing key and a stored `null` the same.
- `elementAt` on an array whose element type is `nullable` is rejected for the same reason (S112).

## Expressions (add after the `matchResult` row)

The new kinds, with their keys in order. `item` is a name bound in `body` or `key`, like a fold's `item`.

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

## Loops (new section, after Expressions)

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

## Names (replace the section)

Every name the source declares (type, field, function, parameter, `const`, `let`, fold `acc` and `item`, callback parameter, string tag value) matches `/^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/`: single underscores between letters or digits, never two in a row, never first or last. It is not a reserved word (S116). The reserved words gain every `@zodac/stdlib` export and every public name `open Semantics` makes visible (the list in `semantics-names.json`, generated from the built Lean environment), whether the file imports them or not.

Every generated name contains `__`, so it never equals a source name. The frontend generates the loop record `<function>__loop<N>`, its fields `<a>__loop<N>`, and the loop state `loop<N>__state`; the translator's own (`f__ast`, `table__f`, `f__correct`, `table__f__skip`, `T.encode__mk`, `T.field__x`, `U.encode__v` and the binders) are listed in the render rules. Readers accept a name that matches `/^[A-Za-z][A-Za-z0-9]*(__?[A-Za-z0-9]+)*$/`. The Lean side never escapes identifiers.

## Standard library calls (replace the last bullet)

- `length`, `elementAt`, `slice`, `range`, `sortBy`, `equals`, `emptyMap`, `get`, `set`, `remove`, `size` and `entries` have their own kinds above; `map`, `filter` and `concat` are methods. No other standard-library name appears in an AST.
