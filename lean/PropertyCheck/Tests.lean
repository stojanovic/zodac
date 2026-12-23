import PropertyCheck.Check
import PropertyFixtures.Ambiguous
import PropertyFixtures.ForgedAxioms
import PropertyFixtures.Misleading
import PropertyFixtures.Patterns
import PropertyFixtures.Variants
import Golden.CreditWallet.Properties

/-! Every check here loads the fixture the way the executable does, from its built module. -/

open Lean

namespace PropertyCheck.Tests

private def expect [BEq α] [Repr α] (label : String) (actual expected : α) : IO Unit := do
  unless actual == expected do throw (.userError s!"{label}: expected {repr expected}, got {repr actual}")

private def named (home : Name) (names : List String) : List String := names.map fun n => s!"{home}.{n}"

private def described (label : String) (t : Checked) : IO Description := do
  let some d := t.description | throw (.userError s!"{label}: {t.name} has no description: {t.reasons}")
  return d

/-! ## Rejection -/

private def rejection (session : StatementCheck.Session) : IO Unit := do
  let reasons (module : Name) (names : List String) : IO (List (List String)) := do
    return (← checkFile session {} module (named module names)).theorems.map (·.reasons)
  let cheat := "unapproved axioms: PropertyFixtures.Rejected.cheat"
  -- `accepted` first and last: a rejected theorem changes nothing for the ones after it.
  expect "rejected" (← reasons `PropertyFixtures.Rejected
      ["accepted", "sorried", "by_axiom", "axiom_in_helper", "by_native_decide", "unchecked", "not_a_theorem", "absent", "accepted"])
    [[], ["unapproved axioms: sorryAx"], [cheat], [cheat],
      ["unapproved axioms: PropertyFixtures.Rejected.by_native_decide._native.native_decide.ax_1_1"],
      ["proof does not pass the kernel"], ["not a theorem"], ["missing theorem"], []]
  expect "forged axiom record" (← reasons `PropertyFixtures.ForgedAxioms ["forged"]) [[cheat]]

-- A file that cannot be loaded leaves the session usable.
private def absentModule (session : StatementCheck.Session) : IO Unit := do
  let failed ← try discard <| checkFile session {} `PropertyFixtures.Absent []; pure false catch _ => pure true
  expect "absent module" failed true
  let file ← checkFile session {} `PropertyFixtures.Rejected ["PropertyFixtures.Rejected.accepted"]
  expect "after an absent module" (file.theorems.map (·.reasons)) [[]]

/-! ## Freezing -/

open PropertyFixtures in
private def freezing (session : StatementCheck.Session) : IO Unit := do
  let home := `PropertyFixtures.Variants
  let copies := "base" :: Variants.variants.map (·.name)
  let generated := copies.flatMap fun copy => Variants.generated.map fun f => (home ++ .mkSimple copy ++ .mkSimple f, home)
  let texts (copy : String) : IO (List (String × String × List (String × String))) := do
    let file ← checkFile session (.ofList generated) home (named (home ++ .mkSimple copy) Variants.theorems)
    let same (text : String) := text.replace s!"Variants.{copy}." "Variants."
    file.theorems.zip Variants.theorems |>.mapM fun (t, name) => do
      expect s!"{copy}: {name}" t.reasons []
      let d ← described copy t
      return (name, same d.text, d.assumed.toList.map fun (n, text) => (n.getString!, same text))
  let base ← texts "base"
  for (name, _, assumed) in base do
    expect s!"what {name} assumes" (assumed.map (·.1)) <|
      if Variants.assumingFee.contains name then ["fee", "isAmount", "isValid"]
      else if Variants.assuming.contains name then ["isAmount", "isValid"]
      else if Variants.assumingRest.contains name then ["rest"] else []
  for v in Variants.variants do
    let pairs := base.zip (← texts v.name)
    let differing (part : String × String × List (String × String) → String × List (String × String)) :=
      pairs.filterMap fun (old, new) => if part old == part new then none else some old.1
    expect s!"{v.name}: frozen texts that moved" (differing fun (_, text, _) => (text, [])) v.moved
    expect s!"{v.name}: assumptions that moved" (differing fun (_, _, assumed) => ("", assumed)) v.assumesMoved
  -- Each assumption holds its own body only, so the one that changed is the one named.
  let assumptionsOf (all : List (String × String × List (String × String))) := ((all.find? (·.1 == "hypothesis")).map (·.2.2)).getD []
  let moved := ((assumptionsOf base).zip (assumptionsOf (← texts "noAmount"))).filterMap fun (old, new) => if old == new then none else some old.1
  expect "functions that moved with isAmount" moved ["isAmount"]

-- Every statement of the fixture means something else, whatever its constants are called.
private def ambiguousNames (session : StatementCheck.Session) : IO Unit := do
  let names := ["variable_bound", "variable_x0", "variable_quoted", "binder_kept", "binder_named", "literal_text", "literal_named"]
  let file ← checkFile session {} `PropertyFixtures.Ambiguous (named `PropertyFixtures.Ambiguous names)
  let texts ← file.theorems.mapM fun t => return (← described "ambiguous" t).text
  expect "distinct frozen texts" texts.eraseDups.length names.length

-- A function counts as generated only in the module its AST belongs to. Anywhere else it is written by content.
private def generatedModules (session : StatementCheck.Session) : IO Unit := do
  let home := `PropertyFixtures.Variants
  let kinds (generated : List (Name × Name)) : IO (List (String × String)) := do
    let file ← checkFile session (.ofList generated) home [s!"{home}.base.claimed"]
    let [t] := file.theorems | throw (.userError "expected one theorem")
    return (← described "claimed" t).items.toList.map fun i => (i.name.getString!, i.kind)
  let types := [("Spend", "inductive"), ("amount", "def")]
  let isValid := home ++ `base.isValid
  expect "generated" (← kinds [(isValid, home)]) (types ++ [("isValid", "generated")])
  expect "of another module" (← kinds [(isValid, `Golden.Purchase)])
    ([("Spend", "inductive"), ("amount", "def"), ("day", "def"), ("isAmount", "def"), ("isValid", "def")])

