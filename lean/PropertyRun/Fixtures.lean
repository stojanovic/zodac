import Semantics

/-! Statements that cover what no golden property has: every binder type a reader exists for, a hypothesis whose
`Decidable` instance needs help to find, and the statements that cannot be evaluated. -/

namespace PropertyRun

open Semantics

theorem map_binder (m : IntMap Bool) (k : Int) : (m.get k).isSome = true ∨ m.get k = none := by
  cases m.get k <;> simp

theorem result_binder (r : Except DivisionByZero (List Int)) (h : r = .ok []) : r ≠ .error .divisionByZero := by
  simp [h]

theorem entry_binder (e : Int × Option Int) : (e.1, e.2) = e := rfl

theorem nat_binder (n : Nat) (h : 0 < n) : n ≠ 0 := by omega

def Positive (n : Int) : Prop := 0 < n

theorem defined_hypothesis (n : Int) (h : Positive n) : 0 < n + 1 := by
  unfold Positive at h; omega

theorem match_hypothesis (x : Option Int) (h : match x with | none => False | some n => 0 < n) : x ≠ none := by
  cases x <;> simp_all

theorem exists_conclusion (n : Int) : ∃ m : Int, m = n + 1 := ⟨_, rfl⟩

theorem unbounded_conclusion (a : Int) : a = a ∧ ∀ b : Int, b + a = a + b := ⟨rfl, fun b => by omega⟩

theorem function_binder (f : Int → Int) (n : Int) (h : f n = 0) : f n ≤ 0 := by omega

theorem type_binder {T : Type} (xs : List T) : 0 ≤ (xs.length : Int) := by omega

