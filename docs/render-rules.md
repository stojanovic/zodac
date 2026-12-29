# How `translate` renders Lean

`lake exe zodac-lean translate <ast.json> <M> <out>` renders a version 6 AST as two files: the definitions file `<out>/P.lean` and the equivalence file `<out>/P/Equiv.lean`. Rendering is a pure function of the decoded AST and the module name `M`; the AST's `source` never reaches the output.

The golden files are the agreed target shape. Rendering each `.ast.json` as the module named below must reproduce both files exactly, byte for byte (`lean/Translate/Tests.lean` checks it):

| AST | Module | Holds an instance of |
| --- | --- | --- |
| `lean/Golden/Purchase.ast.json` | `Golden.Purchase` | the version 2 rules |
| `lean/Golden/Decision.ast.json` | `Golden.Decision` | every version 3 rule |
| `lean/Golden/Ledger.ast.json` | `Golden.Ledger` | every version 4 rule |
| `lean/Golden/CreditWallet/{Money,Rules,Wallet,Cycles}.ast.json` | `Golden.CreditWallet.{Money,Rules,Wallet,Cycles}` | the version 5 rules: imports, generics, function values, lifted lambdas, record updates, array literals, `every`, `min` and `max`, and the three recursion kinds |
| `lean/Acceptance/TextValues.ast.json` | `Acceptance.TextValues` | the version 6 rules: text ids, fixed text and quoted names (`lean/Acceptance/Tests.lean` checks it) |
| `lean/Acceptance/OrdinaryComparisons.ast.json` | `Acceptance.OrdinaryComparisons` | variants that are left, comparisons with a `T \| null`, fields that are tokens, literal divisors (checked there too) |

Where this text and those files disagree, the files win.

Notation: `M` is the module name (`Golden.CreditWallet.Wallet`), `P` is `M` with `.` replaced by `/` (`Golden/CreditWallet/Wallet`). Every file ends with a single newline. Declarations are separated by exactly one blank line.

## Generated names

Source names match `^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$`, so they never contain `__`. Every name the translator or the frontend writes beyond the source's own contains `__`, so the two cannot clash. Every public `Semantics` name (the list `open Semantics` makes visible) and every `@zodacjs/stdlib` export is reserved for source names, whether imported or not (S116).

A **tag or a fixed value** can be any text apart from those of S139. As a component of a Lean name it is written as it is when it is a letter followed by letters, digits and `_`, and no token of Lean's; otherwise in quotes: `.open` is `.«open»`, and `U.encode__in-progress` is `U.«encode__in-progress»`. The quotes are no part of the name. Every string in a term is escaped as a Lean string.

A **field** that is a token of Lean's is quoted in the same way wherever it stands as a field: `«until» : Int`, `r.«until»`, `{ r with «until» := n }`. No other source name can be a token.

| Name | Where |
| --- | --- |
| `f__ast` | a function's AST constant |
| `f__limit` | the call of `f` under `limit table`, proven by the tactic |
| `f__correct` | a function's equivalence theorem, the statement the checker reads |
| `f__within` | the theorem of a function with a function-typed parameter, over every table extending the module's |
| `f__returns`, `f__applies` | the value a function returns when it returns a function, and how that value applies |
| `f__imported` | an imported function's `__limit`, restated at the importing module's table |
| `table__extends__X` | the proof that the module's table extends import `X`'s, `X` the import's last name component |
| `T.encode__mk` | a record's fold-back lemma |
| `T.field__x` | a record's field lemma, one per field `x` |
| `U.encode__v` | a union's lemma for constructor `v` (so `U.encode__true__` for a boolean tag) |
| `C.text__v`, `C.encode__v` | the text of a choice's value `v` as a constant, and the lemma that folds it back into the value |
| `U.encode__` | a recursive union's encoder |
| `choice__read`, `includes__item`, `includes__value` | fixed text bound before it is compared, and the item and the bound value of an `includes` (the frontend writes them) |
| `<function>__loop<N>`, its fields `<a>__loop<N>`, the state `loop<N>__state` | a loop with several accumulators (the frontend writes them) |
| `<parent>__lambda<N>` | a lifted lambda (the frontend writes it) |
| `callback__<N>`, `item__<N>`, `acc__<N>`, `update__<N>` | a callback bound once, its binders, and a spread source bound once (the frontend writes them) |
| `union__read`, `nullable__read`, `left__read`, `right__read` | a union or a value that may be null, bound before it is tested or compared (the frontend writes them) |
| `<x>__<f>` | a match arm's binder for field `f` of `x` (or `head` and `tail` of an `uncons`) when `f` is taken, a token, or the name of a local that would hide it |
| `on__value`, `on__error` | `matchResult` binders when `value` or `error` is taken |
| `h__` | a checked brand constructor's proof when `h` is taken |
| `true__`, `false__` | the constructors of a variant with a boolean tag |
| `x__<i>` | an argument name in a statement about a function value when `x` is a parameter's name |

The statement checker looks up `f__ast` and `f__correct` (`StatementCheck/Check.lean`). Generated instances are anonymous. The attributes `translation_simp`, `translation_def` and `equals_simp` and the `Semantics` lemma names are not generated per module and keep their names.

The statements of a function with a function-typed parameter `p` also bind `pv` (the function value), `hp` (the hypothesis that `pv` applies as `p`), `t` and `ht` (the extending table and its proof). An added name that a parameter or an earlier added one already has gets a number: `pv__0`.

## Types

