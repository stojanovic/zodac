# How `translate` renders Lean

`lean/Golden/Purchase.lean` and `lean/Golden/Purchase/Equiv.lean` are the agreed target shape: rendering `lean/Golden/Purchase.ast.json` as module `Golden.Purchase` must reproduce both files exactly, byte for byte. `lean/Golden/Decision.lean` and `lean/Golden/Decision/Equiv.lean` do the same for `lean/Golden/Decision.ast.json` as module `Golden.Decision`, and hold an instance of every version 3 rule. Where this text and those files disagree, the files win.

Notation: `M` is the module name (`Golden.Purchase`), `P` is `M` with `.` replaced by `/` (`Golden/Purchase`). Every file ends with a single newline. Declarations are separated by exactly one blank line.

## Types

| AST type | Lean |
| --- | --- |
| `int` | `Int` |
| `bool` | `Bool` |
| `record T`, `union U`, `brand B` | `T`, `U`, `B` |
| `array t` | `List t`, with `t` in parentheses when it is an `array`, a `nullable` or a `result`: `List (List Int)` |
| `nullable t` | `Option t`, with `t` in parentheses on the same condition |
| `result v e` | `Except e v`, with each in parentheses on the same condition |
| `library NonZero`, `library DivisionByZero` | `NonZero`, `DivisionByZero` (from `Semantics`) |

A `literal` type has no Lean form outside a union's tag field.

**A node no well-typed AST contains** (a `literal` type elsewhere, a `str` outside a tag, a checked brand's `cast` outside its constructor, a union literal whose keys are not its variant's fields in order, a `match` on a name that is not a union) renders `(no Lean form for this AST node)`. `for` is a keyword, so that text never parses: the generated module fails to build rather than state something else.

## Definitions file: `<out>/P.lean`

```
-- Generated from P.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace M

open Semantics

<for each type, in order: the type block>
<for each function, in order: the definition>
<for each function, in order: the AST constant, then the call table>
end M
```

Type block for `T` with fields `f1 : t1 ... fn : tn` (each line below is one declaration, separated by blank lines):

```
structure T where
  f1 : t1
  fn : tn

instance : Encode T := ⟨fun r => .record [("f1", encode r.f1), ("fn", encode r.fn)]⟩

@[translation_simp ←] theorem T.encode_mk (f1 : t1) (fn : tn) :
    encode (T.mk f1 fn) = .record [("f1", encode f1), ("fn", encode fn)] := rfl

@[translation_simp] theorem T.field_f1 (r : T) : getField (encode r) "f1" = .ok (encode r.f1) := rfl
```

with one `field_` lemma per field, in field order. `encode_mk` is tagged `←` so `simp` folds a record literal back into `encode (T.mk ...)`: values stay in encode form, so a fold over a record-literal `init` can be rewritten with `foldlM_encode`.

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

Definition of `f` with parameters `p1 : t1 ... pn : tn` and result `t`:

```
@[translation_def] def f (p1 : t1) (pn : tn) : t :=
  <body in statement position, indent 2>
```

A function with no parameters renders `@[translation_def] def f : t :=`. The attribute (version 2, registered in `Semantics/Attr.lean`) goes on the translated definition only, never on `f_ast`, `table_f` or an encoder: a property proof unfolds the program with `simp only [translation_def]`, so a refactor that extracts a helper leaves the proof valid.

AST constant and call table, where `prev` is `noCalls` for the first function and `table_<previous function>` otherwise:

```
def f_ast : FunDecl where
  name := "f"
  params := ["p1", "pn"]
  body := <AST term>

def table_f : Calls := extend prev f_ast
```

`params := []` when there are none.

## Bodies

Statement position is a definition body, the body of a `let` in statement position, an `if` branch in statement position, and a match arm's body when it goes on its own line (below).

- `let x T v b` → `let x : T := <v inline>` (T rendered by the Types table), a newline, then `b` in statement position at the same indent.
- `if c t e` → `if <c inline> then`, newline, `t` at indent + 2, newline, then:
  - if `e` is an `if` other than a checked brand's constructor: `else if <cond> then` on one line, continuing the same chain;
  - otherwise `else`, newline, `e` at indent + 2.
- **A checked brand's constructor:** a body `if c (cast B p) null`, where `B` is checked (a checked brand or `NonZero`), renders as below. The proof is named `h`, or `h_` when `h` is already a name in scope.
  ```
  if h : <c inline> then
    some ⟨p, h⟩
  else
    none
  ```