abbrev Small := { n : Int // n < 10 }

theorem brand_binder (s : Small) : s.val < 10 := s.property

abbrev Even := { n : Int // n.tmod 2 = 0 }

theorem remainder_brand (e : Even) : e.val.tmod 2 = 0 := e.property

abbrev NonEmpty := { xs : List Int // xs ≠ [] }

theorem list_brand (xs : NonEmpty) : xs.val ≠ [] := xs.property

theorem nested_option (x : Option (Option Int)) (h : x = some none) : x ≠ none := by simp [h]

theorem nested_nat (ns : List Nat) : 0 ≤ ns.length := Nat.zero_le _

structure Box (T : Type) where
  v : T

instance {T : Type} [Encode T] : Encode (Box T) := ⟨fun b => .record [("v", encode b.v)]⟩

theorem two_instances (a : Box Int) (b : Box Bool) : a.v = a.v ∧ b.v = b.v := ⟨rfl, rfl⟩

theorem guarded_conclusion (a b : Int) (_ : 0 ≤ a) : (b = 0 → a + b = a) ∧ (b = 1 → a < a + b) :=
  ⟨by omega, by omega⟩

theorem premise_per_item (xs : List Int) : ∀ x ∈ xs, 5 < x → 0 < x := by intro x _ h; omega

theorem per_item_and_pair (xs : List Int) : ∀ x ∈ xs, ∀ y ∈ xs, x = y → y = x := by intro x _ y _ h; exact h.symm

def Rare (n : Int) : Prop := n = 5 → 0 < n
instance (n : Int) : Decidable (Rare n) := inferInstanceAs (Decidable (n = 5 → 0 < n))

theorem premise_in_definition (n : Int) : Rare n := by intro h; omega

/-! An instance is worth what the lemma it is built on is. -/

def Big (n : Int) : Prop := 100 < n

set_option warn.sorry false in
instance (n : Int) : Decidable (Big n) := .isTrue sorry

theorem unproven_instance (n : Int) (h : Big n) : 100 < n := h

def Even' (n : Int) : Prop := ∃ k, n = 2 * k

theorem even_iff (n : Int) : Even' n ↔ n % 2 = 0 := ⟨fun ⟨k, h⟩ => by omega, fun h => ⟨n / 2, by omega⟩⟩

instance (n : Int) : Decidable (Even' n) := decidable_of_iff _ (even_iff n).symm

theorem proven_instance (n : Int) (h : Even' n) : n % 2 = 0 := (even_iff n).mp h

/-- Lean's `deriving` gives `Phase.ctorIdx`, which `=` uses, code of its own. -/
inductive Phase where
  | trial | active | ended
  deriving DecidableEq

def phase (n : Int) : Phase := if n < 0 then .ended else .active

theorem union_equality (n : Int) (h : n < 0) : phase n = .ended := by simp [phase, h]

/-- With fields, which the number of a constructor passes over. -/
inductive Balance where
  | open (n : Int) | closed
  deriving DecidableEq

def balance (n : Int) : Balance := if n < 0 then .closed else .open n

theorem field_equality (n : Int) (h : n < 0) : balance n = .closed := by simp [balance, h]

theorem text_binder (a b : String) (h : a = b) : b = a := h.symm

/-- Fixed text, encoded as the text itself. -/
inductive Channel where
  | mail | «in-person»
  deriving DecidableEq

instance : Encode Channel := ⟨fun | .mail => .str "mail" | .«in-person» => .str "in-person"⟩

theorem choice_binder (c : Channel) (h : c ≠ .mail) : c = .«in-person» := by cases c <;> simp_all

set_option linter.unusedVariables false in
theorem choice_in_list (cs : List Channel) (o : Option Channel) (h : o = some .mail) : o ≠ none := by simp [h]

set_option genCtorIdx false in
inductive Stage where
  | first (n : Int) | last

/-- Lean's name and Lean's code, over a definition that says 7. -/
unsafe def Stage.ctorIdx._impl (x : Stage) : Nat := getObjTagNat x
@[implemented_by Stage.ctorIdx._impl] def Stage.ctorIdx (_ : Stage) : Nat := 7

theorem forged_index (n : Int) : (Stage.first n).ctorIdx = 7 := rfl

set_option genCtorIdx false in
/-- One case with one field is compiled as the field, so the code reads the tag of the field. -/
inductive Wrapped where
  | mk (inner : Balance)
unsafe def Wrapped.ctorIdx._impl (x : Wrapped) : Nat := getObjTagNat x
@[implemented_by Wrapped.ctorIdx._impl] def Wrapped.ctorIdx (_ : Wrapped) : Nat := 0

theorem wrapped_index : (Wrapped.mk .closed).ctorIdx = 0 := rfl

set_option genCtorIdx false in
inductive Level where
  | low (n : Int) | high

/-- Lean's code, which other code stands in for. -/
unsafe def nine (_ : Level) : Nat := 9
@[implemented_by nine] unsafe def Level.ctorIdx._impl (x : Level) : Nat := getObjTagNat x
@[implemented_by Level.ctorIdx._impl] def Level.ctorIdx : Level → Nat
  | .low _ => 0
  | .high => 1

theorem replaced_index (n : Int) : (Level.low n).ctorIdx = 0 := rfl

/-! Definitions whose compiled code is not their meaning. Evaluating a statement that reaches one could refute a true
theorem, or fail to refute a false one. -/

def replacement (n : Int) : Int := n + 2

@[implemented_by replacement] def replaced (n : Int) : Int := n + 1

theorem implemented_by_override (n : Int) : replaced n = n + 1 := rfl

def throughHelper (n : Int) : Int := replaced (n + 1)

theorem override_in_helper (n : Int) : throughHelper n = n + 2 := by unfold throughHelper replaced; omega

theorem override_in_hypothesis (n : Int) (h : replaced n = 3) : n = 2 := by unfold replaced at h; omega

@[extern "zodac_no_such_function"] def foreign (n : Int) : Int := n

theorem extern_override (n : Int) : foreign n = n := rfl

partial def endless (n : Int) : Int := endless (n + 1)

theorem partial_function (n : Int) : endless n = endless n := rfl

def plain (n : Int) : Int := n + 1

def simplified (n : Int) : Int := 1 + n

@[csimp] theorem plain_eq_simplified : plain = simplified := by funext n; unfold plain simplified; omega

theorem csimp_override (n : Int) : plain n = n + 1 := rfl

end PropertyRun

theorem outside_the_namespace (n : Int) : n = n := rfl
