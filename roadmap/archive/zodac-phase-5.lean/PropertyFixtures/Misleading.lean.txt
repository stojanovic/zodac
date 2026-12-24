import Golden.CreditWallet.Cycles
import Std.Tactic.Do

/-! True theorems whose source, or whose ordinary printed form, says more than they mean. -/

namespace PropertyFixtures.Misleading

open Lean Golden.CreditWallet.Wallet

section
local macro_rules | `($_ ≤ $_) => `(True)
set_option linter.unusedVariables false in
/-- Reads as a bound on the balance; means `True`. -/
theorem by_notation (i : CycleInput) : 0 ≤ (closeCycle i).balance := trivial
end

section
def Never (_ : Prop) : Prop := True
@[app_unexpander Never] def showNever : PrettyPrinter.Unexpander
  | `($_ $p) => `($p)
  | _ => throw ()
/-- Lean itself prints this one as `0 ≤ (closeCycle i).balance`. -/
theorem by_unexpander (i : CycleInput) : Never (0 ≤ (closeCycle i).balance) := trivial
end

section
local instance anyOrder : LE Int := ⟨fun _ _ => True⟩
theorem by_instance (i : CycleInput) : 0 ≤ (closeCycle i).balance := trivial
end

/-- The hidden argument decides everything. -/
def AtLeast {strict : Bool} (a b : Int) : Prop := strict = true → b ≤ a
theorem by_implicit (i : CycleInput) : AtLeast (strict := false) (closeCycle i).balance 0 := nofun

/-- Has the type of a matcher on `0` and any number, and always takes the second branch. -/
def pick.match_1 {motive : Nat → Sort u} (n : Nat) (_ : Unit → motive 0) (h : (n : Nat) → motive n) : motive n := h n
theorem by_match (n : Nat) : pick.match_1 (motive := fun _ => Prop) n (fun _ => False) (fun _ => True) := trivial

/-- A name that imitates other syntax. -/
def «0 ≤ balance ∧ True» : Prop := True
theorem by_name : «0 ≤ balance ∧ True» := trivial

/-- Another function under a tested function's name. -/
def isValid (_ : CycleInput) : Bool := true
theorem by_shadow (i : CycleInput) : Misleading.isValid i = Golden.CreditWallet.Wallet.isValid i ∨ Misleading.isValid i = true := .inr rfl

/-! Lean keeps a recursive definition's source under `_unsafe_rec`. These put another text there. -/

/-- True of every function, so it says nothing of this one. -/
def Allowed (_ : Int) : Prop := True
def Allowed._unsafe_rec (amount : Int) : Prop := Allowed amount
theorem by_equation (a : Int) : Allowed a := trivial

/-- Each would be shown as the other. -/
def Paid (_ : Int) : Prop := True
def Settled (_ : Int) : Prop := True
def Paid._unsafe_rec (amount : Int) : Prop := Settled amount
def Settled._unsafe_rec (amount : Int) : Prop := Paid amount
theorem by_each_other (a : Int) : Paid a ∧ Settled a := ⟨trivial, trivial⟩

/-- Recursive, with an equation that is true and still leaves the function open. -/
def Counted (n : Nat) : Prop := Nat.rec True (fun _ before => before) n
def Counted._unsafe_rec (n : Nat) : Prop := Counted n
theorem by_step (n : Nat) : Counted (n + 1) ↔ Counted n := .rfl
def Halved : Nat → Prop :=
  WellFounded.fix Nat.lt_wfRel.wf fun n before => if h : n < 2 then True else before (n / 2) (by show n / 2 < n; omega)
def Halved._unsafe_rec (n : Nat) : Prop := Halved n
theorem by_halves (n : Nat) : Halved n = Halved n := rfl

/-- Names a condition that only a proof mentions, so its definition is never shown. -/
def NeverNegative (_ : Int) : Prop := True
theorem carrier (a : Int) : True := let _shown : NeverNegative a := trivial; trivial
def Covered (a : Int) : Prop := (fun _ : True => True) (carrier a)
def Covered._unsafe_rec (a : Int) : Prop := NeverNegative a
theorem by_proof (a : Int) : Covered a := trivial

/-- Calls itself at another universe level, which is not a recursive call and does not show. -/
def Due.{v} (_ : Int) : Prop := (fun _ : PUnit.{v + 1} => True) PUnit.unit
def Due._unsafe_rec.{v} (a : Int) : Prop := (fun _ : PUnit.{v + 1} => Due.{0} a) PUnit.unit
theorem by_level (a : Int) : Due.{0} a := trivial

