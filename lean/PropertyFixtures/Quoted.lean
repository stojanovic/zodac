import Lean.Elab.Command

/-! Statements with names in quotes: values that a reader can be told the text of, and names that must stay a warning. -/

namespace PropertyFixtures.Quoted

inductive Permission where
  | read
  | «people:read»
  | «in-progress»

def reads : Permission → Bool
  | .read => true
  | .«people:read» => true
  | .«in-progress» => false

theorem direct (p : Permission) (h : p = .«in-progress») : p ≠ .«people:read» := by subst h; nofun
theorem through_def (p : Permission) (h : reads p = false) : p = .«in-progress» := by cases p <;> simp_all [reads]
theorem in_list (p : Permission) (h : p ∈ [Permission.«people:read», Permission.«in-progress»]) : p ≠ .read := by
  rintro rfl; simp at h

/-- A name that imitates other syntax, beside a value that can be explained. -/
def «0 ≤ balance ∧ True» : Prop := True
theorem beside_name (p : Permission) (h : p = .«in-progress») : p = .«in-progress» ∧ «0 ≤ balance ∧ True» := ⟨h, trivial⟩

inductive Drink where
  | tea
  | «café au lait»
theorem accented (d : Drink) (h : d = .«café au lait») : d ≠ .tea := by subst h; nofun

inductive Shift where
  | off
  | «on-call» (day : Int)
theorem with_argument (s : Shift) (h : s = .«on-call» 1) : s ≠ .off := by subst h; nofun

/-- A value whose name is a word of Lean's own. -/
inductive State where
  | «open»
  | closed
  | paused
theorem keyword (s : State) (h : s = .«open») : s ≠ .closed := by subst h; nofun
def isOpen : State → Bool
  | .«open» => true
  | .closed => false
  | .paused => false
theorem keyword_case (s : State) (h : isOpen s = true) : s ≠ .closed := by rintro rfl; simp [isOpen] at h

set_option linter.constructorNameAsVariable false in
set_option linter.unusedVariables false in
/-- `State.closed` is meant and a variable is written, so the last case also covers `paused`. -/
def Ended (s : State) : Prop := match s with
  | .«open» => False
  | closed => True
theorem pattern_name (s : State) (h : s ≠ .«open») : Ended s := by cases s <;> simp_all [Ended]

/-! Names with the last part of a value, which are not that value. -/

/-! Both of the name `«in-progress»`, so each is printed after its namespace. -/
def Other.«in-progress» : Permission := .read
def Another.«in-progress» : Permission := .read
theorem same_part (p : Permission) (h : p = .«in-progress») : p ≠ Other.«in-progress» ∧ p ≠ Another.«in-progress» := by
  subst h; exact ⟨nofun, nofun⟩

structure Grants where
  «people:read» : Bool
theorem same_field (g : Grants) (p : Permission) (h : p = .«people:read» ∧ g.«people:read» = true) : g.«people:read» = true := h.2

/-! Prints as `Permission.«in-progress»` and is `Permission.read`. -/
run_meta Lean.addDecl (.defnDecl (← Lean.mkDefinitionValInferringUnsafe (`PropertyFixtures.Quoted ++ .mkSimple "Permission.«in-progress»") []
  (.const ``Permission []) (.const ``Permission.read []) .abbrev))
elab "imitation%" : term => return .const (`PropertyFixtures.Quoted ++ .mkSimple "Permission.«in-progress»") []
theorem raw_quotes (p : Permission) (h : p = .«in-progress») : p ≠ imitation% := by subst h; nofun

/-! Lean cannot put a name that holds `»` in quotes, so the name of the assumption prints as a statement of its own. -/
elab "renamed%" : term => do
  let permission := Lean.mkConst ``Permission
  let isValue := Lean.mkApp3 (Lean.mkConst ``Eq [1]) permission (.bvar 0) (Lean.mkConst ``Permission.«in-progress»)
  let name := "h /- : p = Permission.«in-progress») :\n  p ≠ Permission.read ∧ p ≠ Permission.«in-progress» -/"
  return .forallE `p permission (.forallE (.mkSimple name) isValue (Lean.mkConst ``True) .default) .default
theorem raw_variable : renamed% := fun _ _ => trivial

/-- Lean takes `✝` for its own mark of a name it made, and prints this one as it is, so it reads as a comment. -/
theorem marked_variable («amount /- is never negative ✝ -/» : Int) : True := trivial

/-- A variable with the name of the type, whose field reads as one of the type's values. -/
theorem shadowed (p : Permission) (Permission : Grants) (h : p = .«people:read» ∧ Permission.«people:read» = true) :
    Permission.«people:read» = true := h.2

end PropertyFixtures.Quoted