| AST type | Lean |
| --- | --- |
| `int` | `Int` |
| `bool` | `Bool` |
| `text` | `String` |
| `record T`, `union U`, `brand B`, `choice C` | `T`, `U`, `B`, `C` |
| `record T` / `union U` with `args` | `T a1 a2`: `Pair Int Spend` |
| `typeVar T` | `T`, bound as `{T : Type}` |
| `function [a, b] r` | `a → b → r`, with a parameter that is itself a function type in parentheses: `(T → Int) → T → Bool` |
| `uncons t` | `Uncons t` (from `Semantics`) |
| `array t` | `List t` |
| `nullable t` | `Option t` |
| `result v e` | `Except e v` |
| `library NonZero`, `library DivisionByZero` | `NonZero`, `DivisionByZero` (from `Semantics`) |
| `orderedMap v` | `IntMap v` |
| `entry v` | `Int × v` |

A type argument (of `List`, `Option`, `Except`, `IntMap`, `Uncons`, `Int ×` or a generic application) is in parentheses when it is an `array`, a `nullable`, a `result`, an `orderedMap`, an `entry`, a `function`, an `uncons` or an application: `List (List Int)`, `List (Int → Int)`, `Option (Uncons T)`.

A `literal` type has no Lean form outside a union's tag field, and a `function` type with no parameters has none at all.

**A node no well-typed AST contains** (a `literal` type elsewhere, a function type with no parameters, a `str` that is neither a tag nor a value of a choice, a checked brand's `cast` outside its constructor, a union literal whose keys are not its variant's fields in order, a `match` on a name that is neither a union nor a choice, a field of an `entry` other than `key` and `value`, a generic type declaration) renders `(no Lean form for this AST node)`. `for` is a keyword, so that text never parses: the generated module fails to build rather than state something else.

## Definitions file: `<out>/P.lean`

```
-- Generated from P.ast.json by `zodac compile`. Do not edit.
import Semantics
import <each used import>

namespace M

open Semantics
open <each used import>

<for each type, in order: the type block>
<for each function, in order: the definition>
<for each function, in order: the AST constant>
<the call table>
end M
```