/-! ## The golden properties -/

private def walletFunctions : IO (Std.HashMap Name Name) := do
  let mut known := {}
  for part in ["Money", "Rules", "Wallet", "Cycles"] do
    let m := `Golden.CreditWallet ++ .mkSimple part
    for f in (← Ast.Module.load s!"Golden/CreditWallet/{part}.ast.json").functions do known := known.insert (.str m f.name) m
  return known

private def goldenAssumptions (session : StatementCheck.Session) : IO Unit := do
  let file ← checkFile session (← walletFunctions) `Golden.CreditWallet.Properties
    (named `Golden.CreditWallet ["valid_cycle", "unspentCarry_append_single", "balance_identity", "closeCycles_iterates"])
  let assumed ← file.theorems.mapM fun t => do
    expect t.name t.reasons []
    return (← described "golden" t).assumed.toList.map (·.1.toString)
  let valid := ["Golden.CreditWallet.Money.isAmount", "Golden.CreditWallet.Money.maxAmount", "Golden.CreditWallet.Rules.isValidLastDay"]
    ++ named `Golden.CreditWallet.Wallet ["isValid", "isValidSpend", "maxCycleLength", "maxSpends"]
  expect "assumed across modules" assumed [valid, ["Golden.CreditWallet.Wallet.countsAgainstCarry"], [], []]

/-! ## Printing -/

private def printed (session : StatementCheck.Session) (toolchain : Environment) (generated : Std.HashMap Name Name) (module home : Name) (names : List String) :
    IO (List (String × List String)) := do
  let file ← checkFile session generated module (named home names)
  file.theorems.mapM fun t => do
    let (text, notes) ← printProperty ⟨toolchain, session.replayer, file.env⟩ (← described "print" t) t.name.toName "property_1"
    return (text, notes.toList)

private def expectPrint (label : String) (actual : String × List String) (shows : List String) (notes : List String) : IO Unit := do
  for part in shows do
    unless actual.1.contains part do throw (.userError s!"{label}: expected {part}\nin\n{actual.1}")
  expect s!"{label}: notes" actual.2 notes

-- Whatever a statement's source looks like, what it means is in sight or a note says what to distrust.
private def misleadingPrints (session : StatementCheck.Session) (toolchain : Environment) : IO Unit := do
  let compiled (f : String) := s!"{f} is recursive and is shown in compiled form"
  let cases : List (String × List String × List String) := [
    ("by_notation", ["\n    (i : CycleInput) :\n  True\n"], []),
    ("by_unexpander", ["def Never (arg1 : Prop) : Prop :=\n  True\n", "\n  Never ((0 : Int) ≤ (closeCycle i).balance)\n"], []),
    ("by_instance", ["def anyOrder : LE Int :=\n  { le := fun (x x_1 : Int) => True : LE Int }\n"],
      ["in property_1: LE Int is not the standard one here: anyOrder"]),
    ("by_implicit", ["def AtLeast (strict : Bool) (a : Int) (b : Int) : Prop :=\n  strict = true → b ≤ a\n",
      "\n  AtLeast false (closeCycle i).balance (0 : Int)\n"], []),
    ("by_match", ["\n  (fun (x : Nat) => True) n\n"], ["PropertyFixtures.Misleading.pick.match_1 does not behave as an ordinary match"]),
    ("by_name", ["\n  «0 ≤ balance ∧ True»\n"],
      ["unexpected characters: U+ab, U+bb", "a name is written in quotes, so it may imitate other syntax"]),
    ("by_shadow", ["def PropertyFixtures.Misleading.isValid (arg1 : CycleInput) : Bool :=\n  true\n",
      "\n  PropertyFixtures.Misleading.isValid i = Golden.CreditWallet.Wallet.isValid i ∨"], []),
    ("by_equation", ["def Allowed (arg1 : Int) : Prop :=\n  True\n"], [compiled "Allowed"]),
    ("by_each_other", ["def Paid (arg1 : Int) : Prop :=\n  True\n", "def Settled (arg1 : Int) : Prop :=\n  True\n"],
      [compiled "Paid", compiled "Settled"]),
    ("by_step", ["def Counted (n : Nat) : Prop :=\n  Nat.rec "], [compiled "Counted"]),
    ("by_halves", ["WellFounded.fix "], [compiled "Halved"]),
    ("by_proof", ["def Covered (a : Int) : Prop :=\n  (fun (x : True) => True) "], [compiled "Covered"]),
    ("by_level", ["def Due (arg1 : Int) : Prop :=\n  (fun (x : PUnit) => True) PUnit.unit\n"], [compiled "Due"])]
  let prints ← printed session toolchain (← walletFunctions) `PropertyFixtures.Misleading `PropertyFixtures.Misleading (cases.map (·.1))
  for ((name, shows, notes), print) in cases.zip prints do expectPrint name print shows notes

-- Recursive helpers print as their source, by structural and by well-founded recursion, with one parameter and with two.
private def recursivePrints (session : StatementCheck.Session) (toolchain : Environment) : IO Unit := do
  let cases : List (String × String) := [
    ("stepped", "def steps (arg1 : Nat) (arg2 : Spend) : Spend :=\n  match arg1, arg2 with\n  | (0 : Nat), s => s\n  | Nat.succ k, s => steps k (step s)\n"),
    ("halved", "def halve (n : Nat) : Nat :=\n  if n < (2 : Nat) then n else halve (n / (2 : Nat))\n"),
    ("looped", "def Loop (n : Nat) (s : Spend) : Prop :=\n  if isValid s = true then if n = (0 : Nat) then True else Loop (n / (2 : Nat)) s else True\n")]
  let prints ← printed session toolchain {} `PropertyFixtures.Variants `PropertyFixtures.Variants.base (cases.map (·.1))
  for ((name, text), print) in cases.zip prints do expectPrint name print [text] []

-- A `match` prints as one only when the first pattern that fits is chosen.
private def matchPrints (session : StatementCheck.Session) (toolchain : Environment) : IO Unit := do
  let cases : List (String × String × List String) := [
    ("wildcard", "def isFree (arg1 : Plan) : Bool :=\n  match arg1 with\n  | free => true\n  | x => false\n", []),
    ("overlapping", "  match arg1, arg2 with\n  | false, x => false\n  | x, false => false\n  | x, x_1 => true\n", []),
    ("deep", "  | Nat.succ (Nat.succ (Nat.succ n)) => everyThird n + (1 : Nat)\n", []),
    ("out_of_order", "", ["PropertyFixtures.Patterns.swapped.match_1 does not behave as an ordinary match"])]
  let prints ← printed session toolchain {} `PropertyFixtures.Patterns `PropertyFixtures.Patterns (cases.map (·.1))
  for ((name, text, notes), print) in cases.zip prints do expectPrint name print [text] notes

-- One session and one printing toolchain for every test: each more would hold another copy of the toolchain.
#eval show IO Unit from do
  let session ← StatementCheck.Session.start
  for test in [rejection, absentModule, freezing, ambiguousNames, generatedModules, goldenAssumptions] do test session
  let toolchain ← printingToolchain
  misleadingPrints session toolchain
  recursivePrints session toolchain
  matchPrints session toolchain

end PropertyCheck.Tests
