/-! Definitions by cases that must print as their source, and some that must not. -/

namespace PropertyFixtures.Patterns

inductive Plan where
  | free
  | team
  | company

def isFree : Plan → Bool
  | .free => true
  | _ => false
theorem wildcard (p : Plan) : isFree p = isFree p := rfl

def neither : Bool → Bool → Bool
  | false, _ => false
  | _, false => false
  | _, _ => true
theorem overlapping (a b : Bool) : neither a b = neither a b := rfl

def everyThird : Nat → Nat
  | 0 => 0
  | 1 => 0
  | 2 => 0
  | n + 3 => everyThird n + 1
theorem deep (n : Nat) : everyThird n = everyThird n := rfl

/-- Has the type of a matcher whose first two patterns overlap, and takes the second where both fit. -/
def swapped.match_1 {motive : Bool → Bool → Sort u} (a b : Bool) (first : (b : Bool) → motive false b)
    (second : (a : Bool) → motive a false) (last : (a b : Bool) → motive a b) : motive a b :=
  match a, b with
  | false, true => first true
  | false, false => second false
  | true, false => second true
  | true, true => last true true
theorem out_of_order (a b : Bool) : swapped.match_1 (motive := fun _ _ => Bool) a b (fun _ => true) (fun _ => false) (fun _ _ => false) = (!a && b) := by
  cases a <;> cases b <;> rfl

/-- Has the type of a matcher, and gives a value the last alternative does not: one that `choice` finds. -/
noncomputable def flipped.match_1 {motive : Nat → Sort u} (n : Nat) (zero : Unit → motive 0) (other : (n : Nat) → motive n) : motive n :=
  open Classical in
  Nat.casesOn (motive := fun n => motive n → motive n) n (fun _ => zero ()) (fun _ d => if h : ∃ x, x ≠ d then choose h else d) (other n)
theorem last_by_choice (n : Nat) : flipped.match_1 (motive := fun _ => Prop) n (fun _ => True) (fun _ => False) := by
  cases n with
  | zero => trivial
  | succ n =>
    have h : ∃ x : Prop, x ≠ False := ⟨True, by simp⟩
    show @dite Prop (∃ x : Prop, x ≠ False) (Classical.propDecidable _) (fun h => Classical.choose h) (fun _ => False)
    rw [dite_eq_left h]
    exact Classical.byContradiction fun no => Classical.choose_spec h (eq_false no)

/-- The last pattern is `n / 2`, which leaves two numbers `n` to choose from. -/
def shifted.match_1 {motive : Nat → Sort u} (n : Nat) (halved : (n : Nat) → motive (n / 2)) : motive n :=
  Nat.mul_div_cancel_left n (by decide : 0 < 2) ▸ halved (2 * n)
theorem last_inexact (n : Nat) : shifted.match_1 (motive := fun _ => Bool) n (fun n => n % 2 == 0) = shifted.match_1 (motive := fun _ => Bool) n (fun n => n % 2 == 0) := rfl

/-! Matchers whose only alternative has the right pattern, and still says something else. -/

/-- A parameter, which does not print, changes the result. -/
def twisted.match_1 {twist : (a : Sort u) → a → a} {motive : Int → Sort u} (n : Int) (alt : (n : Int) → motive n) : motive n :=
  twist (motive n) (alt n)
theorem last_by_parameter (n : Int) :
    twisted.match_1 (motive := fun _ => Prop) (twist := fun a x => open Classical in if h : a = Prop then h ▸ True else x) n (fun b => 0 ≤ b) := by
  simp [twisted.match_1]

/-- So does something the match runs on. -/
def second.match_1 {motive : Int → ((a : Sort u) → a → a) → Sort u} (n : Int) (t : (a : Sort u) → a → a)
    (alt : (n : Int) → (t : (a : Sort u) → a → a) → motive n t) : motive n t := t _ (alt n t)
theorem last_by_value (n : Int) (t : (a : Type) → a → a) (h : t Prop (0 ≤ n)) : second.match_1 (motive := fun _ _ => Prop) n t (fun b _ => 0 ≤ b) := h

/-- A variable that the pattern does not have. -/
def extra.match_1 {motive : Int → Sort u} (n : Int) (alt : (n k : Int) → motive n) : motive n := alt n 7
theorem last_extra (n : Int) : extra.match_1 (motive := fun _ => Prop) n (fun _ b => 0 ≤ b) := by show (0 : Int) ≤ 7; decide

/-- A pattern that is the matcher's own argument and binds nothing. -/
def outer.match_1 {motive : Int → Sort u} (b : Int) (alt : Unit → motive b) : motive b := alt ()
theorem last_outer (n b : Int) (h : 0 ≤ b) : outer.match_1 (motive := fun _ => Prop) n (fun _ => 0 ≤ b) := h

/-! Patterns that print as another pattern. -/

/-- `0`, by an instance that makes it 7. -/
def free.match_1 {motive : Nat → Sort u} (n : Nat) (zero : Unit → motive (@OfNat.ofNat Nat (nat_lit 0) ⟨7⟩)) (other : (n : Nat) → motive n) : motive n :=
  if h : n = 7 then (by subst h; exact zero ()) else other n
def noSeats (seats : Nat) : Bool := free.match_1 (motive := fun _ => Bool) seats (fun _ => true) (fun _ => false)
theorem pattern_number : noSeats 0 = false := rfl

