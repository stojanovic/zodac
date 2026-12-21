import Semantics

open Semantics

/-! First-class functions in the renderer's style. A lambda is lifted to a table function whose parameters
are its captures, then its own; the lambda value is `.closure name captures`. Statements relate function
values to Lean functions through `Applies`:

- a function-typed parameter becomes a hypothesis that the value applies as the Lean function;
- a function-typed result becomes a conclusion that the returned value applies as the Lean function;
- a record with a function field is related field by field (`Rule.Rep`). -/

namespace FunctionTests

structure Item where
  id : Int
  amount : Int
  deriving DecidableEq

instance : Encode Item := ⟨fun r => .record [("id", encode r.id), ("amount", encode r.amount)]⟩

@[translation_simp ←] theorem Item.encode__mk (id : Int) (amount : Int) :
    encode (Item.mk id amount) = .record [("id", encode id), ("amount", encode amount)] := rfl

@[translation_simp] theorem Item.field__id (r : Item) : getField (encode r) "id" = .ok (encode r.id) := rfl

@[translation_simp] theorem Item.field__amount (r : Item) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

/-- `function sumBy<T>(xs: readonly T[], f: (x: T) => bigint): bigint { return xs.reduce((acc, x) => acc + f(x), 0n) }` -/
@[translation_def] def sumBy {T : Type} (xs : List T) (f : T → Int) : Int :=
  xs.foldl (fun acc x => acc + f x) (0 : Int)

def sumBy__ast : FunDecl where
  name := "sumBy"
  params := ["xs", "f"]
  body := .foldl (.var "xs") (.int 0) "acc" "x" (.bin .add (.var "acc") (.apply (.var "f") [.var "x"]))

/-- The lambda in `amountTotal`, lifted: no captures, one parameter. -/
@[translation_def] def amountTotal__lambda1 (r : Item) : Int := r.amount

def amountTotal__lambda1__ast : FunDecl where
  name := "amountTotal__lambda1"
  params := ["r"]
  body := .field (.var "r") "amount"

/-- `function amountTotal(items: readonly Item[]): bigint { return sumBy(items, (r) => r.amount) }` -/
@[translation_def] def amountTotal (items : List Item) : Int :=
  sumBy items (fun r => amountTotal__lambda1 r)

def amountTotal__ast : FunDecl where
  name := "amountTotal"
  params := ["items"]
  body := .call "sumBy" [.var "items", .closure "amountTotal__lambda1" []]

/-- The lambda `adder` returns, lifted: it captures `k`. -/
@[translation_def] def adder__lambda1 (k : Int) (x : Int) : Int := x + k

def adder__lambda1__ast : FunDecl where
  name := "adder__lambda1"
  params := ["k", "x"]
  body := .bin .add (.var "x") (.var "k")

/-- `function adder(k: bigint): (x: bigint) => bigint { return (x) => x + k }` -/
@[translation_def] def adder (k : Int) : Int → Int :=
  fun x => adder__lambda1 k x

def adder__ast : FunDecl where
  name := "adder"
  params := ["k"]
  body := .closure "adder__lambda1" ["k"]

/-- `function addAll(k: bigint, xs: readonly bigint[]): bigint[] { return xs.map((x) => adder(k)(x)) }`:
a returned function applied inside a callback. -/
@[translation_def] def addAll (k : Int) (xs : List Int) : List Int :=
  xs.map (fun x => adder k x)

def addAll__ast : FunDecl where
  name := "addAll"
  params := ["k", "xs"]
  body := .map (.var "xs") "x" (.apply (.call "adder" [.var "k"]) [.var "x"])

/-- `type Rule = { readonly rate: bigint; readonly adjust: (x: bigint) => bigint }`. A record with a
function field has no `Encode` and no `DecidableEq`; values are related to it by `Rule.Rep`. -/
structure Rule where
  rate : Int
  adjust : Int → Int

def Rule.Rep (t : Table) (v : Value) (r : Rule) : Prop :=
  ∃ fv, v = .record [("rate", encode r.rate), ("adjust", fv)] ∧ ∀ x : Int, Applies t fv [encode x] (encode (r.adjust x))

/-- `function applyRule(r: Rule, x: bigint): bigint { return r.adjust(x) + r.rate }` -/
@[translation_def] def applyRule (r : Rule) (x : Int) : Int :=
  r.adjust x + r.rate

def applyRule__ast : FunDecl where
  name := "applyRule"
  params := ["r", "x"]
  body := .bin .add (.apply (.field (.var "r") "adjust") [.var "x"]) (.field (.var "r") "rate")

def table : Table :=
  [sumBy__ast, amountTotal__lambda1__ast, amountTotal__ast, adder__lambda1__ast, adder__ast, addAll__ast, applyRule__ast]

