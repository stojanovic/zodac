# How `translate` renders Lean

`lean/Golden/Purchase.lean` and `lean/Golden/Purchase/Equiv.lean` are the agreed target shape: rendering `lean/Golden/Purchase.ast.json` as module `Golden.Purchase` must reproduce both files exactly, byte for byte. Where this text and those files disagree, the files win.

Notation: `M` is the module name (`Golden.Purchase`), `P` is `M` with `.` replaced by `/` (`Golden/Purchase`). Every file ends with a single newline. Declarations are separated by exactly one blank line.

## Types

| AST type | Lean |
| --- | --- |
| `int` | `Int` |
| `record T` | `T` |
| `array t` | `List t`, with `t` in parentheses when it is itself an array: `List (List Int)` |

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

@[translation_simp] theorem T.encode_mk (f1 : t1) (fn : tn) :
    encode (T.mk f1 fn) = .record [("f1", encode f1), ("fn", encode fn)] := rfl

@[translation_simp] theorem T.field_f1 (r : T) : getField (encode r) "f1" = .ok (encode r.f1) := rfl
```

with one `field_` lemma per field, in field order.

Definition of `f` with parameters `p1 : t1 ... pn : tn` and result `t`:

```
def f (p1 : t1) (pn : tn) : t :=
  <body in statement position, indent 2>
```

A function with no parameters renders `def f : t :=`.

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

Statement position is a definition body, the body of a `let` in statement position, and an `if` branch in statement position.

- `let x v b` → `let x := <v inline>`, a newline, then `b` in statement position at the same indent.
- `if c t e` → `if <c inline> then`, newline, `t` at indent + 2, newline, then:
  - if `e` is an `if`: `else if <cond> then` on one line, continuing the same chain;
  - otherwise `else`, newline, `e` at indent + 2.
- anything else → the inline form on one line.

Inline forms:

| AST | Lean |
| --- | --- |
| `int n` | `n`; a negative `n` renders `(-k)` |
| `var x` | `x` |
| `bin` | `l + r`, `l - r`, `l * r` |
| `cmp` | `l < r`, `l ≤ r`, `l > r`, `l ≥ r`, `l = r`, `l ≠ r` |
| `if c t e` | `(if c then t else e)` |
| `let x v b` | `(let x := v; b)` |
| `record` | `{ f1 := e1, f2 := e2 }` |
| `field r n` | `r.n` |
| `call f args` | `f a1 a2`; with no arguments, `f` |
| `fold xs init acc item body` | `xs.foldl (fun acc item => body) init` |

Parentheses: an operand of `bin` or `cmp`, a call argument, a field's record, a fold's array and a fold's `init` are wrapped in `( )` unless they are an `int` with a non-negative value, a `var`, a `field`, or a `record`. A fold's `body` and a record field's value are never wrapped. Inline `if` and `let` carry their own parentheses.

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

List elements and record field values are not parenthesized; they are separated by `, `.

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

**Skip lemmas** (added after the plan 1a review). A call from `f` to an earlier `g` passes through the call table of every function `h` defined after `g` and before `f`. For each such `h`, `translation_equiv` for `f` also gets `table_h_skip`, after the callee theorems, in source order, without repeats. Each `h` that any call passes gets this lemma once, directly after `h_correct` (where `prev` is `noCalls` for the first function and `table_<previous function>` otherwise):

```
theorem table_h_skip (fn : String) (args : List Value) (other : (fn == "h") = false) :
    table_h fn args = prev fn args := by
  simp [table_h, extend, h_ast, other]
```

A module whose calls all reach the immediately preceding function, like the golden example, has no skip lemmas.