/-- `rest`, which reads as a variable and is 5. -/
def rest : Nat := 5
def kept.match_1 {motive : Nat → Sort u} (n : Nat) (five : Unit → motive rest) (all : (n : Nat) → motive n) : motive n :=
  if h : n = 5 then (by subst h; exact five ()) else all n
def Kept (n : Nat) : Prop := kept.match_1 (motive := fun _ => Prop) n (fun _ => True) (fun _ => False)
theorem pattern_constant : ¬ Kept 0 := id

/-- The first alternative is for 7 seats only, which its pattern does not say. -/
def only.match_1 {motive : Nat → Sort u} (n : Nat) (seven : (n : Nat) → n = 7 → motive n) (other : (n : Nat) → motive n) : motive n :=
  if h : n = 7 then seven n h else other n
def free (seats : Nat) : Bool := only.match_1 (motive := fun _ => Bool) seats (fun _ _ => true) (fun _ => false)
theorem pattern_condition : free 0 = false := rfl

/-- Passed on without its value, a matcher prints as a name. -/
def zero.match_1 {motive : Int → Sort u} (n : Int) (zero : Unit → motive 0) (other : (n : Int) → motive n) : motive n :=
  if h : n = 0 then (by subst h; exact zero ()) else other n
def choose (f : Int → (Unit → Prop) → (Int → Prop) → Prop) (n : Int) (p q : Prop) : Prop := f n (fun _ => p) (fun _ => q)
theorem passed_on (b : Int) (h : b = 0) : choose (zero.match_1 (motive := fun _ => Prop)) b True (0 < b) := by
  subst h; simp [choose, zero.match_1]

/-! Ordinary matches of other forms. -/

def planned (plan : String) : Int := match plan with
  | "free" => 0
  | "team" => 1
  | _ => 2
theorem text_literal (plan : String) : planned plan = planned plan := rfl
def seated (seats : Int) : Int := match seats with
  | -1 => 0
  | 12 => 1
  | _ => 2
theorem number_literal (seats : Int) : seated seats = seated seats := rfl
def marked (mark : Char) : Int := match mark with
  | 'x' => 0
  | _ => 1
theorem character_literal (mark : Char) : marked mark = marked mark := rfl

def pairs (xs : List (Nat × Option Int)) : Nat := match xs with
  | [] => 0
  | [(0, some 3)] => 1
  | (n + 2, _) :: _ => n
  | _ => 2
theorem nested (xs : List (Nat × Option Int)) : pairs xs = pairs xs := rfl

def named : Option Nat → Nat
  | none => 0
  | some k@(n + 1) => k + n
  | whole@(some 0) => whole.getD 1
theorem as_pattern (x : Option Nat) : named x = named x := rfl

def proven (x : Option Nat) : Nat := match h : x with
  | none => 0
  | some n => have : x = some n := h; n
theorem with_proof (x : Option Nat) : proven x = proven x := rfl

abbrev Cents := Int
theorem alias (a : Cents) : a + 0 = a := Int.add_zero a

structure Line where
  day : Int
  deriving DecidableEq
theorem record_equality (s : Line) (l : List Line) (_ : l.contains s) : (s == s) = true := by simp

/-! A variable with the name of another field of the same case. -/

structure Period where
  first : Int
  last : Int
def lengthOf (p : Period) : Int := match p with
  | ⟨last, first⟩ => last - first
theorem swapped_fields (p : Period) : lengthOf p = lengthOf p := rfl
def innerLength (p : Option Period) : Int := match p with
  | none => 0
  | some ⟨first, first'⟩ => first' - first
theorem own_names (p : Option Period) : innerLength p = innerLength p := rfl
def innerSwapped (p : Option (Period × Int)) : Int := match p with
  | none => 0
  | some (whole@⟨_, first⟩, n) => first + n + whole.last
theorem swapped_inside (p : Option (Period × Int)) : innerSwapped p = innerSwapped p := rfl

inductive Gap where
  | none
  | between (first last : Option Int)
def gapLength : Gap → Int
  | .between (some last) (some first) => last - first
  | _ => 0
theorem swapped_deeper (g : Gap) : gapLength g = gapLength g := rfl
def asNames (p : Period) : Int := match p with
  | ⟨x@last, y@first⟩ => last - first + 0 * x * y
theorem swapped_as (p : Period) : asNames p = asNames p := rfl
structure Named extends Period where
  owner : Int
def namedLength (n : Named) : Int := match n with
  | ⟨⟨a, owner⟩, last⟩ => owner - a + last
theorem swapped_extends (n : Named) : namedLength n = namedLength n := rfl
inductive Term where
  | lit : Int → Term
  | minus : Int → Int → Term
def valueOf : Term → Int
  | .lit n => n
  | .minus arg2 arg1 => arg1 - arg2
theorem swapped_unnamed (t : Term) : valueOf t = valueOf t := rfl
def byCases (p : Period) : Int := Period.casesOn p fun last first => last - first
theorem swapped_cases (p : Period) : byCases p = byCases p := rfl

structure Trip where
  outward : Period
  back : Period
/-- Each name is that of its own field, and one that is not used can have any. -/
def tripLength (t : Trip) : Int := match t with
  | ⟨⟨first, _⟩, ⟨_, last⟩⟩ => last - first
theorem own_nested (t : Trip) : tripLength t = tripLength t := rfl
def firstOf (p : Period) : Int := match p with
  | ⟨start, first⟩ => start
theorem unused_name (p : Period) : firstOf p = firstOf p := rfl

end PropertyFixtures.Patterns
