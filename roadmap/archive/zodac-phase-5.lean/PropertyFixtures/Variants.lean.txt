import Lean

/-!
One small property file and copies of it with one change each. A copy is the base text after some replacements,
elaborated in a namespace of its own, so apart from that namespace only the change can differ. The statements prove
nothing of interest: what matters is where they name `isValid`, and which edits move their frozen form.
-/

namespace PropertyFixtures.Variants

/-- The functions that stand for generated ones. Every other definition is hand-written. -/
def generated : List String := ["isAmount", "isValid", "fee", "rest"]

def base : String := "
structure Spend where
  amount : Int
  day : Int

def isAmount (n : Int) : Bool := 0 ≤ n && n ≤ 1000
def isValid (s : Spend) : Bool := isAmount s.amount && 0 ≤ s.day
def fee (s : Spend) : Int := s.amount + 1
def rest (s : Spend) : Spend := { s with amount := s.amount - 1 }

def step (s : Spend) : Spend := rest s
def steps : Nat → Spend → Spend
  | 0, s => s
  | k + 1, s => steps k (step s)
def halve (n : Nat) : Nat := if n < 2 then n else halve (n / 2)
termination_by n
decreasing_by omega
private def secret : Int := 1

def Guarded (s : Spend) : Prop := isValid s = true → fee s = fee s
def When (c : Bool) (p : Prop) : Prop := if c then p else True
def Loop (n : Nat) (s : Spend) : Prop := if isValid s then (if n = 0 then True else Loop (n / 2) s) else True
termination_by n
decreasing_by omega
def Valid := { s : Spend // isValid s = true }
structure Rule where
def Holds (rule : Membership Spend Rule) (s : Spend) : Prop := @Membership.mem Spend Rule rule Rule.mk s
def Flag := Bool
def Implies (le : LE Flag) (a b : Flag) : Prop := @LE.le Flag le a b
structure Verdict where
  ok : Bool
def Follows (le : LE Verdict) (a b : Verdict) : Prop := @LE.le Verdict le a b

theorem claimed (s : Spend) : isValid s = isValid s ∧ 0 ≤ s.amount * 0 := ⟨rfl, by simp⟩
theorem stepped (s : Spend) (k : Nat) : steps (k + 1) s = steps k (step s) := rfl
theorem halved (n : Nat) : halve n = halve n := rfl
theorem kept : secret = secret := rfl
theorem bounded (s : Spend) (h : 0 ≤ s.amount) : fee s = fee s := rfl

theorem hypothesis (s : Spend) (h : isValid s = true) : fee s = fee s := rfl
theorem nested (s : Spend) : s = s ∧ (isValid s = true → fee s = fee s) := ⟨rfl, fun _ => rfl⟩
theorem conditional (s : Spend) : if isValid s then fee s = fee s else True := by split <;> trivial
theorem matched (s : Spend) : match isValid s with | true => fee s = fee s | false => True := by split <;> trivial
theorem hidden (s : Spend) : Guarded s := fun _ => rfl
theorem passed (s : Spend) : When (isValid s) (fee s = fee s) := by unfold When; split <;> trivial
theorem looped (s : Spend) : Loop 0 s := by unfold Loop; split <;> trivial
theorem typed (v : Valid) : fee v.val = fee v.val := rfl
theorem filtered (l : List Spend) : ∀ s ∈ l.filter isValid, fee s = fee s := fun _ _ => rfl
theorem disjoined (s : Spend) : isValid s = false ∨ fee s = fee s := .inr rfl
theorem denied (s : Spend) : ¬ (isValid s = true ∧ fee s ≠ fee s) := fun h => h.2 rfl
theorem applied (s : Spend) : (if isValid s then fun x => 0 ≤ x * x else fun _ => True) (0 : Int) := by split <;> simp
theorem equivalent (s : Spend) : (isValid s = true ∧ fee s = fee s) ↔ isValid s = true := by simp
theorem equated (s : Spend) : (isValid s && fee s == fee s) = isValid s := by simp
theorem computed (s : Spend) : (!isValid s || fee s == fee s) = true := by simp
theorem wrapped (s : Spend) : some (!isValid s || fee s == fee s) = some true := by simp
theorem wrappedAnd (s : Spend) : some (isValid s && fee s != fee s) = some false := by simp
theorem wrappedCall (s : Spend) : some ([s].all fun s => !isValid s || fee s == fee s) = some true := by simp
theorem wrappedValue (s : Spend) : some (isValid s) = some (isValid s) := rfl
theorem belonging (s : Spend) : Holds ⟨fun _ s => isValid s = true → fee s = fee s⟩ s := fun _ => rfl
theorem renamed (s : Spend) : Implies ⟨fun a b => @Eq Bool a true → @Eq Bool b true⟩ (isValid s) (fee s == fee s) := fun _ => beq_self_eq_true _
theorem listed (s : Spend) : true ∈ [!isValid s, fee s == fee s] := by simp
theorem ordered (s : Spend) : [isValid s] ≤ [fee s == fee s] := by cases isValid s <;> simp <;> decide
theorem counted (s : Spend) : (isValid s).toNat ≤ (fee s == fee s).toNat := by cases isValid s <;> simp
theorem optional (s : Spend) : ((some s).filter isValid).map (fun s => fee s == fee s) ≠ some false := by simp
theorem placed (s : Spend) : @LE.le Int ⟨fun _ _ => Guarded s⟩ 0 0 := fun _ => rfl
theorem varied (s : Spend) (le : LE Int) (h : le = ⟨fun a b => a = 1 → b = 1⟩) : fee s ≤ fee s := by subst h; exact id
theorem judged (s : Spend) : Follows ⟨fun a b => a.ok = true → b.ok = true⟩ ⟨isValid s⟩ ⟨fee s == fee s⟩ := fun _ => beq_self_eq_true _
"

/-- The theorems that assume `isValid`. -/
def assuming : List String := ["hypothesis", "nested", "conditional", "matched", "hidden", "passed", "looped", "typed",
  "filtered", "disjoined", "denied", "applied", "equivalent", "equated", "computed", "wrapped", "wrappedAnd", "wrappedCall",
  "wrappedValue", "belonging", "renamed", "listed", "ordered", "counted", "optional", "placed", "judged"]

/-- The ones among them that hold their whole claim in a premise. -/
def assumingFee : List String := ["disjoined", "denied", "equivalent", "equated", "computed", "wrapped", "wrappedAnd", "wrappedCall",
  "belonging", "renamed", "listed", "ordered", "counted", "optional", "placed", "judged"]

/-- The ones that assume `fee` alone: `varied` compares by an order that a variable holds. -/
def assumingFeeAlone : List String := ["varied"]

/-- `stepped` passes `rest` to a recursive helper, which could choose a branch by it, so it counts as assumed. -/
def assumingRest : List String := ["stepped"]

def theorems : List String := ["claimed", "stepped", "halved", "kept", "bounded"] ++ assumingFeeAlone ++ assuming

/-- The base text after `replacements`, and the theorems whose frozen text and whose assumptions must then differ. -/
structure Variant where
  name : String
  replacements : List (String × String)
  moved : List String := []
  assumesMoved : List String := []

def variants : List Variant := [
  { name := "comments", replacements := [("theorem ", "/-- A note. -/\n\ntheorem   ")] },
  { name := "proof", replacements := [(":= rfl\ntheorem halved", ":= by\n  show steps k (step s) = _\n  rfl\ntheorem halved")] },
  { name := "terminationProof", replacements := [("decreasing_by omega\nprivate", "decreasing_by exact Nat.div_lt_self (by omega) (by omega)\nprivate")] },
  { name := "binders", replacements := [("def step (s : Spend) : Spend := rest s", "def step (other : Spend) : Spend := rest other"),
      ("hypothesis (s : Spend) (h : isValid s = true) : fee s = fee s", "hypothesis (other : Spend) (_ : isValid other = true) : fee other = fee other")] },
  { name := "order", replacements := [("theorem kept : secret = secret := rfl\n", ""), ("private def secret : Int := 1\n", ""),
      ("def steps :", "def another : Nat → Spend → Spend\n  | 0, s => s\n  | _ + 1, s => s\nprivate def secret : Int := 1\ntheorem kept : secret = secret := rfl\ndef steps :")] },
  { name := "claimedBody", replacements := [("amount := s.amount - 1", "amount := s.amount - 2")], assumesMoved := assumingRest },
  { name := "feeBody", replacements := [("s.amount + 1", "s.amount + 2")], assumesMoved := assumingFeeAlone ++ assumingFee },
  { name := "nothingValid", replacements := [("Bool := isAmount s.amount &&", "Bool := false && isAmount s.amount &&")], assumesMoved := assuming },
  { name := "noAmount", replacements := [("Bool := 0 ≤ n &&", "Bool := false && 0 ≤ n &&")], assumesMoved := assuming },
  { name := "stronger", replacements := [("(h : 0 ≤ s.amount)", "(h : 0 < s.amount)")], moved := ["bounded"] },
  { name := "reworded", replacements := [("(h : 0 ≤ s.amount)", "(h : s.amount ≥ 0)")], moved := ["bounded"] },
  { name := "helper", replacements := [("| 0, s => s\n", "| 0, s => step s\n")], moved := ["stepped"] },
  { name := "helperOfHelper", replacements := [("Spend := rest s", "Spend := rest (rest s)")], moved := ["stepped"] },
  { name := "recursiveHelper", replacements := [("if n < 2 then n else halve", "if n < 2 then 0 else halve")], moved := ["halved"] },
  { name := "privateHelper", replacements := [("secret : Int := 1", "secret : Int := 2")], moved := ["kept"] },
  { name := "field", replacements := [("  day : Int", "  date : Int"), ("s.day", "s.date")],
    moved := theorems.filter (!["halved", "kept"].contains ·), assumesMoved := assumingRest ++ assumingFeeAlone ++ assuming } ]

open Lean Elab Command

private partial def elabText (text : String) : CommandElabM Unit := do
  let input := Parser.mkInputContext text "<variant>"
  let rec go (parser : Parser.ModuleParserState) : CommandElabM Unit := do
    let scope ← getScope
    let context := { env := ← getEnv, options := scope.opts, currNamespace := scope.currNamespace, openDecls := scope.openDecls }
    let (stx, parser, messages) := Parser.parseCommand input context parser {}
    for message in messages.toList do throwError "{text}\n{message.data}"
    if Parser.isTerminalCommand stx then return
    elabCommand stx
    go parser
  go {}

set_option linter.all false in
run_cmd
  for v in { name := "base", replacements := [] : Variant } :: variants do
    let mut text := base
    for (old, new) in v.replacements do
      unless text.contains old do throwError "variant {v.name} has nothing to replace: {old}"
      text := text.replace old new
    elabText s!"namespace {v.name}\n{text}\nend {v.name}\n"

end PropertyFixtures.Variants
