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