**Used imports.** The AST lists every module of the import closure, in dependency order. The file imports and opens, in that order, each import the module names a type or a function of (in a declaration, a signature, a call, a closure, a record literal, an update, a cast, a `match`, a `let`'s type, an `emptyMap` or an `equals`), and the last import, whose table the module's table extends. An import only reached through another one is not repeated: `Golden.CreditWallet.Cycles` imports `Golden.CreditWallet.Wallet` alone.

**Call table.** Last in the file, after the AST constants:

```
/-- Every function of this module. -/
def table : Table := [f__ast, g__ast]
```

for a module without imports, and `def table : Table := L.table ++ [f__ast, g__ast]` for one whose last import is `L`. A module without functions still has one (`[]`, or the last import's table), so a module importing it can extend it.

The last import's table holds the functions of everything `L` imports. An import it does not hold is marked `joined` in the AST, and its table comes between, in import order: `def table : Table := L.table ++ (X.table ++ [f__ast, g__ast])`. A function that `X` shares with `L`, because both import the same module, is then listed twice with the same body, and a lookup finds the first.

### Type blocks

A record `T` with fields `f1 : t1 ... fn : tn` (each line below is one declaration, separated by blank lines):

```
structure T where
  f1 : t1
  fn : tn
  deriving DecidableEq

instance : Encode T := ⟨fun r => .record [("f1", encode r.f1), ("fn", encode r.fn)]⟩

@[translation_simp ←] theorem T.encode__mk (f1 : t1) (fn : tn) :
    encode (T.mk f1 fn) = .record [("f1", encode f1), ("fn", encode fn)] := rfl

@[translation_simp] theorem T.field__f1 (r : T) : getField (encode r) "f1" = .ok (encode r.f1) := rfl
```

with one `field__` lemma per field, in field order. `encode__mk` is tagged `←` so `simp` folds a record literal back into `encode (T.mk ...)`: values stay in encode form, so a fold over a record-literal `init` can be rewritten with `foldlM_encode`.

A **checked brand** `B` with base `int`, parameter `p` and predicate `P`: `abbrev B := { p : Int // <P as a proposition> }`. An **unchecked brand**: `abbrev B := Int`, or `abbrev B := String` over text.

**As a proposition**, `and`, `or` and `not` render as `∧`, `∨` and `¬`, with their operands in `( )` except a `not` under `and` or `or`, and a comparison renders as it does inline: `(n = 0) ∨ ((n ≥ 10) ∧ (n ≠ 13))`. The statement checker builds the predicate of the subtype in this form, and `&&` would give Lean another one.

A **union** `U` with tag field `t` and variants `v1 ... vn`. A variant's constructor is its tag value; a boolean tag renders as `true__` / `false__`. Its arguments are its non-tag fields, in declared order:

```
inductive U where
  | v1 (f1 : t1) (f2 : t2)
  | v2
  deriving DecidableEq

instance : Encode U := ⟨fun
  | .v1 f1 f2 => .record [<every field of v1 in declared order: the tag as ("t", .str "v1"), each other field as ("f", encode f)>]
  | .v2 => .record [("t", .str "v2")]⟩

@[translation_simp] theorem U.encode__v1 (f1 : t1) (f2 : t2) :
    encode (U.v1 f1 f2) = .record [<the same list>] := rfl

@[translation_simp] theorem U.encode__v2 :
    encode U.v2 = .record [("t", .str "v2")] := rfl
```

A **recursive union** (a variant's field names the union itself) cannot encode through its own instance, so its encoder is a named recursive definition, and the instance follows it. A field of type `U` encodes as `U.encode__ f` in the definition and as `encode f` in the lemmas:

```
def U.encode__ : U → Value
  | .v1 f1 inner => .record [("t", .str "v1"), ("f1", encode f1), ("inner", U.encode__ inner)]

instance : Encode U := ⟨U.encode__⟩
```

A union that holds itself only through an array or a nullable has no rendering that builds.

A **choice** `C` with values `open` and `in-progress`:

```
inductive C where
  | «open»
  | «in-progress»
  deriving DecidableEq

instance : Encode C := ⟨fun
  | .«open» => .str "open"
  | .«in-progress» => .str "in-progress"⟩

def C.text__open : String := "open"

@[translation_simp] theorem C.encode__open : Value.str C.text__open = encode C.«open» := rfl

(the same two for every value)

instance : EncodeNotNull C := ⟨fun a => by cases a <;> nofun⟩

instance : EqualsEncode C .scalar :=
  .ofValues [.«open», .«in-progress»] fun a => by cases a <;> exact ⟨rfl, rfl⟩
```

- **`f__ast` names a choice's values by their constants:** `.str C.text__open`, in a value and in a `match`. Two choices can share a text, and a union's tag can too, so the text alone does not say which value `eval` returned. The constant is that text to the kernel, which is how the statement checker compares `f__ast` with the frontend's AST.
- **A constructor of a union or a choice is `protected`** when it equals a name the generated text uses: `encode`, `rfl`, `Value`, a Lean or library type, or a type of the module or its imports. A theorem named `C.encode__v` reads every name inside `C` first.

- A boolean tag value is written `.bool true` / `.bool false` in the record.
- **Direction:** union `encode__` lemmas are used left to right (no `←`), unlike a record's `encode__mk`.
- **Order:** type blocks follow the AST's `types` order, so brands and unions sit among records in source order. Imported types are declared by their own module and are not repeated.
- **Every structure and inductive** ends with `  deriving DecidableEq`, so `equals` can render as `Decidable.decide (a = b)`.
- **A loop record** (`<function>__loop<N>`, where `<function>` is a function of the module and `N` is digits) renders like any record, except that its `encode__mk` has no attribute: only the proof of its own function folds a record literal into it, by passing `← T.encode__mk`.
- **`EncodeNotNull`**, added after the `field__` lemmas (or a union's `encode__` lemmas) of every record or union `T` that appears as `nullable T` in any type the module holds (a field, a parameter, a result, a `let`'s type, an `emptyMap`'s value), at any depth: `instance : EncodeNotNull T := ⟨fun r => by cases r <;> simp [T.encode__mk]⟩`.
- **`EqualsEncode`**, added last in the block of every record or union `T` that the `type` of some `equals` in the module reaches. `S` is `T`'s shape as the AST schema defines it, printed as in the AST term:
  ```
  instance : EqualsEncode T S :=
    ⟨fun a b => by cases a <;> cases b <;> simp [equals_simp, T.encode__mk]⟩
  ```
  For a union, the `simp` list in both instances names every `U.encode__<constructor>` in declared order instead of `T.encode__mk`.

### Definitions

Definition of `f` with type parameters `T1 ... Tk`, parameters `p1 : t1 ... pn : tn` and result `t`:

```
@[translation_def] def f {T1 : Type} {Tk : Type} (p1 : t1) (pn : tn) : t :=
  <body in statement position, indent 2>
```

A function with no parameters renders `@[translation_def] def f : t :=`. The attribute goes on the translated definition only, never on `f__ast`, the table or an encoder: a property proof unfolds the program with `simp only [translation_def]`, so a refactor that extracts a helper leaves the proof valid.

**Recursion.** A function that calls itself carries the AST's `recursion`, which the frontend has checked:

- `union` and `uncons`: Lean's structural recursion accepts the definition as it is. An `uncons` recursion's body is the list `match` below, so the recursive call is on the pattern's tail.
- `countdown` on parameter `n`: the definition ends with two lines at indent 0, so Lean checks the well-founded recursion. `omega` uses the guard `n ≤ c` that the frontend requires before the self call:
  ```
  termination_by n.toNat
  decreasing_by omega
  ```

**Lifted lambdas** are listed before their parent and render as ordinary definitions, their captures first, then their own parameters. Where the parent uses one (a `closure` of it), it renders inline as `fun` with the lambda's own parameters and body, so the parent reads as the source does:

```
@[translation_def] def onOrBefore__lambda1 (lastDay : Int) (s : Spend) : Bool :=
  countsAgainstCarry s lastDay

@[translation_def] def onOrBefore (lastDay : Int) : Spend → Bool :=
  fun s => countsAgainstCarry s lastDay
```

### AST constant

```
def f__ast : FunDecl where
  name := "f"
  params := ["p1", "pn"]
  body := <AST term>
```

`params := []` when there are none.

## Bodies

Statement position is a definition body, the body of a `let` in statement position, an `if` branch in statement position, and a match arm's body when it goes on its own line (below).

- `let x T v b` → `let x : T := <v inline>`, a newline, then `b` in statement position at the same indent.
- `if c t e` → `if <c inline> then`, newline, `t` at indent + 2, newline, then:
  - if `e` is an `if` other than a checked brand's constructor: `else if <cond> then` on one line, continuing the same chain;
  - otherwise `else`, newline, `e` at indent + 2.
- **A checked brand's constructor:** a body `if c (cast B p) null`, where `B` is checked (a checked brand or `NonZero`), renders as below. The proof is named `h`, or `h__` when `h` is already a name in scope.
  ```
  if h : <c as a proposition> then
    some ⟨p, h⟩
  else
    none
  ```
- **`ifNull (var x) t e`:** `match x with`, then `| none => <t>` and `| some x => <e>`. Inside `<e>`, `x` has the non-null type.
- **`uncons`:** `let next (nullable (uncons t)) (uncons xs) (ifNull (var next) e c)` renders as a `match` on the array itself, so a recursion on `xs` is structural:
  ```
  match xs with
  | [] => <e>
  | head :: tail => <c>
  ```
  Inside `<c>`, `next.head` renders as `head` and `next.tail` as `tail`; a part `<c>` does not read is `_`, and a taken name becomes `next__head` / `next__tail`. Any other `uncons` renders `uncons xs`, and its `head` and `tail` are the fields of `Semantics.Uncons`.
- **`match on U arms default`:** `match on with`, then one arm per variant of `U` in the union's declared order.
  - Each arm reads `| .v a1 a2 => <body>`. Its body is the arm with tag `v`, or the default.
  - Each non-tag field is bound by its own name when the body reads that field of `on`, and `_` otherwise. A read inside a callback whose accumulator or item is named `on` does not count.
  - Inside the body, `on.f` renders as `f`. When `f` is already a name in scope (a variable, a function or a type, the imports' included), a token, or bound inside the body where the field is read, the binder is `on__f`.
  - A `match` on `on` inside an arm of another one, where some arm reads a field its variant does not have, renders as the body of the arm that applies: the frontend allows such a read once an outer test has ruled the variant out. Any other nested `match` renders in full.
- **`match on C arms default`, with `C` a choice:** the arms in the declared order of their values, `| .v => <body>`, then `| _ => <default>` when there is a default. The default is written once, so a chain of comparisons does not repeat what follows it for every value.
- **`matchResult on o e`:** `match on with`, then `| .ok value => <o>` and `| .error error => <e>`, with binders as for `match`.
- **`divide`:** as the inline form, but split like `if`: `if <r> = 0 then`, `.error .divisionByZero` at indent + 2, `else`, `.ok (<l>.tdiv <r>)` at indent + 2.
- **A `let` of a function value** (the frontend's `callback__<N>`, or any `let` whose type is a function) renders no line: each read of its name renders its value, wrapped as a call argument. Lean's definitions are pure, so evaluating the value where it is used gives what JavaScript computes once.
- **An arm's body:** when it is a `let`, `if`, `match`, `ifNull`, `matchResult` or `divide`, it goes on the next line at the arm's indent + 2, in statement position; otherwise it follows `=> ` on the same line, inline. Arms sit at the indent of `match`.
- anything else → the inline form on one line.

Inline forms:

| AST | Lean |
| --- | --- |
| `int n` | `n`; a negative `n` renders `(-k)` |
| `var x` | `x` |
| `bin` | `l + r`, `l - r`, `l * r` |
| `bin min l r`, `bin max l r` | `min l r`, `max l r`, operands wrapped as call arguments |
| `cmp` | `l < r`, `l ≤ r`, `l > r`, `l ≥ r`, `l = r`, `l ≠ r` |
| `if c t e` | `(if c then t else e)` |
| `let x T v b` | `(let x : T := v; b)` |
| `record T` | `{ f1 := e1, f2 := e2 }`, or `({ f1 := e1, f2 := e2 } : T)` where Lean cannot infer the type (below) |
| `update r T fields` | `{ r with f1 := e1, f2 := e2 }`, only the overridden fields |
| `array [a, b]` | `[a, b]`, each item expected at the array's element type |
| `field r n` | `r.n` |
| `call f args` | `f a1 a2`; with no arguments, `f` |
| `closure g []` of a named function | `g` |
| `closure g caps` of a lifted lambda | `fun y1 y2 => <the lambda's body>`, its own parameters bound |
| `apply fn args` | `fn a1 a2` |
| `fold xs init acc item body` | `xs.foldl (fun acc item => body) init` |
| `bool b` | `true` / `false` |
| `null` | `none` |
| `and`, `or`, `not` | `l && r`, `l \|\| r`, `!a` (operands wrapped as for `bin`, except a `not` operand of `and` or `or`) |
| `bin div l r`, `bin mod l r` | `l.tdiv r`, `l.tmod r`, with `l` wrapped unless it is a `var` or a `field`, and ascribed if it is not anchored: `(7 : Int).tdiv k.val` |
| `record` of union type, tag `v` | `.v a1 a2` (non-tag field values in the variant's order, each wrapped as a call argument). In a position Lean gives no expected type, `U.v a1 a2` |
| `ok v`, `err e` | `.ok v`, `.error e`, the argument wrapped as a call argument |
| `coalesce v f` | `v.getD f`, `v` wrapped unless it is a `var` or a `field`, `f` wrapped as a call argument. Where `v` holds a checked value and `f` is a plain number, `(v.map (·.val)).getD f` |
| `cast B v` for an unchecked brand | `v` |
| `divide op l r` | `(if r = 0 then .error .divisionByZero else .ok (l.tdiv r))`, with `.tmod` for `mod` |
| a checked brand's constructor | `(if h : <c as a proposition> then some ⟨p, h⟩ else none)`, used for `nonZero` anywhere |
| `match`, `ifNull`, `matchResult`, the `uncons` match | the statement form on one line, in parentheses: `(match x with \| none => 0 \| some x => x)` |
| `map xs item body` | `xs.map (fun item => body)`; `body` is an ascription position |
| `filter xs item body` | `xs.filter (fun item => body)` |
| `every xs item body`, `some xs item body` | `xs.all (fun item => body)`, `xs.any (fun item => body)` |
| `concat l r` | `l ++ r`, each operand wrapped as a call argument: `i.spends ++ [s]` |
| `length xs`, `size m` | `(xs.length : Int)`, `(m.length : Int)`, `xs` wrapped unless it is a `var` or a `field` |
| `elementAt xs i`, `slice xs s e`, `range s e` | `elementAt xs i`, `slice xs s e`, `range s e` |
| `sortBy xs item key` | `sortBy xs (fun item => key)`; a checked `key` reads `.val` |
| `uncons xs` | `uncons xs` |
| `equals T l r` | `Decidable.decide (l = r)`; the left operand is ascribed with `T` when neither is anchored |
| `emptyMap v` | `IntMap.empty` |
| `get m k`, `set m k v`, `remove m k` | `IntMap.get m k`, `IntMap.set m k v`, `IntMap.remove m k` |
| `entries m` | `m` |
| `field r "key"`, `field r "value"` on an `entry` | `r.1`, `r.2` |

- **A callback with an inline `match` or `let` as an operand of `&&`, `||` or `!`** has typed binders, `fun (total : Int) (hold : Hold) => …`. Lean puts such a `match` off, and would take the numbers after it for `Nat`. So does a callback of a `map` or a fold that builds a record with a comparison with a number in it, `(n) => ({ hit: n < 5n })`, as Lean puts off a record whose type it does not know.
- **A `map` whose body is a `T | null`** expects that type of its body, so a `T` in a branch becomes `some`: `days.map (fun day => ((if day < 5 then none else some 2) : Option Int))`.
- **Items written beside a list** are ascribed with the list's type when one of them is a comparison, which Lean would read as a `Prop`: `flags ++ ([n < 5] : List Bool)`. Where nothing expects the whole list, as in `length([...steps, { kind: 'late' }])`, they are ascribed unless each one is anchored.
- **A `map` whose body is a comparison** has typed binders and an ascribed body where nothing expects the list it gives, or where it is joined to another one: `(days.map (fun (day : Int) => (day < most : Bool))) ++ ([most < 1] : List Bool)`.
- **A field that every variant of a union has**, read where no `match` has taken the union apart, is a `match` with one arm per variant: `(match stock with | .grams value => value | .pieces value => value)`. A callback that holds one has typed binders, and the left side of a comparison with one is ascribed.
- **A callback that only applies a function value** to its own binders, in order (`apply (var callback__1) [var item__1]`, the frontend's form for a callback that is not an inline arrow), is passed as that value: `spends.filter (onOrBefore lastDay)`, `xs.foldl step init`. This holds for `fold`, `map`, `filter`, `every`, `some` and `sortBy`.
- Arguments of `elementAt`, `slice`, `range`, `sortBy`, `uncons`, `IntMap.get`, `IntMap.set` and `IntMap.remove` are wrapped as call arguments; an index, a bound and a key are expected as `Int`, and `set`'s value as the map's value type. An `apply`'s arguments are expected at the function type's parameter types. A method's receiver (`map`, `filter`, `foldl`, `all`, `any`) is wrapped as a fold's array is.
- **`equals` operands** are expected at the compared type `T`, so a `T` side of a `T | null` comparison becomes `some`. A side that is a `bin`, `and`, `or` or `not` is wrapped in `( )`; any other side, a call included, is bare.
- **Wrapping:** `map`, `filter`, `every`, `some`, `concat`, `elementAt`, `slice`, `range`, `sortBy`, `uncons`, `apply`, `equals`, `get`, `set` and `remove` are wrapped wherever a `call` is. So is a `closure` that renders as `fun` or with captures; a named function's `closure` is bare. `length` and `size` carry their own parentheses. `update` and `array` are bare.
- **Anchored:** a `var`, `field`, `call`, `apply`, boolean, `every` and `some` fix their type, and so do `length`, `size`, `range` and `equals`. `filter`, `concat` (either side), `slice`, `sortBy`, `elementAt`, `get`, `set`, `remove` and `entries` are anchored when their array or map is; `map` when its body is. `emptyMap` is never anchored.
- **Loops** need no form of their own: the frontend writes them as `let` and `fold`, which render by the rules above.

Parentheses: an operand of `bin` or `cmp`, a call argument, a field's record, a fold's array and a fold's `init` are wrapped in `( )` unless they are an `int` with a non-negative value, a `var`, a `field`, a `record`, an `update`, an `array`, or a union value with no fields besides its tag. A fold's `body` and a record field's value are never wrapped. Inline `if`, `let`, `match` and `divide` carry their own parentheses.

Lean's `+`, `-` and `*` associate to the left, so the left operand of one of them is not wrapped when it is itself a `bin` at the same precedence: `a + b - c`, `a * b * (b - c)`, but `(a + b) * c` and `a - (b + c)`.

**Checked brand values.** An expression whose type is a checked brand or `library NonZero` renders `<x>.val`, with `x` wrapped unless it is a `var` or a `field`, as an operand of `bin` or `cmp`, as a `divide` operand, and passed where the expected type is `int`.

**Into `T | null`.** Where an expression of type `T` meets an expected type `nullable T` (a definition's result, an `if` or `match` branch, a typed `let`'s value, a call argument, a record field's value), it renders `some <x>`, with `x` wrapped as a call argument. An `if`, `let` or `match` passes the expected type on to its branches instead.

**Ascription.** Four positions give Lean no expected type: a field's record, a fold's `init`, a fold's `body` and a `map`'s `body`. A comparison is a fifth when neither of its operands is anchored, because a numeral with no expected type defaults to `Nat`; there the left operand is the one ascribed. An expression in one of those positions is written `(<text> : T)`, where `T` is its type from the AST, unless it is anchored (above), or a `bin`, `if` or `let` with an anchored part, a fold with an anchored `init`, or a `coalesce` whose value is anchored. A union value names its union instead of being ascribed: `xs.foldl (fun acc x => U.v2) (U.v1 0)`. An ascribed text is never wrapped again.

## AST term

One line, constructor applications of `Semantics.Expr`, each argument that is itself a constructor application wrapped in parentheses. List elements and record field values are not parenthesized; they are separated by `, `.

| AST | Term |
| --- | --- |
| `int n` | `.int n`; negative `.int (-k)` |
| `var x` | `.var "x"` |
| `bin` / `cmp` | `.bin .add l r` (ops `.add .sub .mul .div .mod .min .max .lt .le .gt .ge .eq .ne`) |
| `if` | `.ite c t e` |
| `let` | `.let_ "x" v b` |
| `record`, `update` | `.record [("f1", e1), ("f2", e2)]`; an update lists every declared field, `.field (.var "r") "f"` for one it does not override |
| `field` | `.field r "n"` |
| `call` | `.call "f" [a1, a2]` |
| `closure` | `.closure "f" ["c1", "c2"]` |
| `apply` | `.apply fn [a1, a2]` |
| `array` | `.array []`, `.array [a]`, and `.concat (.array [a]) (.array [b])` for more items |
| `fold` | `.foldl xs init "acc" "item" body` |
| `str s`, `null`, `bool b` | `.str "s"`, `.null`, `.bool true` |
| `and`, `or`, `not` | `.and l r`, `.or l r`, `.not a` |
| `map`, `filter`, `sortBy`, `every`, `some` | `.map xs "item" b`, `.filter xs "item" b`, `.sortBy xs "item" k`, `.every xs "item" b`, `.any xs "item" b` |
| `concat`, `length`, `size`, `uncons` | `.concat l r`, `.length xs`, `.length m`, `.uncons xs` |
| `elementAt`, `slice`, `range` | `.elementAt xs i`, `.slice xs s e`, `.range s e` |
| `equals` | `.equals S l r`, `S` the shape |
| `emptyMap`, `get`, `set`, `remove`, `entries` | `.emptyMap`, `.mapGet m k`, `.mapSet m k v`, `.mapRemove m k`, the term of its map |

A shape prints as `.scalar`, `.record [("f", S), …]`, `.array S`, `.nullable S` or `.union "tag" [(.str "v", [("f", S), …]), …]` (a boolean tag is `.bool true`); a shape argument of `.array`, `.nullable` or `.equals` is in parentheses unless it is `.scalar`, and shapes inside lists are not.

The AST term is always printed from `Expr.erase`, so `match`, `ifNull`, `coalesce`, `cast`, `ok`, `err`, `divide`, `matchResult`, `size`, `entries` and `update` never appear in it.

## Equivalence file: `<out>/P/Equiv.lean`

```
-- Generated from P.ast.json by `zodac compile`. Do not edit.
import M
import <each used import>.Equiv

namespace M

open Semantics
open <each used import>

<the extends lemmas>
<the imported lemmas>
<for each function, in order: its theorems>
end M
```

The used imports are the definitions file's.

**Extends lemmas**, one for every import, called or not. The last import `L` first, then each other import, in import order: `X`, which `L` imports too, through `L`'s own lemma for it, and a joined `J` by looking up each of its functions in both tables:

```
theorem table__extends__L : L.table.Extends table := Table.extends_append _ _

theorem table__extends__X : X.table.Extends table :=
  fun f d h => table__extends__L f d (L.table__extends__X f d h)

theorem table__extends__J : J.table.Extends table :=
  Table.extends_of rfl
```

`L.table__extends__X` always exists: `L` states a lemma for every module it imports, and an import it does not hold is joined. The lemma's name ends in the last part of the import's module name, as in `table__extends__Money` for `Shop.Money`. Where two imports end the same, both have their whole name, as in `table__extends__Shop_Money`, and are looked up like a joined one, since `L` can know them by the short name.

**Imported lemmas.** Each imported function the module calls or passes, in import order and then in the import's declaration order, restated at this module's table, the first one under the comment below. A function with a function-typed parameter is used through its `__within` instead, and one that returns a function gets none.

```
/-- Each imported function this module calls, carried into this module's table without re-proof. -/
theorem g__imported (a : Int) :
    limit table "g" [encode a] = .ok (encode (g a)) :=
  limit_extend table__extends__X (X.g__limit a)
```

### A function's theorems

The plain shape, for a function `f` with type parameters `T`, parameters `p1 : t1 ... pn : tn`:

```
theorem f__limit {T : Type} [Encode T] (p1 : t1) (pn : tn) :
    limit table "f" [encode p1, encode pn] = .ok (encode (f p1 pn)) := by
  <prefix>translation_call f__ast [<lemmas>]

theorem f__correct {T : Type} [Encode T] (p1 : t1) (pn : tn) :
    Returns table "f" [encode p1, encode pn] (encode (f p1 pn)) :=
  limit_ok.mp (f__limit p1 pn)
```

In `f__limit` a parameter of a checked brand or `NonZero` appears as `encode p.val` and a boolean one as `.bool p`, the forms `simp` gives a caller's goal; `f__correct` states `encode p`, which is the same by definition.

`translation_call` adds, for each callee theorem and induction hypothesis with a `T | null` parameter, its instances at a plain `T` and at `null`, since a caller's `T` is encoded as itself. A theorem with more than three such parameters gets none.

With no parameters the statements are `limit table "f" [] = .ok (encode f)` and `Returns table "f" [] (encode f)`, the proof `limit_ok.mp f__limit`, and the theorems have no binders. A lifted lambda states `f__limit` only: it runs only through its parent.

**Lemmas**, in this order:
- `f__ast`, then `f` itself, except for a `countdown` recursion, whose definition `rw` unfolds instead;
- for each function the body calls or passes as a `closure`, in order of first use, once: `g__limit` for a function of this module, `g__imported` for an imported one, `g__returns, g__applies` for one that returns a function, and nothing for `f` itself or for a function with a function-typed parameter;
- a loop record's `← <function>__loop<N>.encode__mk`, one per loop of `f` in loop order;
- `Semantics.encode_emptyMap (V := v)` for each value type `v` of an `emptyMap` in `f`, in order of first appearance. `eval` gives `.array []` with no type, and this names it.

**Prefix**, by the function's shape:
- **Case splits.** Each parameter whose type is a `union`, a `nullable` or a `result`, in parameter order: `cases p1 <;> cases p2 <;> `. A recursive union is not split: a recursion on it inducts instead, and anything else passes it whole to a callee whose theorem takes it as it is. For the same reason, no parameter is split that the body passes whole, as a variable, to another function of the module or an import. The tactic then splits it itself where the goal reads one of its fields. A parameter the body never mentions is not split either: every split repeats the rest of the proof.
- **`union` or `uncons` recursion** on `p`: `induction p <;> ` before the splits, or `induction p generalizing q1 q2 <;> ` naming each other parameter some self call passes something other than itself. The induction hypothesis rewrites the self call.
- **`countdown` recursion:** `fun_induction` on the call of the definition. It gives one case per path through the body, each with the definition unfolded once, since `simp` would loop on a well-founded definition, and it leaves out the parameters every self call passes on. `+zetaDelta` then puts in the value of each `const`. Case splits follow as `(try cases p)`, because a case has already taken apart what the definition matches on. The theorem carries a comment:
  ```
  /-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
  theorem f__limit (i : CycleInput) (n : Int) :
      limit table "f" [encode i, encode n] = .ok (encode (f i n)) := by
    fun_induction f i n <;> (try simp +zetaDelta only at *) <;>
      translation_call f__ast [f__ast, <lemmas>]
  ```

**Null checks.** When `f` is not recursive and calls a function with a function-typed parameter or a parameter of a bare type variable, each null check outside a callback becomes a case split, with one `translation_call` on each side: `cases h__x : <value> with | none => … | some x => …` for `const x = <value>`, or `cases x with …` for a parameter. The `some` side can then name `x` in a hint, and the callee's theorem sees the `T` inside. On the `none` side a hint that reads `x` gives it its value first: `(let x := <value>; fun …)`. A value that reads an earlier `const` or holds a combinator is not split.

**Limits.** Lean's `maxHeartbeats` counts for a whole theorem. Inside `translation_call` each case of a split gets that limit for itself, so a function does not fail for its number of cases. `check-statements` counts per function in the same way.

**Higher-order calls.** When `f` calls a function `g` with a function-typed parameter, `translation_call` takes one hint per such call (in pre-order, without repeats) on a line of its own:

```
  translation_call sumAmounts__ast [sumAmounts__ast, sumAmounts, spendAmount__limit]
    calls [sumBy__within table table__extends__Money _ _ spendAmount]
```

The hint is `g__within table <ext>`, then one `_` per parameter of `g`, then the Lean function each function-typed argument renders as (as a call argument). `<ext>` is `table__extends__X` for a function of import `X`, and `(fun _ _ h => h)` for one of this module.

**Callbacks that branch on a value they compute.** A combinator's lemma is applied with its step known only when the combinator is the whole goal; anywhere else the step is left for `rfl` to infer, which fails before a branch on a value the step computes is split. So when a callback outside any other callback branches on whether a value it holds is null (an `ifNull`, as `const p = elementAt(xs, i); if (p === null)` compiles to) and its combinator is not the whole result (the body past its `let`s, or the combinator a final variable's `let` binds), `translation_call` takes one step per combinator on a line of its own:

```
  translation_call firstScores__ast [firstScores__ast, firstScores]
    steps [(fun (s : Int) (i : Int) => (((let p : Option P := elementAt ps i; (match p with | none => s | some p => s + p.score)) : Int) : Int))]
```

- **One hint per fold, `map`, `filter`, `sortBy`, `every` and `some` outside any callback**, in the order `rw` reaches them: a combinator in another's array or `init` first, then left to right, a repeated one once. A hint is the callback as the definition renders it, with each binder typed and the body ascribed with its type, or the function value a callback that only applies one passes.
- **`calls` and `steps`** are two forms of `translation_call`: a function with `calls` hints gets no `steps`, and neither does a function with a function-typed parameter or result.
- **No hint is written**, and the proof is the one without hints, when a hint could not name its step in the theorem or could rewrite the wrong combinator: a callback reads a name the body binds, or a parameter the case split or the induction replaces; a combinator sits in a match arm, or its callback holds another combinator; or a one-binder hint has the element type of a `map`, or (a boolean one) of a `filter` or `every` after it, whose lemma `translation_hint` tries first.

**A function with a function-typed parameter** `p : A → R` states `f__within` over every table `t` extending the module's, because the function value a caller passes may be a lambda that exists only in the caller's table. Each such `p` is stated by its value `pv`, the Lean function `p`, and the hypothesis `hp` that `pv` applies as `p`; the argument is named `x` (`x1 … xn` for several, and `x__<i>` when the name is a parameter's). `f__within` and `f__limit` bind every value first, then the functions, then the hypotheses. `f__correct` binds `pv`, `p` and `hp` together, each parameter in its own place, because the statement checker builds the statement in that order; the two differ only when another parameter follows `p`:

```
/-- Exported with a function-typed parameter: stated over every table extending this module's, because the
function value a caller passes may be a lambda that exists only in the caller's table. -/
theorem sumBy__within (t : Table) (ht : table.Extends t) {T : Type} [Encode T] (xs : List T) (fv : Value)
    (f : T → Int) (hf : ∀ x : T, applyValue (limit t) fv [encode x] = .ok (encode (f x))) :
    limit t "sumBy" [encode xs, fv] = .ok (encode (sumBy xs f)) := by
  apply limit_call sumBy__ast (ht _ _ rfl) rfl
  translation_equiv [sumBy__ast, sumBy]

theorem sumBy__limit {T : Type} [Encode T] (xs : List T) (fv : Value) (f : T → Int)
    (hf : ∀ x : T, applyValue (limit table) fv [encode x] = .ok (encode (f x))) :
    limit table "sumBy" [encode xs, fv] = .ok (encode (sumBy xs f)) :=
  sumBy__within table (fun _ _ h => h) xs fv f hf

theorem sumBy__correct {T : Type} [Encode T] (xs : List T) (fv : Value) (f : T → Int)
    (hf : ∀ x : T, Applies table fv [encode x] (encode (f x))) :
    Returns table "sumBy" [encode xs, fv] (encode (sumBy xs f)) :=
  limit_ok.mp (sumBy__limit xs fv f fun x => limit_apply.mpr (hf x))
```

A recursive function starts the proof of `f__within` with the induction and the case splits of any other recursion.

**A function that returns a function value** states that some value is returned and applies as the definition does, then names that value with `resultOf` so a caller's proof can rewrite with it. The argument names are the lifted lambda's own parameters when the body is one, and `x` otherwise:

```
theorem onOrBefore__limit (lastDay : Int) :
    ∃ v, limit table "onOrBefore" [encode lastDay] = .ok v ∧
      ∀ s : Spend, applyValue (limit table) v [encode s] = .ok (encode (onOrBefore lastDay s)) := by
  apply Exists.intro
  constructor
  · translation_call onOrBefore__ast [onOrBefore__ast]
  · intro s
    simp [translation_simp, onOrBefore, onOrBefore__lambda1, onOrBefore__lambda1__limit]

theorem onOrBefore__correct (lastDay : Int) :
    ∃ v, Returns table "onOrBefore" [encode lastDay] v ∧
      ∀ s : Spend, Applies table v [encode s] (encode (onOrBefore lastDay s)) := by
  obtain ⟨v, hv, hap⟩ := onOrBefore__limit lastDay
  exact ⟨v, limit_ok.mp hv, fun s => limit_apply.mp (hap s)⟩

theorem onOrBefore__returns (lastDay : Int) :
    limit table "onOrBefore" [encode lastDay] = .ok (resultOf table "onOrBefore" [encode lastDay]) := by
  obtain ⟨v, hv, _⟩ := onOrBefore__limit lastDay
  rw [resultOf_eq hv]; exact hv

theorem onOrBefore__applies (lastDay : Int) (s : Spend) :
    applyValue (limit table) (resultOf table "onOrBefore" [encode lastDay]) [encode s] = .ok (encode (onOrBefore lastDay s)) := by
  obtain ⟨v, hv, hap⟩ := onOrBefore__limit lastDay
  rw [resultOf_eq hv]; exact hap s
```

The first bullet's lemmas are the plain list without the definition and without the functions the body only builds a closure of; the second bullet unfolds the definition and, for each closure in the body, the lifted lambda and its `__limit` (or the named function's lemma).

**Standard-library calls** are not `call` nodes, so they add no lemma. Generated proofs are checked by the kernel like any other, so a proof shape adds nothing to the trusted base: a shape the tactic cannot close makes the module fail to build, never state something else.

## Known proof limits

**A function that chooses which function to return**, as in `if (up) return (x) => x + 1n; return (x) => x`. A body that is one arrow proves. Workaround: return one arrow and choose inside it.

**A function-typed parameter passed on inside a callback**, as in `xs.reduce((sum, x) => sum + twice(f, x), 0n)` where `f` is a parameter and `twice` takes a function. Workaround: map with `f` first, or write what `twice` does in the callback.

**A function that takes a function, called inside a callback**, as in `orders.map((order) => apply(priceOf, order))`. Workaround: make the call in a function that takes `order`, and map with that one.

**A null check on a generic `T | null`**, as in `pick<T>(first: T | null, next: T)`. `T` may itself be a `T | null`, and then the Lean definition tells an absent value from a present `null` where JavaScript does not. Workaround: write the function for the type it is used with.

**A plain `T` or `null` passed to a `T | null` parameter of a function that also takes a function.** Workaround: check for null before the call and take a `T`.

**A function value that captures a local or a union variable**, passed to a function of the module, as in `const rate = s.value; return apply((x) => rate * x, n)`. One that captures only parameters that are no union proves. Workaround: make the call in a function that takes the value as a parameter.

**Two `T | null` compared twice in one loop body**, as in `if (x === m) t += 1n; if (x !== m && x !== null) t += x`. Workaround: write the null checks out, or call a function that returns what to add.

**Imports.** An imported function that returns a function value has no `__imported` lemma, so a call to one does not prove.

## Documented mismatches

These are differences between the Lean semantics and Node that the equivalence theorems do not cover; DRT is shaped so it never reports them.

**Deep recursion.** JavaScript throws `RangeError` once a call chain exceeds its stack; `eval` and the Lean definitions return the value at any depth. `Returns` states "with enough stack", so the equivalence theorem says nothing about the depth Node reaches. DRT's size budget keeps generated recursion depth far below Node's stack, so no generated program reaches it.

**Very large numbers.** JavaScript throws `RangeError` when a `bigint` gets larger than the engine allows, which is about 2^30 bits in Node. `eval` and the Lean definitions have no such limit and return the value, so the equivalence theorem says nothing about a call that goes over it.

**Broken strings.** A JavaScript string can hold half of a surrogate pair, and a Lean `String` cannot. The codec refuses such a string on both sides, so no theorem and no comparison covers one. A theorem file can only ask whether two ids are equal. So the argument is that a function given broken ids does what it does for valid ids that are equal in the same places, and returns the same result with the broken ids in it. This is an argument and no Lean proof. It rests on the frontend accepting nothing else on text: no length, no order, no joining and no literal beside an id (S115, S140).

**Division and remainder.** JavaScript's `/` on `bigint` truncates toward zero, and `%` takes the sign of the dividend: `-7n / 2n` is `-3n` and `-7n % 2n` is `-1n`. Lean's `/` and `%` on `Int` are `Int.ediv` and `Int.emod`: the remainder is never negative, so for a positive divisor the quotient floors, and `-7 / 2` is `-4` and `-7 % 2` is `1`. The renderer writes `Int.tdiv` and `Int.tmod`, which truncate as JavaScript does, so the definitions and `eval` agree with Node. A property written by hand with `/` or `%` on `Int` is about Euclidean division, not the program's.
