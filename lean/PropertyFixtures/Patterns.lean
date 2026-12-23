/-! Definitions by cases that must print as their source, and one that must not. -/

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

end PropertyFixtures.Patterns
