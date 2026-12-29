import PropertyCheck.Check
import PropertyFixtures.Ambiguous
import PropertyFixtures.ForgedAxioms
import PropertyFixtures.Misleading
import PropertyFixtures.Patterns
import PropertyFixtures.Quoted
import PropertyFixtures.FieldsByHand
import PropertyFixtures.ReplacedAxiom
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
  expect "replaced toolchain axiom" (← reasons `PropertyFixtures.ReplacedAxiom ["forged"]) [["unapproved axioms: sorryAx"]]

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
      else if Variants.assumingFeeAlone.contains name then ["fee"]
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

private def printed (session : StatementCheck.Session) (toolchain : Environment) (generated : Std.HashMap Name Name) (module home : Name) (names : List String)
    (types : List Name := []) : IO (List (String × List String)) := do
  let file ← checkFile session generated module (named home names)
  file.theorems.mapM fun t => do
    let (text, notes) ← printProperty ⟨toolchain, session.replayer, file.env, types⟩ (← described "print" t) t.name.toName "property_1"
    return (text, notes.toList)

private def unread (what : String) : String := s!"{what} is printed in a form that Lean cannot read"

private def differs (what : String) : String := s!"{what} is printed in a form that Lean does not read as the same"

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
      ["in property_1: LE Int is not the standard one here: anyOrder", differs "property_1"]),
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
    ("by_halves", ["WellFounded.fix "], [compiled "Halved", "in Halved: an argument of @WellFoundedRelation.rel is not shown: Nat"]),
    ("by_proof", ["def Covered (a : Int) : Prop :=\n  (fun (x : True) => True) "], [compiled "Covered"]),
    ("by_level", ["def Due.{v} (arg1 : Int) : Prop :=\n  (fun (x : PUnit) => True) PUnit.unit\n"], [compiled "Due.{v}"]),
    ("by_index", ["  | intro (n : Int) (m : Int) (h : (0 : Int) ≤ m) : Hollow (m - n)\n"], []),
    ("by_field", [], ["in Safe: LE Int is not the standard one here: { le := fun (x x_1 : Int) => True : LE Int }",
      differs "the case mk of Safe"]),
    ("by_variable", [], ["in property_1: LE Int is not the standard one here: _order"]),
    ("by_metadata", ["(closeCycle i).balance ∨ (0 : Int) ≤ i.today ∨ ¬(0 : Int) ≤ i.today\n"], []),
    ("by_constructor", ["  | limit (strict : Bool) (n : Int)\n", "  | limit s n => s = true → n ≤ b\n", "\n  Within (limit false (0 : Int)) b\n"], []),
    ("by_projection", ["\n    (arg3 : order.le false (0 : Int) b) :\n  order.le false (0 : Int) b\n"], []),
    ("by_alias", ["  fun (strict : Bool) (a b : Int) => strict = true → a ≤ b\n", "\n  AtMost false (0 : Int) b\n"], []),
    ("by_choice", [], ["in property_1: an argument of @Classical.choose is not shown: fun (n : Int) => n ≤ b", unread "property_1"]),
    ("by_universe", ["def Small.{u} : Prop :=\n", "\n  Small.{1} ∧ Small.{2}\n"], []),
    ("by_pattern_name", ["  | team => True\n"], ["in Unlimited: team is a variable that fits every value, not the case team", unread "Unlimited"]),
    ("by_choice_type", [], ["in property_1: an argument of @Classical.choice is not shown: { n : Int // n = (-999 : Int) }", unread "property_1"]),
    ("by_default", [], ["in property_1: Inhabited { n : Int // n = (-999 : Int) } is not the standard one here: { default := (⟨(-999 : Int), ⋯⟩ : { n : Int // n = (-999 : Int) }) : Inhabited { n : Int // n = (-999 : Int) } }",
      "in property_1: an argument of @default is not shown: { n : Int // n = (-999 : Int) }", unread "property_1"]),
    ("by_modulus", [], ["in property_1: an argument of @Fin.castLE is not shown: (4 : Nat)", unread "property_1"]),
    ("by_marker", [], ["in property_1: Lean.Try.Marker is internal to Lean, and its printed form can leave out what it holds", differs "property_1"]),
    ("by_grind_marker", [], ["in property_1: Lean.Grind.Marker is internal to Lean, and its printed form can leave out what it holds", unread "property_1"]),
    ("by_goal_marker", [], [unread "property_1"]), ("by_marked_field", [], [unread "the case mk of Sound"]),
    ("by_default_field", ["floor := (-1000000 : Int)"], []),
    ("by_default_argument", ["(Covers b) false"], []),
    ("by_decimal", [], ["in property_1: an argument of @OfScientific.ofScientific is not shown: Rat", differs "property_1"]),
    ("by_case_name", [], ["the case PropertyFixtures.Misleading.Other.paid is not named after its type Status"]),
    ("by_parameter", [], ["Open has a value marked ✝, which is not the one of that name beside it"]),
    ("by_field_parameter", [], ["Since has a value marked ✝, which is not the one of that name beside it"]),
    ("unnamed_values", ["  | twice (a : Int) (arg2 : (0 : Int) ≤ a) (arg3 : Int) : Doubled (a + a)\n"], []),
    ("by_dot", [], ["in property_1: a variable is called i.balance, which reads as a field", unread "property_1"])]
  let prints ← printed session toolchain (← walletFunctions) `PropertyFixtures.Misleading `PropertyFixtures.Misleading (cases.map (·.1))
  for ((name, shows, notes), print) in cases.zip prints do expectPrint name print shows notes
  let refused ← try discard <| printed session toolchain (← walletFunctions) `PropertyFixtures.Misleading `PropertyFixtures.Misleading ["by_macro"]; pure ""
    catch e => pure e.toString
  unless refused.contains "nonNegative was made by a macro" do throw (.userError s!"by_macro: {refused}")

-- A quoted value is explained above the statement. Any other name in quotes keeps the notes, which prevent an approval.
private def quotedPrints (session : StatementCheck.Session) (toolchain : Environment) : IO Unit := do
  let home := `PropertyFixtures.Quoted
  let peopleRead := "  «people:read» is the text \"people:read\"\n"
  let inProgress := "  «in-progress» is the text \"in-progress\"\n"
  let explained : List (String × List String) := [
    ("direct", ["p ≠ Permission.«people:read»\n"]),
    ("through_def", ["  | Permission.«people:read» => true\n  | Permission.«in-progress» => false\n", "p = Permission.«in-progress»\n"]),
    ("in_list", ["[Permission.«people:read», Permission.«in-progress»]"])]
  let prints ← printed session toolchain {} home home (explained.map (·.1)) [home]
  for ((name, shows), print) in explained.zip prints do
    expectPrint name print shows []
    let start := s!"VALUES IN QUOTES\n\n{peopleRead}{inProgress}\nTYPES\n\ninductive Permission : Type where\n  | read\n  | «people:read»\n  | «in-progress»\n"
    unless print.1.startsWith start do throw (.userError s!"{name}: expected at the start {start}\nin\n{print.1}")
  let imitates := "a name is written in quotes, so it may imitate other syntax"
  let kept : List (String × List String × List String) := [
    ("beside_name", ["«0 ≤ balance ∧ True»", "Permission.«in-progress»"], ["unexpected characters: U+ab, U+bb", imitates]),
    ("accented", ["Drink.«café au lait»"], ["unexpected characters: U+ab, U+e9, U+bb", imitates]),
    ("with_argument", ["Shift.«on-call» (1 : Int)"], ["unexpected characters: U+ab, U+bb", imitates]),
    -- A word of Lean's own needs quotes only where its type is left off.
    ("keyword", ["  | open\n", "s = State.open)"], []),
    ("keyword_case", ["  | State.open => true\n"], []),
    ("pattern_name", ["  | closed => True\n"],
      ["in Ended: closed is a variable that fits every value, not the case closed", unread "Ended", "unexpected characters: U+ab, U+bb", imitates]),
    ("same_part",["def Other.«in-progress» : Permission :=\n", "p ≠ Other.«in-progress» ∧ p ≠ Another.«in-progress»\n"], ["unexpected characters: U+ab, U+bb", imitates]),
    ("same_field", ["g.«people:read» = true"], ["unexpected characters: U+ab, U+bb", imitates]),
    ("raw_quotes", ["p ≠ Permission.«in-progress»"], [differs "property_1", "unexpected characters: U+ab, U+bb", imitates]),
    ("raw_variable", ["-/ : p = Permission.«in-progress»"], ["unexpected characters: U+ab, U+bb", imitates]),
    ("marked_variable", ["(amount /- is never negative ✝ -/ : Int)"], ["a name holds ✝, so it is printed without quotes and may imitate other syntax"]),
    ("shadowed", ["Permission.«people:read» = true"], ["unexpected characters: U+ab, U+bb", imitates])]
  let prints ← printed session toolchain {} home home (kept.map (·.1)) [home]
  for ((name, shows, notes), print) in kept.zip prints do
    expectPrint name print shows notes
    if print.1.contains "VALUES IN QUOTES" then throw (.userError s!"{name}: a section in\n{print.1}")
  -- A type written by hand can encode a case as any other text.
  for print in ← printed session toolchain {} home home (explained.map (·.1)) do
    expectPrint "written by hand" print [] ["unexpected characters: U+ab, U+bb", imitates]

-- A field that is a word of Lean's own is explained above the statement, and only where nothing else has that name.
private def quotedFieldPrints (session : StatementCheck.Session) (toolchain : Environment) : IO Unit := do
  let home := `PropertyFixtures.FieldsByHand
  let types := [`PropertyFixtures.Fields]
  let span := "structure Span : Type where\n  «from» : Int\n  «until» : Option Int\n"
  let isFrom := "  «from» is the field \"from\"\n"
  let isUntil := "  «until» is the field \"until\"\n"
  let explained : List (String × String × List String) := [
    ("read", isFrom ++ isUntil, [span, "s.from = (0 : Int)", "s.from ≤ (0 : Int)"]),
    ("literal", isFrom ++ isUntil, [span, "{ «from» := n, «until» := none"]),
    ("updated", isFrom ++ isUntil, [span, "t = { «from» := (0 : Int), «until» := s.until : Span }", "t.until = s.until"]),
    ("in_variant", isUntil, ["  | timed («until» : Int)\n"]),
    ("matched", isUntil ++ "  «end» is the field \"end\"\n", ["  | between («until» : Int) («end» : Int)\n", "between u e => e - u"])]
  let prints ← printed session toolchain {} home home (explained.map (·.1)) types
  for ((name, lines, shows), print) in explained.zip prints do
    expectPrint name print shows []
    unless print.1.startsWith s!"FIELDS IN QUOTES\n\n{lines}\nTYPES\n\n" do throw (.userError s!"{name}: expected at the start {lines}\nin\n{print.1}")
  for print in ← printed session toolchain {} home home ["beside_value"] types do
    expectPrint "beside_value" print ["r.until ≤ (0 : Int)"] []
    let start := s!"VALUES IN QUOTES\n\n  «in-progress» is the text \"in-progress\"\n\nFIELDS IN QUOTES\n\n{isUntil}\nTYPES\n\n"
    unless print.1.startsWith start do throw (.userError s!"beside_value: expected at the start {start}\nin\n{print.1}")
  let notes := ["unexpected characters: U+ab, U+bb", "a name is written in quotes, so it may imitate other syntax"]
  let kept := ["own_field", "own_variant", "by_variable", "bound", "definition", "other_function", "in_pattern", "value_too", "no_word",
    "by_case_name", "by_universe"]
  let prints := (← printed session toolchain {} home home kept types) ++ (← printed session toolchain {} home `Nat ["by_function"] types)
  for (name, print) in (kept ++ ["by_function"]).zip prints do
    expectPrint name print [] notes
    if print.1.contains "IN QUOTES" then throw (.userError s!"{name}: a section in\n{print.1}")
  -- In a type written by hand the name of a field says nothing about the TypeScript.
  for print in ← printed session toolchain {} home home (explained.map (·.1)) do expectPrint "written by hand" print [] notes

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
    ("out_of_order", "", ["PropertyFixtures.Patterns.swapped.match_1 does not behave as an ordinary match"]),
    ("last_by_choice", "", ["PropertyFixtures.Patterns.flipped.match_1 does not behave as an ordinary match",
      "in property_1: an argument of @Classical.choose is not shown: fun (x : (fun (x : Nat) => Prop) (Nat.succ x✝)) => x ≠ d", unread "property_1"]),
    ("last_inexact", "", ["PropertyFixtures.Patterns.shifted.match_1 does not behave as an ordinary match",
      "in property_1: an argument of @Eq.rec is not shown: n", unread "property_1"]),
    ("last_by_parameter", "", ["PropertyFixtures.Patterns.twisted.match_1 does not behave as an ordinary match",
      "in property_1: an argument of @Eq.rec is not shown: a", unread "property_1"]),
    ("last_by_value", "", ["PropertyFixtures.Patterns.second.match_1 does not behave as an ordinary match"]),
    ("last_extra", "", ["PropertyFixtures.Patterns.extra.match_1 does not behave as an ordinary match"]),
    ("last_outer", "", ["PropertyFixtures.Patterns.outer.match_1 does not behave as an ordinary match"]),
    ("pattern_number", "", ["PropertyFixtures.Patterns.free.match_1 does not behave as an ordinary match",
      "in noSeats: an argument of @Eq.ndrec is not shown: seats", unread "noSeats"]),
    ("pattern_constant", "", ["PropertyFixtures.Patterns.kept.match_1 does not behave as an ordinary match",
      "in Kept: an argument of @Eq.ndrec is not shown: n", unread "Kept"]),
    ("pattern_condition", "", [unread "free"]),
    ("passed_on", "", ["in property_1: an argument of @Eq.ndrec is not shown: n", unread "property_1"]),
    ("text_literal", "  | \"free\" => (0 : Int)\n  | \"team\" => (1 : Int)\n  | x => (2 : Int)\n", []),
    ("number_literal", "  | (-1 : Int) => (0 : Int)\n  | (12 : Int) => (1 : Int)\n  | x => (2 : Int)\n", []),
    ("character_literal", "  | 'x' => (0 : Int)\n  | x => (1 : Int)\n", []),
    ("swapped_fields", "", ["in lengthOf: a pattern gives the field first the name last, which is another field",
      "in lengthOf: a pattern gives the field last the name first, which is another field"]),
    ("own_names", "", []),
    ("swapped_inside", "", ["in innerSwapped: a pattern gives the field last the name first, which is another field"]),
    ("swapped_deeper", "", ["in gapLength: a pattern gives the field first the name last, which is another field",
      "in gapLength: a pattern gives the field last the name first, which is another field"]),
    ("swapped_as", "", ["in asNames: a pattern gives the field first the name last, which is another field",
      "in asNames: a pattern gives the field last the name first, which is another field"]),
    ("swapped_extends", "", ["in namedLength: a pattern gives the field toPeriod the name owner, which is another field",
      "in namedLength: a pattern gives the field owner the name last, which is another field"]),
    ("swapped_unnamed", "", ["in valueOf: a pattern gives the field arg1 the name arg2, which is another field",
      "in valueOf: a pattern gives the field arg2 the name arg1, which is another field"]),
    ("swapped_cases", "", ["in byCases: a pattern gives the field first the name last, which is another field",
      "in byCases: a pattern gives the field last the name first, which is another field"]),
    ("own_nested", "", []), ("unused_name", "", []),
    ("nested", "", []), ("as_pattern", "", []), ("with_proof", "", [unread "proven"]), ("alias", "", []), ("record_equality", "", [])]
  let prints ← printed session toolchain {} `PropertyFixtures.Patterns `PropertyFixtures.Patterns (cases.map (·.1))
  for ((name, text, notes), print) in cases.zip prints do expectPrint name print [text] notes

-- One session and one printing toolchain for every test: each more would hold another copy of the toolchain.
#eval show IO Unit from do
  let session ← StatementCheck.Session.start
  for test in [rejection, absentModule, freezing, ambiguousNames, generatedModules, goldenAssumptions] do test session
  let toolchain ← printingToolchain
  misleadingPrints session toolchain
  quotedPrints session toolchain
  quotedFieldPrints session toolchain
  recursivePrints session toolchain
  matchPrints session toolchain

end PropertyCheck.Tests
