import Lean.Elab.Term
import PropertyFixtures.Fields

/-! Properties about fields in quotes: those a reader can be told about, and names that must stay a warning. -/

namespace PropertyFixtures.FieldsByHand

open PropertyFixtures.Fields

theorem read (s : Span) (h : s.«from» = 0) : s.«from» ≤ 0 := by omega
theorem literal (n : Int) (s : Span) (h : s = { «from» := n, «until» := none }) : s.«until» = none := by subst h; rfl
theorem updated (s t : Span) (h : t = { s with «from» := 0 }) : t.«until» = s.«until» := by subst h; rfl
theorem in_variant (r : Rule) (h : r = .timed 1) : r ≠ .always := by subst h; nofun
theorem beside_value (r : Row) (h : r.cover = .«in-progress» ∧ r.«until» = 0) : r.cover ≠ .done ∧ r.«until» ≤ 0 := by
  refine ⟨?_, by omega⟩
  rw [h.1]
  nofun

/-- Lean's own helper for the `match` names its variables after the fields, and is not printed. -/
def width : Window → Int
  | .always => 0
  | .between u e => e - u
theorem matched (w : Window) (h : w = .between 1 3) : width w = 2 := by subst h; rfl

/-! The same name for something else, so that one of the two could be taken for the other. -/

structure Own where
  «until» : Option Int
theorem own_field (o : Own) (s : Span) (h : o.«until» = s.«until») : s.«until» = o.«until» := h.symm

inductive OwnRule where
  | timed («until» : Int)
theorem own_variant (r : OwnRule) (s : Span) (h : s.«until» = none) : r = r ∧ s.«until» = none := ⟨rfl, h⟩

theorem by_variable (s : Span) («until» : Option Int) (h : s.«until» = «until») : «until» = s.«until» := h.symm
theorem bound (s : Span) (h : ∀ «from» : Int, s.«from» ≤ «from») : s.«from» ≤ 0 := h 0

def «from» : Int := 5
theorem definition (s : Span) (h : s.«from» = «from») : s.«from» ≤ 5 := by simp [h, «from»]

def Late.«until» (s : Span) : Option Int := s.«until».map (· + 1)
theorem other_function (s : Span) (h : Late.«until» s = none) : s.«until» = none := by
  cases hs : s.«until» <;> simp_all [Late.«until»]

def length : Rule → Int
  | .always => 0
  | .timed «until» => «until»
theorem in_pattern (r : Rule) (h : r = .timed 2) : length r = 2 := by subst h; rfl

theorem value_too (s : Span) (m : Mark) (h : m = .«until» ∧ s.«until» = none) : s.«until» = none := h.2

/-! A case that is only a constructor, so its variables print with the names of that constructor's fields: `end` for what the
window calls `until`. -/
elab "swapped%" w:term:max d:term:max : term => do
  let w ← Lean.Elab.Term.elabTerm w none
  let d ← Lean.Elab.Term.elabTerm d none
  let slot := Lean.mkConst ``Slot
  return Lean.mkAppN (Lean.mkConst ``PropertyFixtures.Fields.length.match_1 [1])
    #[.lam `x (Lean.mkConst ``Window) slot .default, w, .lam `x (Lean.mkConst ``Unit) d .default, Lean.mkConst ``Slot.mk]
def viaCase (w : Window) (d : Slot) : Slot := swapped% w d
theorem by_case_name (w : Window) (d : Slot) (h : w = .between 1 2) : (viaCase w d).«end» = 1 := by subst h; rfl

def Small.{«until»} (_ : Int) : Prop := ∀ x y : PUnit.{«until»}, x = y
theorem by_universe (r : Rule) (h : r = .always) : Small.{1} 0 ∧ r = .always := ⟨fun _ _ => rfl, h⟩

/-- In the namespace `Nat` a function of Lean's own prints without its prefix. -/
theorem _root_.Nat.by_function (p : Plan) (f : Int → Int) (h : Nat.repeat f 3 0 = 7 ∧ p = .weekly 3) : Nat.repeat f 3 0 = 7 := h.1

theorem no_word (g : Grants) (h : g.«from:all» = true) : g.«from:all» = true := h

end PropertyFixtures.FieldsByHand
