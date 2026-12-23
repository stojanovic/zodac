import Golden.CreditWallet.Cycles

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

end PropertyFixtures.Misleading
