# Render rules for AST JSON version 4: changes to `docs/render-rules.md`

Apply these to `docs/render-rules.md`. Everything not named here keeps its text.

## Intro (line 3)

Add: `lean/Golden/Ledger.lean` and `lean/Golden/Ledger/Equiv.lean` do the same for `lean/Golden/Ledger.ast.json` as module `Golden.Ledger`, and hold an instance of every version 4 rule.

## Generated names (new section, after the intro)

Source names match `^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$`, so they never contain `__`. Every name the translator writes beyond the source's own contains `__`, so the two cannot clash. Every public `Semantics` name (the list `open Semantics` makes visible) and every `@zodac/stdlib` export is reserved for source names, whether imported or not (S116). This section replaces the old spellings everywhere in this file, in the templates and in the golden files:

| Name | Was | Where |
| --- | --- | --- |
| `f__ast` | `f_ast` | a function's AST constant |
| `table__f` | `table_f` | a function's call table |
| `f__correct` | `f_correct` | a function's equivalence theorem |
| `table__h__skip` | `table_h_skip` | a skip lemma |
| `T.encode__mk` | `T.encode_mk` | a record's fold-back lemma |
| `T.field__x` | `T.field_x` | a record's field lemma, one per field `x` |
| `U.encode__v` | `U.encode_v` | a union's lemma for constructor `v` (so `U.encode__true__` for a boolean tag) |
| `<function>__loop<N>`, its fields `<a>__loop<N>`, the state `loop<N>__state` | new | a loop with several accumulators (the AST's Loops section; the frontend writes them) |
| `<x>__<f>` | `<x>_<f>` | a match arm's binder for field `f` of `x` when `f` is taken |
| `on__value`, `on__error` | `on_value`, `on_error` | `matchResult` binders when `value` or `error` is taken |
| `h__` | `h_` | a checked brand constructor's proof when `h` is taken |
| `true__`, `false__` | `true_`, `false_` | the constructors of a variant with a boolean tag |

The statement checker looks up `f__ast` and `f__correct` (`StatementCheck/Check.lean`). Generated instances are anonymous. The attributes `translation_simp`, `translation_def` and `equals_simp` and the `Semantics` lemma names are not generated per module and keep their names.

## Types (add rows)

| AST type | Lean |
| --- | --- |
| `orderedMap v` | `IntMap v`, with `v` in parentheses on the `array` condition |
| `entry v` | `Int × v`, with `v` in parentheses on the `array` condition |

## Type blocks

- **Every structure and inductive** ends with the line `  deriving DecidableEq` after its last field or constructor, so `equals` can render as `decide (a = b)`. Brands are `abbrev`s and get nothing: a subtype of `Int` and `Int` already have `DecidableEq`. `Except` gets its instance in `Semantics` (`deriving instance DecidableEq for Except`).
- **A loop record** (`<function>__loop<N>`) renders like any record, except that its `encode__mk` has no attribute (`theorem T.encode__mk ...`): only the proof of its own function folds a record literal into it, by passing `← T.encode__mk`. A tagged one would compete with every record whose fields have the same names and types.
- **`EncodeNotNull`**, added after the `field__` lemmas (or a union's `encode__` lemmas) of every record or union `T` that appears as `nullable T` in any type the module holds (a field, a parameter, a result, a `let`'s type, an `emptyMap`'s value):
  ```
  instance : EncodeNotNull T := ⟨fun r => by cases r <;> simp [T.encode__mk]⟩
  ```
  It lets the core lemma `binop_eq_null` evaluate `x === null` on a `T` value that a `let` holds, and lets `equals` compare a `T | null`.
- **`EqualsEncode`**, added last in the block of every record or union `T` that the `type` of some `equals` in the module reaches (the operand type itself, its fields, array elements, nullable and result parts, map values, recursively). `S` is `T`'s shape as the AST schema defines it, printed as in the AST term:
  ```
  instance : EqualsEncode T S :=
    ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, T.encode__mk]⟩
  ```
  For a union, the `simp` list in both instances names every `U.encode__<constructor>` in declared order instead of `T.encode__mk`. Core gives the instances for `Int`, `Bool`, brands, lists, map entries, `Option`, `Except` and `DivisionByZero`, so a type's instance finds its fields' by instance search.

Modules with neither a nullable record or union nor an `equals` (the version 3 golden files) gain only the `deriving` lines.

## Inline forms (add rows)

| AST | Lean |
| --- | --- |
| `map xs item body` | `xs.map (fun item => body)`; `body` is an ascription position |
| `filter xs item body` | `xs.filter (fun item => body)` |
| `concat l r` | `l ++ r`, each operand wrapped as a `bin` operand |
| `length xs`, `size m` | `(xs.length : Int)`, `(m.length : Int)`, `xs` wrapped unless it is a `var` or a `field` |
| `elementAt xs i` | `elementAt xs i` |
| `slice xs s e` | `slice xs s e` |
| `range s e` | `range s e` |
| `sortBy xs item key` | `sortBy xs (fun item => key)` |
| `equals T l r` | `decide (l = r)`; the left operand is ascribed when neither is anchored, as for a comparison |
| `emptyMap v` | `IntMap.empty` |
| `get m k`, `set m k v`, `remove m k` | `IntMap.get m k`, `IntMap.set m k v`, `IntMap.remove m k` |
| `entries m` | `m` |
| `field r "key"`, `field r "value"` on an `entry` | `r.1`, `r.2` |

- Arguments of `elementAt`, `slice`, `range`, `sortBy`, `IntMap.get`, `IntMap.set` and `IntMap.remove` are wrapped as call arguments. A method's receiver (`map`, `filter`, `foldl`) is wrapped as a fold's array is.
- **Wrapping:** `map`, `filter`, `concat`, `elementAt`, `slice`, `range`, `sortBy`, `equals`, `get`, `set` and `remove` are wrapped wherever a `call` is. `length` and `size` carry their own parentheses. `emptyMap` and `entries` of a `var` are bare.
- **Anchored:** `length`, `size`, `range` and `equals` fix their type. `filter`, `concat` (either side), `slice`, `sortBy`, `elementAt`, `get`, `set`, `remove` and `entries` are anchored when their array or map is; `map` when its body is. `emptyMap` is never anchored: in an ascription position it is `(IntMap.empty : IntMap v)`.
- **Loops** need no form of their own: the frontend writes them as `let` and `fold` (AST schema, Loops), which render by the existing rules. A record literal of a loop record in a fold's `init` or `body` is not anchored, so it is ascribed: `({ purchases__loop1 := purchases, refunds__loop1 := refunds } : kindTotals__loop1)`.

## AST term (add rows)

| AST | Term |
| --- | --- |
| `map`, `filter`, `sortBy` | `.map xs "item" b`, `.filter xs "item" b`, `.sortBy xs "item" k` |
| `concat` | `.concat l r` |
| `length`, `size` | `.length xs` |
| `elementAt` | `.elementAt xs i` |
| `slice` | `.slice xs s e` |
| `range` | `.range s e` |
| `equals` | `.equals S l r`, `S` the shape (below) |
| `emptyMap` | `.emptyMap` |
| `get`, `set`, `remove` | `.mapGet m k`, `.mapSet m k v`, `.mapRemove m k` |
| `entries` | the term of its map |

A shape prints as `.scalar`, `.record [("f", S), …]`, `.array S`, `.nullable S` or `.union "tag" [(.str "v", [("f", S), …]), …]` (a boolean tag is `.bool true`); a shape argument of `.array`, `.nullable` or `.equals` is in parentheses unless it is `.scalar`, and shapes inside lists are not.

## Equivalence file (add to the list after "Case-splits first")

- **Loop records.** A function with a loop over several accumulators passes `← <function>__loop<N>.encode__mk` for each of its loops, in loop order, after the callee theorems and skip lemmas.
- **`emptyMap`.** A function whose body contains `emptyMap` with value type `v` passes `Semantics.encode_emptyMap (V := v)` last. `eval` gives `.array []` with no type, and this names it; a function with `emptyMap` at two different value types cannot be proven by the tactic.