- **`ifNull (var x) t e`:** `match x with`, then `| none => <t>` and `| some x => <e>`. Inside `<e>`, `x` has the non-null type.
- **`match on U arms default`:** `match on with`, then one arm per variant of `U` in the union's declared order.
  - Each arm reads `| .v a1 a2 => <body>`. Its body is the arm with tag `v`, or the default.
  - Each non-tag field is bound by its own name when the body reads that field of `on`, and `_` otherwise.
  - Inside the body, `on.f` renders as `f`. When `f` is already a name in scope (a variable, a function or a type), the binder is `on_f`.
- **`matchResult on o e`:** `match on with`, then `| .ok value => <o>` and `| .error error => <e>`. Inside, `on.value` renders as `value` and `on.error` as `error`; a binder the body does not use is `_`, and a taken name becomes `on_value` / `on_error` as for `match`.
- **`divide`:** as the inline form, but split like `if`: `if <r> = 0 then`, `.error .divisionByZero` at indent + 2, `else`, `.ok (<l>.tdiv <r>)` at indent + 2.
- **An arm's body:**
  - when it is a `let`, `if`, `match`, `ifNull`, `matchResult` or `divide`, it goes on the next line at the arm's indent + 2, in statement position;
  - otherwise it follows `=> ` on the same line, inline.
  - Arms sit at the indent of `match`.
- anything else → the inline form on one line.

Inline forms:

| AST | Lean |
| --- | --- |
| `int n` | `n`; a negative `n` renders `(-k)` |
| `var x` | `x` |
| `bin` | `l + r`, `l - r`, `l * r` |
| `cmp` | `l < r`, `l ≤ r`, `l > r`, `l ≥ r`, `l = r`, `l ≠ r` |
| `if c t e` | `(if c then t else e)` |
| `let x T v b` | `(let x : T := v; b)` |
| `record T` | `{ f1 := e1, f2 := e2 }`, or `({ f1 := e1, f2 := e2 } : T)` where Lean cannot infer the type (below) |
| `field r n` | `r.n` |
| `call f args` | `f a1 a2`; with no arguments, `f` |
| `fold xs init acc item body` | `xs.foldl (fun acc item => body) init` |
| `bool b` | `true` / `false` |
| `null` | `none` |
| `and`, `or`, `not` | `l && r`, `l \|\| r`, `!a` (operands wrapped as for `bin`, except a `not` operand of `and` or `or`) |
| `bin div l r`, `bin mod l r` | `l.tdiv r`, `l.tmod r`, with `l` wrapped unless it is a `var` or a `field`, and ascribed if it is not anchored: `(7 : Int).tdiv k.val` |
| `cmp eq`, `cmp ne` on `bool`s | `l = r`, `l ≠ r` |
| `record` of union type, tag `v` | `.v a1 a2` (non-tag field values in the variant's order, each wrapped as a call argument). In a position Lean gives no expected type (the ascription positions), `U.v a1 a2` |
| `ok v`, `err e` | `.ok v`, `.error e`, the argument wrapped as a call argument. A record literal is never wrapped |
| `coalesce v f` | `v.getD f`, `v` wrapped unless it is a `var` or a `field`, `f` wrapped as a call argument |
| `cast B v` for an unchecked brand | `v` |
| `divide op l r` | `(if r = 0 then .error .divisionByZero else .ok (l.tdiv r))`, with `.tmod` for `mod` |
| a checked brand's constructor | `(if h : <c> then some ⟨p, h⟩ else none)`, used for `nonZero` anywhere |
| `match`, `ifNull`, `matchResult` | the statement form on one line, in parentheses: `(match x with \| none => 0 \| some x => x)` |

Parentheses: an operand of `bin` or `cmp`, a call argument, a field's record, a fold's array and a fold's `init` are wrapped in `( )` unless they are an `int` with a non-negative value, a `var`, a `field`, a `record`, or a union value with no fields besides its tag. A fold's `body` and a record field's value are never wrapped. Inline `if`, `let`, `match` and `divide` carry their own parentheses.

Lean's `+`, `-` and `*` associate to the left, so the left operand of one of them is not wrapped when it is itself a `bin` at the same precedence (`+` or `-` under `+` or `-`, `*` under `*`): `a + b - c`, `a * b * (b - c)`, but `(a + b) * c` and `a - (b + c)`.

**Checked brand values.** An expression whose type is a checked brand or `library NonZero` renders `<x>.val`, with `x` wrapped unless it is a `var` or a `field`, in three places:
- as an operand of `bin` or `cmp`;
- as a `divide` operand;
- passed where the expected type is `int`.

**Into `T | null`.** Where an expression of type `T` meets an expected type `nullable T` (a definition's result, an `if` or `match` branch, a typed `let`'s value, a call argument, a record field's value), it renders `some <x>`, with `x` wrapped as a call argument. An `if`, `let` or `match` passes the expected type on to its branches instead, so each branch converts on its own.

Ascription (version 2). Three positions give Lean no expected type: a field's record, a fold's `init` and a fold's `body`. A comparison is a fourth when neither of its operands is anchored, because a numeral with no expected type defaults to `Nat`; there the left operand is the one ascribed.

An expression in one of those positions is written `(<text> : T)`, where `T` is its type from the AST, unless it is **anchored**: a variable, a field read, a call or a boolean fixes its own type, and so does a `bin`, `if` or `let` with an anchored part (either operand, either branch, the body), a fold with an anchored `init`, or a `coalesce` whose value is anchored. A numeral, `null`, a record literal, a union value, `ok`, `err`, `divide` and a cast are never anchored. So `{ x := 1 }.x` becomes `({ x := 1 } : R).x`, `(if c < 0 then { x := 1 } else { x := 2 }).x` becomes `((if ...) : R).x`, a fold over `0` becomes `xs.foldl (...) (0 : Int)`, and `(1 - 2) < 0` becomes `((1 - 2) : Int) < 0`, while `after ≤ limits.autoApprove` and `xs.foldl f start` stay bare. A union value names its union instead of being ascribed: `xs.foldl (fun acc x => U.v2) (U.v1 0)`.

Everywhere else (a definition's result, an `if` branch, a typed `let`'s value, a call argument, a record field's value, an arithmetic operand) Lean knows the type, and nothing is ascribed. An ascribed text is never wrapped again.

## AST term

One line, constructor applications of `Semantics.Expr`, each argument that is itself a constructor application wrapped in parentheses:

| AST | Term |
| --- | --- |
| `int n` | `.int n`; negative `.int (-k)` |
| `var x` | `.var "x"` |
| `bin` / `cmp` | `.bin .add l r` (ops `.add .sub .mul .lt .le .gt .ge .eq .ne`) |
| `if` | `.ite c t e` |
| `let` | `.let_ "x" v b` |
| `record` | `.record [("f1", e1), ("f2", e2)]` |
| `field` | `.field r "n"` |
| `call` | `.call "f" [a1, a2]` |
| `fold` | `.foldl xs init "acc" "item" body` |
| `str s` | `.str "s"` |
| `null` | `.null` |
| `bool b` | `.bool true` / `.bool false` |
| `and`, `or` | `.and l r`, `.or l r` |
| `not` | `.not a` |
| `bin div`, `bin mod` | `.bin .div l r`, `.bin .mod l r` |

List elements and record field values are not parenthesized; they are separated by `, `.

The AST term is always printed from `Expr.erase`, so `match`, `ifNull`, `coalesce`, `cast`, `ok`, `err`, `divide` and `matchResult` never appear in it.

## Equivalence file: `<out>/P/Equiv.lean`

```
-- Generated from P.ast.json by `lake exe translate`. Do not edit.
import M

namespace M

open Semantics

<for each function, in order:>
theorem f_correct (p1 : t1) (pn : tn) :
    table_f "f" [encode p1, encode pn] = .ok (encode (f p1 pn)) := by
  translation_equiv [table_f, f_ast, f<, g_correct for each function g that f calls directly, in order of first call, without repeats>]

end M
```

With no parameters the statement is `table_f "f" [] = .ok (encode f)` and the theorem has no binders.

- **Case-splits first.** For a function with parameters whose type is a `union`, a `nullable` or a `result`, the proof case-splits each of them first, in parameter order: `cases p1 <;> cases p2 <;> translation_equiv [...]`. Generated proofs are checked by the kernel like any other, so this adds nothing to the trusted base.
- **Standard-library calls.** A call to a standard-library function is not a `call` node, so it adds no `_correct` lemma.

**Skip lemmas** (added after the plan 1a review). A call from `f` to an earlier `g` passes through the call table of every function `h` defined after `g` and before `f`. For each such `h`, `translation_equiv` for `f` also gets `table_h_skip`, after the callee theorems, in source order, without repeats. Each `h` that any call passes gets this lemma once, directly after `h_correct` (where `prev` is `noCalls` for the first function and `table_<previous function>` otherwise):

```
theorem table_h_skip (fn : String) (args : List Value) (other : (fn == "h") = false) :
    table_h fn args = prev fn args := by
  simp [table_h, extend, h_ast, other]
```

A module whose calls all reach the immediately preceding function, like the golden example, has no skip lemmas.
