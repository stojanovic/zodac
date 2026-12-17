# Render rules, version 3 additions

To be merged into `docs/render-rules.md`: each section here extends the section of the same name there. `roadmap/zodac-phase-2.decision.lean.txt` and `roadmap/zodac-phase-2.decision-equiv.lean.txt` are what these rules produce for `roadmap/zodac-phase-2.decision.ast.json`, byte for byte; every rule below has an instance there.

## Types

| AST type | Lean |
| --- | --- |
| `bool` | `Bool` |
| `union U`, `brand B` | `U`, `B` |
| `nullable t` | `Option t`, with `t` in parentheses when it is an `array`, a `nullable` or a `result` |
| `result v e` | `Except e v`, with each in parentheses on the same condition |
| `library NonZero`, `library DivisionByZero` | `NonZero`, `DivisionByZero` (from `Semantics`) |

## Definitions file: type blocks

A **checked brand** `B` with base `int`, parameter `p` and predicate `P`:

```
abbrev B := { p : Int // <P inline> }
```

An **unchecked brand**: `abbrev B := Int`.

A **union** `U` with tag field `t` and variants `v1 ... vn`. A variant's constructor is its tag value, which is a name; a boolean tag renders as `true_` / `false_`. Its arguments are its non-tag fields, in declared order:

```
inductive U where
  | v1 (f1 : t1) (f2 : t2)
  | v2

instance : Encode U := ⟨fun
  | .v1 f1 f2 => .record [<every field of v1 in declared order: the tag as ("t", .str "v1"), each other field as ("f", encode f)>]
  | .v2 => .record [("t", .str "v2")]⟩

@[translation_simp] theorem U.encode_v1 (f1 : t1) (f2 : t2) :
    encode (U.v1 f1 f2) = .record [<the same list>] := rfl

@[translation_simp] theorem U.encode_v2 :
    encode U.v2 = .record [("t", .str "v2")] := rfl
```

- A boolean tag value is written `.bool true` / `.bool false` in the record.
- **Direction:** union `encode_` lemmas are used left to right (no `←`), unlike a record's `encode_mk`.
  - The generated proof case-splits a union argument first, so `simp` must unfold each constructor to its record.
- **Order:** type blocks follow the AST's `types` order, so brands and unions sit among records in source order.

## Bodies

New inline forms:

| AST | Lean |
| --- | --- |
| `bool b` | `true` / `false` |
| `null` | `none` |
| `and`, `or`, `not` | `l && r`, `l \|\| r`, `!a` (operands wrapped as for `bin`) |
| `bin div l r`, `bin mod l r` | `l.tdiv r`, `l.tmod r`, with `l` wrapped unless it is a `var` or a `field` |
| `cmp eq`, `cmp ne` on `bool`s | `l = r`, `l ≠ r` |
| `record` of union type, tag `v` | `.v a1 a2` (non-tag field values in the variant's order, each wrapped as a call argument). In a position Lean gives no expected type (the ascription positions), `U.v a1 a2` |
| `ok v`, `err e` | `.ok v`, `.error e`, the argument wrapped as a call argument. A record literal is never wrapped |
| `coalesce v f` | `v.getD f`, `v` wrapped unless it is a `var` or a `field`, `f` wrapped as a call argument |
| `cast B v` for an unchecked brand | `v` |
| `divide op l r` | `(if r = 0 then .error .divisionByZero else .ok (l.tdiv r))`, with `.tmod` for `mod` |

**Checked brand values.** An expression whose type is a checked brand or `library NonZero` renders `<x>.val`, with `x` wrapped unless it is a `var` or a `field`, in three places:
- as an operand of `bin` or `cmp`;
- as a `divide` operand;
- passed where the expected type is `int`.

**Into `T | null`.** Where an expression of type `T` meets an expected type `nullable T` (a definition's result, an `if` or `match` branch, a typed `let`'s value, a call argument, a record field's value), it renders `some <x>`, with `x` wrapped as a call argument.

**Statement position** gains:

- **A checked brand's constructor:** a body `if c (cast B p) null`, where `B` is checked, renders as below. The same text inline is `(if h : <c> then some ⟨p, h⟩ else none)`, used for `nonZero` anywhere.
  ```
  if h : <c inline> then
    some ⟨p, h⟩
  else
    none
  ```
- **`ifNull (var x) t e`:** `match x with`, then `| none => <t>` and `| some x => <e>`.
- **`match on U arms default`:** `match on with`, then one arm per variant of `U` in the union's declared order.
  - Each arm reads `| .v a1 a2 => <body>`. Its body is the arm with tag `v`, or the default.
  - Each non-tag field is bound by its own name when the body reads that field of `on`, and `_` otherwise.
  - Inside the body, `on.f` renders as `f`. When `f` is already a name in scope, the binder is `on_f`.
- **`matchResult on o e`:** `match on with`, then `| .ok value => <o>` and `| .error error => <e>`. Inside, `on.value` renders as `value` and `on.error` as `error`; a binder the body does not use is `_`.
- **`divide`:** as the inline form, but split like `if`: `if <r> = 0 then`, `.error .divisionByZero` at indent + 2, `else`, `.ok (<l>.tdiv <r>)` at indent + 2.
- **An arm's body:**
  - when it is a `let`, `if`, `match`, `ifNull`, `matchResult` or `divide`, it goes on the next line at the arm's indent + 2, in statement position;
  - otherwise it follows `=> ` on the same line, inline.
  - Arms sit at the indent of `match`.

## AST term

New terms, each argument that is itself a constructor application in parentheses, as before:

| AST (after erase) | Term |
| --- | --- |
| `str s` | `.str "s"` |
| `null` | `.null` |
| `bool b` | `.bool true` / `.bool false` |
| `and`, `or` | `.and l r`, `.or l r` |
| `not` | `.not a` |
| `bin div`, `bin mod` | `.bin .div l r`, `.bin .mod l r` |

The AST term is always printed from `Expr.erase`, so `match`, `ifNull`, `coalesce`, `cast`, `ok`, `err`, `divide` and `matchResult` never appear in it.

## Equivalence file

- **Case-splits first.** For a function with parameters whose type is a `union`, a `nullable` or a `result`, the proof case-splits each of them first, in parameter order: `cases p1 <;> cases p2 <;> translation_equiv [...]`. Generated proofs are checked by the kernel like any other, so this adds nothing to the trusted base.
- **Standard-library calls.** A call to a standard-library function is not a `call` node, so it adds no `_correct` lemma.