/-! (d) A generic function with a function-typed parameter. -/

theorem sumBy__limit {T : Type} [Encode T] (xs : List T) (fv : Value) (f : T → Int)
    (hf : ∀ x : T, applyValue (limit table) fv [encode x] = .ok (encode (f x))) :
    limit table "sumBy" [encode xs, fv] = .ok (encode (sumBy xs f)) := by
  translation_call sumBy__ast [sumBy__ast, sumBy]

theorem sumBy__correct {T : Type} [Encode T] (xs : List T) (fv : Value) (f : T → Int)
    (hf : ∀ x : T, Applies table fv [encode x] (encode (f x))) :
    Returns table "sumBy" [encode xs, fv] (encode (sumBy xs f)) :=
  limit_ok.mp (sumBy__limit xs fv f fun x => limit_apply.mpr (hf x))

theorem amountTotal__lambda1__limit (r : Item) :
    limit table "amountTotal__lambda1" [encode r] = .ok (encode (amountTotal__lambda1 r)) := by
  translation_call amountTotal__lambda1__ast [amountTotal__lambda1__ast, amountTotal__lambda1]

theorem amountTotal__limit (items : List Item) :
    limit table "amountTotal" [encode items] = .ok (encode (amountTotal items)) := by
  translation_call amountTotal__ast [amountTotal__ast, amountTotal, amountTotal__lambda1__limit]
    calls [sumBy__limit _ _ (fun r => amountTotal__lambda1 r)]

theorem amountTotal__correct (items : List Item) :
    Returns table "amountTotal" [encode items] (encode (amountTotal items)) :=
  limit_ok.mp (amountTotal__limit items)

/-! (e) A function returning a closure that captures a parameter, and a caller applying it in a callback. -/

theorem adder__lambda1__limit (k : Int) (x : Int) :
    limit table "adder__lambda1" [encode k, encode x] = .ok (encode (adder__lambda1 k x)) := by
  translation_call adder__lambda1__ast [adder__lambda1__ast, adder__lambda1]

theorem adder__limit (k : Int) :
    ∃ v, limit table "adder" [encode k] = .ok v ∧
      ∀ x : Int, applyValue (limit table) v [encode x] = .ok (encode (adder k x)) := by
  apply Exists.intro
  constructor
  · translation_call adder__ast [adder__ast]
  · intro x
    simp [translation_simp, adder, adder__lambda1__limit]

theorem adder__correct (k : Int) :
    ∃ v, Returns table "adder" [encode k] v ∧ ∀ x : Int, Applies table v [encode x] (encode (adder k x)) := by
  obtain ⟨v, hv, hap⟩ := adder__limit k
  exact ⟨v, limit_ok.mp hv, fun x => limit_apply.mp (hap x)⟩

/-- The returned value, named by `resultOf`, so callers rewrite with these two instead of an existential. -/
theorem adder__returns (k : Int) : limit table "adder" [encode k] = .ok (resultOf table "adder" [encode k]) := by
  obtain ⟨v, hv, _⟩ := adder__limit k
  rw [resultOf_eq hv]; exact hv

theorem adder__applies (k : Int) (x : Int) :
    applyValue (limit table) (resultOf table "adder" [encode k]) [encode x] = .ok (encode (adder k x)) := by
  obtain ⟨v, hv, hap⟩ := adder__limit k
  rw [resultOf_eq hv]; exact hap x

theorem addAll__limit (k : Int) (xs : List Int) :
    limit table "addAll" [encode k, encode xs] = .ok (encode (addAll k xs)) := by
  translation_call addAll__ast [addAll__ast, addAll, adder__returns, adder__applies]

theorem addAll__correct (k : Int) (xs : List Int) :
    Returns table "addAll" [encode k, encode xs] (encode (addAll k xs)) :=
  limit_ok.mp (addAll__limit k xs)

/-! (f) A record holding a function field. -/

theorem applyRule__limit (rv : Value) (r : Rule) (fv : Value)
    (hv : rv = .record [("rate", encode r.rate), ("adjust", fv)])
    (hf : ∀ x : Int, applyValue (limit table) fv [encode x] = .ok (encode (r.adjust x))) (x : Int) :
    limit table "applyRule" [rv, encode x] = .ok (encode (applyRule r x)) := by
  subst hv
  translation_call applyRule__ast [applyRule__ast, applyRule]

theorem applyRule__correct (rv : Value) (r : Rule) (hr : Rule.Rep table rv r) (x : Int) :
    Returns table "applyRule" [rv, encode x] (encode (applyRule r x)) := by
  obtain ⟨fv, hv, hf⟩ := hr
  exact limit_ok.mp (applyRule__limit rv r fv hv (fun x => limit_apply.mpr (hf x)) x)

end FunctionTests