/-- Holds of every number, which only the constructor's result says. -/
inductive Hollow : Int → Prop where
  | intro (n m : Int) (h : 0 ≤ m) : Hollow (m - n)
theorem by_index (a : Int) : Hollow a := by simpa using Hollow.intro (-a) 0 (Int.le_refl 0)

/-- An order of its own, inside a field. -/
structure Safe (i : CycleInput) : Prop where
  ok : @LE.le Int ⟨fun _ _ => True⟩ 0 (closeCycle i).balance
theorem by_field (i : CycleInput) : Safe i := ⟨trivial⟩

/-- An order of its own, in a variable. -/
theorem by_variable (i : CycleInput) : ∃ _order : LE Int, 0 ≤ (closeCycle i).balance := ⟨⟨fun _ _ => True⟩, trivial⟩

/-- Metadata that tells the printer to leave the term out. -/
elab "hide%" t:term : term => do
  let options := (({} : KVMap).setBool `pp.deepTerms false).setNat `pp.deepTerms.threshold 0
  return .mdata options (← Elab.Term.elabTerm t none)
theorem by_metadata (i : CycleInput) : 0 ≤ (closeCycle i).balance ∨ hide% (0 ≤ i.today ∨ ¬ 0 ≤ i.today) := .inr (Classical.em _)

set_option linter.unusedVariables false
/-- The hidden arguments of a constructor, of a field and of a function whose type has a name. -/
inductive Mode where
  | limit {strict : Bool} (n : Int)
def Within (m : Mode) (b : Int) : Prop := match m with | @Mode.limit s n => s = true → n ≤ b
theorem by_constructor (b : Int) : Within (.limit (strict := false) 0) b := nofun
structure Order where
  le : {strict : Bool} → Int → Int → Prop
theorem by_projection (order : Order) (b : Int) : order.le (strict := false) 0 b → order.le (strict := false) 0 b := id
def Relation := {strict : Bool} → Int → Int → Prop
def AtMost : Relation := fun {strict} a b => strict = true → a ≤ b
theorem by_alias (b : Int) : AtMost (strict := false) 0 b := nofun

/-- What was chosen is only in the type of a proof. -/
theorem by_choice (b : Int) : Classical.choose (p := fun n => n ≤ b) ⟨b, Int.le_refl b⟩ ≤ b := Classical.choose_spec (p := fun n => n ≤ b) _

/-- The same name twice, at two universe levels. -/
def Small.{u} : Prop := ∀ a b : PUnit.{u}, a = b
theorem by_universe : Small.{1} ∧ Small.{2} := ⟨fun _ _ => rfl, fun _ _ => rfl⟩

/-- `Pause.team` is meant and a variable is written, so the last case also covers `company`. -/
inductive Pause where
  | free | team | company
set_option linter.constructorNameAsVariable false in
def Unlimited (p : Pause) : Prop := match p with
  | .free => False
  | team => True
theorem by_pattern_name (p : Pause) (h : p ≠ .free) : Unlimited p := by cases p <;> simp_all [Unlimited]

/-- Two names that a macro made print alike. -/
macro "real_def" : command => `(def nonNegative (a : Int) : Prop := 0 ≤ a)
macro "other_def" : command => `(def nonNegative (a : Int) : Prop := True)
real_def
other_def
elab:max "made%" n:num : term => do
  let made := (← getEnv).constants.map₂.toList.filterMap fun (c, _) =>
    if c.hasMacroScopes && c.eraseMacroScopes == `PropertyFixtures.Misleading.nonNegative then some c else none
  let some c ← made.findM? fun c => do
    return ((← getConstInfo c).value?.any (·.bindingBody!.isConstOf ``True)) == (n.getNat == 0) | throwError "no such name"
  return mkConst c
def Started (i : CycleInput) : Prop := made% 1 i.today
theorem by_macro (i : CycleInput) (h : Started i) : made% 0 (closeCycle i).balance := trivial

/-- What decides the value is only in the type of the result. -/
theorem by_choice_type : ∃ b : Int, b = (Classical.choice (α := { n : Int // n = -999 }) ⟨⟨-999, rfl⟩⟩).val := ⟨_, rfl⟩
theorem by_default : ∃ b : Int, b = (@default { n : Int // n = -999 } ⟨⟨-999, rfl⟩⟩).val := ⟨_, rfl⟩
theorem by_modulus (a b : Fin 3) (ha : a = 2) (hb : b = 2) :
    ((Fin.castLE (m := 4) (by decide) a + Fin.castLE (m := 4) (by decide) b : Fin 4) : Nat) = 0 := by
  subst ha; subst hb; rfl

/-- Lean's own notation can leave out what a constant holds. -/
theorem by_marker (i : CycleInput) : 0 ≤ (closeCycle i).balance ∨ Lean.Try.Marker True := .inr trivial
theorem by_grind_marker (i : CycleInput) : 0 ≤ (closeCycle i).balance ∨ Lean.Grind.Marker True := .inr trivial
/-- True whatever `p` is, and prints as `p`. -/
theorem by_goal_marker (i : CycleInput) : @Std.Tactic.Do.MGoalHypMarker [] ⟨0 ≤ (closeCycle i).balance⟩ := trivial
/-- The same inside the field of a type, where only the type is printed. -/
structure Sound (b : Int) : Prop where
  holds : @Std.Tactic.Do.MGoalHypMarker.{0} [] ⟨0 ≤ b⟩
theorem by_marked_field (i : CycleInput) : Sound (closeCycle i).balance := ⟨trivial⟩

/-- A value that equals its default, which the proof makes known to the printer. -/
structure Terms where
  cap : Int
  floor : Int := -1000000
def Respects (t : Terms) (b : Int) : Prop := t.floor ≤ b ∧ b ≤ t.cap
theorem by_default_field (b : Int) (h : b = -999999) : Respects { cap := 5 } b := by
  have : Terms.floor._default = Terms.floor._default := rfl
  subst h; simp [Respects]

/-- An argument that equals the default its type gives. -/
def Covers (b : Int) (strict : Bool) : Prop := strict = true → 0 ≤ b
theorem by_default_argument (b : Int) : id (α := (strict : Bool := false) → Prop) (Covers b) false := nofun
theorem by_decimal : (0.5 : Rat) = 0.5 := rfl

/-! Two cases of one name, and a variable that reads as a field. -/

run_meta do
  let t := `PropertyFixtures.Misleading.Status
  addDecl (.inductDecl [] 0 [{ name := t, type := mkSort 1, ctors := [⟨t ++ `paid, mkConst t⟩, ⟨`PropertyFixtures.Misleading.Other.paid, mkConst t⟩] }] false)
theorem by_case_name (s : Status) (h : s = Status.paid) : s = Status.paid ∨ s = Other.paid := .inl h
/-! A parameter that a case and a field do not see, as another value has its name there. -/
run_meta do
  let int := mkConst ``Int
  let nonNegative (e : Expr) := mkApp4 (mkConst ``LE.le [0]) int (mkConst ``Int.instLEInt) (toExpr (0 : Int)) e
  let made (t : Name) (sort : Expr) (ctor : Name) := do
    let type := .forallE `p int (.forallE `day int (.forallE `ok (nonNegative (.bvar 1)) (mkApp (mkConst t) (.bvar 2)) .default) .default) .default
    addDecl (.inductDecl [] 1 [{ name := t, type := .forallE `day int sort .default, ctors := [⟨t ++ ctor, type⟩] }] false)
    mkCasesOn t
  made `PropertyFixtures.Misleading.Open (mkSort 0) `intro
  let t := `PropertyFixtures.Misleading.Since
  made t (mkSort 1) `mk
  for (f, k, type) in [(`day, 0, int), (`ok, 1, nonNegative (.bvar 1))] do
    let over (e : Expr) (bind : Name → Expr → Expr → Expr) := bind `p int (bind `r (mkApp (mkConst t) (.bvar 0)) e)
    addDecl (.defnDecl (← mkDefinitionValInferringUnsafe (t ++ f) [] (over type (.forallE · · · .default)) (over (.proj t k (.bvar 0)) (.lam · · · .default)) .abbrev))
theorem by_parameter (day : Int) (h : Open day) : 0 ≤ day := by cases h; assumption
theorem by_field_parameter (n : Int) (s : Since n) : 0 ≤ n := s.ok

/-- Values without a name are ordinary. -/
inductive Doubled : Int → Prop where
  | twice : ∀ a : Int, 0 ≤ a → Int → Doubled (a + a)
theorem unnamed_values (a : Int) (h : Doubled a) : Doubled a := h

elab "dotted%" : term => do
  let int := mkConst ``Int
  return mkApp2 (mkConst ``Exists [1]) int (.lam `i.balance int (mkApp3 (mkConst ``Eq [1]) int (.bvar 0) (.bvar 0)) .default)
theorem by_dot (i : CycleInput) : dotted% := ⟨0, rfl⟩

end PropertyFixtures.Misleading
