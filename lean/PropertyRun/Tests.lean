import PropertyRun.Mutate
import PropertyRun.Fixtures
import Golden.Decision.Properties

/-! What `run` and `mutate` report, and that neither says more than it evaluated. -/

open Lean

namespace PropertyRun.Tests

private def expect (label : String) (actual expected : Json) : IO Unit := do
  unless actual == expected do throw (.userError s!"{label}: expected {expected.compress}, got {actual.compress}")

private def expectError (label : String) (act : IO α) (text : String) : IO Unit := do
  let message ← try discard act; pure "no error" catch e => pure e.toString
  unless message.contains text do throw (.userError s!"{label}: expected an error with '{text}', got: {message}")

/-- The named fields of a result line. -/
private def only (keys : List String) (line : List (String × Json)) : Json :=
  .mkObj (line.filter (keys.contains ·.1))

private def json (text : String) : IO Json := IO.ofExcept (Json.parse text)

private def request (text : String) : IO Request := do IO.ofExcept (Request.ofJson (← json text))

private unsafe def runFixture (env : Environment) (text : String) : IO (List (String × Json)) := do
  let requests ← resolveIn env `PropertyRun.Fixtures #[← request text]
  let some (name, r) := requests[0]? | throw (.userError "no request")
  runTheorem env 0 name r

private unsafe def fixtures (env : Environment) : IO Unit := do
  let counts := ["status", "held", "failed", "noPremise", "invalid"]
  -- A brand value its check rejects is never judged.
  let brand ← runFixture env "{\"theorem\":\"brand_binder\",\"inputs\":[[{\"$bigint\":\"3\"}],[{\"$bigint\":\"10\"}]]}"
  expect "brand" (only (counts ++ ["firstInvalid"]) brand) (← json "{\"status\":\"tested\",\"held\":1,\"failed\":0,\"noPremise\":0,\"invalid\":1,
    \"firstInvalid\":\"argument 0: {\\\"$bigint\\\":\\\"10\\\"} fails its brand's check\"}")
  let rejected ← runFixture env "{\"theorem\":\"brand_binder\",\"inputs\":[[{\"$bigint\":\"10\"}]]}"
  expect "only rejected values" (only ["status", "invalid"] rejected) (← json "{\"status\":\"untested\",\"invalid\":1}")
  let nothing ← runFixture env "{\"theorem\":\"brand_binder\",\"inputs\":[]}"
  expect "no inputs" (only counts nothing) (← json "{\"status\":\"untested\",\"held\":0,\"failed\":0,\"noPremise\":0,\"invalid\":0}")
  -- One case per input, in order.
  let cases ← runFixture env "{\"theorem\":\"guarded_conclusion\",\"each\":true,\"inputs\":[[{\"$bigint\":\"5\"},{\"$bigint\":\"0\"}],
    [{\"$bigint\":\"5\"},{\"$bigint\":\"2\"}],[{\"$bigint\":\"-5\"},{\"$bigint\":\"0\"}],[{\"$bigint\":\"5\"},7]]}"
  expect "each" (only (counts ++ ["cases"]) cases) (← json "{\"status\":\"tested\",\"held\":1,\"failed\":0,\"noPremise\":1,\"invalid\":1,\"cases\":[
    {\"outcome\":\"held\",\"conjunct\":\"a + b = a\",\"sides\":\"left {\\\"$bigint\\\":\\\"5\\\"}, right {\\\"$bigint\\\":\\\"5\\\"}\",
      \"parts\":[{\"conjunct\":\"a + b = a\",\"sides\":\"left {\\\"$bigint\\\":\\\"5\\\"}, right {\\\"$bigint\\\":\\\"5\\\"}\"}]},
    {\"outcome\":\"no-premise\"},{\"outcome\":\"no-premise\",\"hypothesis\":\"0 ≤ a\"},{\"outcome\":\"invalid\"}]}")
  -- An item that misses the premise, and a list without items, test nothing. A conjunct counts once per input.
  let items ← runFixture env "{\"theorem\":\"premise_per_item\",\"inputs\":[[[]],[[{\"$bigint\":\"1\"}]],
    [[{\"$bigint\":\"1\"},{\"$bigint\":\"6\"},{\"$bigint\":\"7\"}]]]}"
  expect "items" (only (counts ++ ["conjuncts"]) items) (← json "{\"status\":\"tested\",\"held\":1,\"failed\":0,\"noPremise\":2,\"invalid\":0,
    \"conjuncts\":[{\"text\":\"0 < x\",\"reached\":1}]}")
  let pairs ← runFixture env "{\"theorem\":\"per_item_and_pair\",\"inputs\":[[[]],[[{\"$bigint\":\"1\"},{\"$bigint\":\"2\"}]]]}"
  expect "pairs" (only counts pairs) (← json "{\"status\":\"tested\",\"held\":1,\"failed\":0,\"noPremise\":1,\"invalid\":0}")
  let rare ← runFixture env "{\"theorem\":\"premise_in_definition\",\"inputs\":[[{\"$bigint\":\"2\"}],[{\"$bigint\":\"5\"}]]}"
  expect "premise in a definition" (only counts rare) (← json "{\"status\":\"tested\",\"held\":1,\"failed\":0,\"noPremise\":1,\"invalid\":0}")
  let even ← runFixture env "{\"theorem\":\"proven_instance\",\"inputs\":[[{\"$bigint\":\"2\"}],[{\"$bigint\":\"3\"}]]}"
  expect "proven instance" (only ["status", "held"] even) (← json "{\"status\":\"tested\",\"held\":1}")
  for name in ["union_equality", "field_equality"] do
    let union ← runFixture env s!"\{\"theorem\":\"{name}\",\"inputs\":[[\{\"$bigint\":\"-2\"}],[\{\"$bigint\":\"3\"}]]}"
    expect name (only ["status", "held"] union) (← json "{\"status\":\"tested\",\"held\":1}")
  for name in ["absent", "Positive", "PropertyRun.readInt", "Nat.add_comm", "outside_the_namespace"] do
    expectError name (runFixture env s!"\{\"theorem\":\"{name}\",\"inputs\":[]}") "no theorem of the module has this name"
  for (name, reason) in [("implemented_by_override", "PropertyRun.replaced may not give what it means: it has @[implemented_by]"),
      ("forged_index", "PropertyRun.Stage.ctorIdx may not give what it means: it has @[implemented_by]"),
      ("wrapped_index", "PropertyRun.Wrapped.ctorIdx may not give what it means: it has @[implemented_by]"),
      ("replaced_index", "PropertyRun.Level.ctorIdx may not give what it means: it has @[implemented_by]"),
      ("override_in_helper", "it has @[implemented_by]"), ("override_in_hypothesis", "it has @[implemented_by]"),
      ("extern_override", "it has @[extern]"), ("partial_function", "opaque or partial"), ("csimp_override", "is @[csimp]"),
      ("unproven_instance", "it rests on sorryAx"), ("function_binder", "cannot be read"), ("exists_conclusion", "no Decidable instance")] do
    let line ← runFixture env s!"\{\"theorem\":\"{name}\",\"inputs\":[]}"
    expect name (only ["status"] line) (← json "{\"status\":\"untestable\"}")
    unless ((only ["reason"] line).compress).contains reason do throw (.userError s!"{name}: {(only ["reason"] line).compress}")

-- A failing case and the counterexample carry the same text.
private unsafe def failingCase (env : Environment) : IO Unit := do
  let text := "theorem wrong (a b : Int) : a = a ∧ a + b = a := by decide"
  let env ← IO.ofExcept (← elaborate env "wrong" text .statements)
  let line ← runTheorem env 0 `wrong (← request "{\"theorem\":\"wrong\",\"each\":true,\"inputs\":[[{\"$bigint\":\"2\"},{\"$bigint\":\"1\"}]]}")
  expect "failed" (only ["status", "failed", "cases", "counterexample"] line) (← json "{\"status\":\"tested\",\"failed\":1,
    \"cases\":[{\"outcome\":\"failed\",\"conjunct\":\"a + b = a\",\"sides\":\"left {\\\"$bigint\\\":\\\"3\\\"}, right {\\\"$bigint\\\":\\\"2\\\"}\"}],
    \"counterexample\":{\"input\":[{\"$bigint\":\"2\"},{\"$bigint\":\"1\"}],\"conjunct\":\"a + b = a\",\"sides\":\"left {\\\"$bigint\\\":\\\"3\\\"}, right {\\\"$bigint\\\":\\\"2\\\"}\"}}")

-- The sides of an equivalence are whether each one holds.
private unsafe def equivalence (env : Environment) : IO Unit := do
  let text := "theorem apart (n : Int) : 0 < n ↔ 1 < n := by decide"
  let env ← IO.ofExcept (← elaborate env "equivalence" text .statements)
  let line ← runTheorem env 0 `apart (← request "{\"theorem\":\"apart\",\"each\":true,\"inputs\":[[{\"$bigint\":\"2\"}],
    [{\"$bigint\":\"0\"}],[{\"$bigint\":\"1\"}]]}")
  expect "equivalence" (only ["status", "held", "failed", "cases"] line) (← json "{\"status\":\"tested\",\"held\":2,\"failed\":1,\"cases\":[
    {\"outcome\":\"held\",\"conjunct\":\"0 < n ↔ 1 < n\",\"sides\":\"left true, right true\",
      \"parts\":[{\"conjunct\":\"0 < n ↔ 1 < n\",\"sides\":\"left true, right true\"}]},
    {\"outcome\":\"held\",\"conjunct\":\"0 < n ↔ 1 < n\",\"sides\":\"left false, right false\",
      \"parts\":[{\"conjunct\":\"0 < n ↔ 1 < n\",\"sides\":\"left false, right false\"}]},
    {\"outcome\":\"failed\",\"conjunct\":\"0 < n ↔ 1 < n\",\"sides\":\"left true, right false\"}]}")

-- Each conjunct that was reached is one part, also without sides, in the order of the statement and not in the order reached.
private unsafe def parts (env : Environment) : IO Unit := do
  let text := "theorem three (xs : List Int) (n : Int) : (∀ x ∈ xs, 0 < x) ∧ n ≠ 0 ∧ n ≤ 5 := by decide
theorem turned (xs : List Int) : ∀ x ∈ xs, (0 < x → x ≤ 9) ∧ (x ≤ 0 → -9 ≤ x) := by decide
theorem bare (n : Int) : n ≠ 0 := by decide"
  let env ← IO.ofExcept (← elaborate env "parts" text .statements)
  let int (n : Int) := s!"\{\\\"$bigint\\\":\\\"{n}\\\"}"
  let shown (conjunct : String) (a b : Int) := s!"\"conjunct\":\"{conjunct}\",\"sides\":\"left {int a}, right {int b}\""
  let unequal := "{\"conjunct\":\"n ≠ 0\",\"sides\":\"\"}"
  let three ← runTheorem env 0 `three (← request "{\"theorem\":\"three\",\"each\":true,\"inputs\":[
    [[{\"$bigint\":\"1\"},{\"$bigint\":\"2\"}],{\"$bigint\":\"3\"}],[[],{\"$bigint\":\"3\"}],[[{\"$bigint\":\"1\"}],{\"$bigint\":\"6\"}]]}")
  expect "three" (only ["held", "failed", "cases"] three) (← json (s!"\{\"held\":2,\"failed\":1,\"cases\":[
    \{\"outcome\":\"held\",{shown "0 < x" 0 1},\"parts\":[\{{shown "0 < x" 0 1}},{unequal},\{{shown "n ≤ 5" 3 5}}]},
    \{\"outcome\":\"held\",{shown "n ≤ 5" 3 5},\"parts\":[{unequal},\{{shown "n ≤ 5" 3 5}}]},
    \{\"outcome\":\"failed\",{shown "n ≤ 5" 6 5}}]}"))
  let turned ← runTheorem env 1 `turned (← request "{\"theorem\":\"turned\",\"each\":true,\"inputs\":[
    [[{\"$bigint\":\"-1\"},{\"$bigint\":\"2\"},{\"$bigint\":\"3\"}]]]}")
  expect "turned" (only ["cases"] turned) (← json (s!"\{\"cases\":[
    \{\"outcome\":\"held\",{shown "-9 ≤ x" (-9) (-1)},\"parts\":[\{{shown "x ≤ 9" 2 9}},\{{shown "-9 ≤ x" (-9) (-1)}}]}]}"))
  let bare ← runTheorem env 2 `bare (← request "{\"theorem\":\"bare\",\"each\":true,\"inputs\":[[{\"$bigint\":\"1\"}]]}")
  expect "bare" (only ["cases"] bare) (← json "{\"cases\":[{\"outcome\":\"held\",\"conjunct\":\"n ≠ 0\",\"sides\":\"\",\"parts\":[{\"conjunct\":\"n ≠ 0\",\"sides\":\"\"}]}]}")
  let plain ← runTheorem env 3 `three (← request "{\"theorem\":\"three\",\"inputs\":[[[],{\"$bigint\":\"3\"}]]}")
  expect "without each" (only ["held", "cases", "parts"] plain) (← json "{\"held\":1}")

-- On a mutant the lemma an instance is built on may be false, so what the instance says counts for nothing.
private unsafe def withoutProofs (env : Environment) : IO Unit := do
  let text := "def Same (n : Int) : Prop := ∃ k, n = k
set_option maxRecDepth 1000 in
theorem same_iff (n : Int) : Same n ↔ n = 0 := by decide
instance (n : Int) : Decidable (Same n) := decidable_of_iff _ (same_iff n).symm
theorem same (n : Int) : Same n := ⟨n, rfl⟩"
  let env ← IO.ofExcept (← elaborate env "withoutProofs" text .statements)
  let line ← runTheorem env 0 `same (← request "{\"theorem\":\"same\",\"inputs\":[[{\"$bigint\":\"2\"}]]}")
  expect "an instance built on an unproven lemma" (only ["status"] line) (← json "{\"status\":\"untestable\"}")

-- The kernel decides a statement with a hypothesis between two binders, and one with a premise before a `match`.
private def kernel (env : Environment) : IO Unit := do
  let text := "theorem between (x : Int) (h : 0 < x) (y : Int) : y < x := by decide
theorem arm (n : Int) (o : Option Int) (h : 0 < n) : match o with | some v => v < n | none => True := by decide"
  let env ← IO.ofExcept (← elaborate env "kernel" text .statements)
  for (name, input, expected) in [(`between, "[{\"$bigint\":\"1\"},{\"$bigint\":\"2\"}]", some false),
      (`between, "[{\"$bigint\":\"1\"},{\"$bigint\":\"0\"}]", some true), (`between, "[{\"$bigint\":\"-1\"},{\"$bigint\":\"5\"}]", some true),
      (`arm, "[{\"$bigint\":\"1\"},{\"$bigint\":\"2\"}]", some false), (`arm, "[{\"$bigint\":\"1\"},null]", some true),
      (`arm, "[{\"$bigint\":\"-1\"},{\"$bigint\":\"2\"}]", some true)] do
    let some info := env.find? name | throw (.userError s!"no {name}")
    let decided ← inMeta env (kernelDecides info.type (← IO.ofExcept (← json input).getArr?))
    expect s!"{name} {input}" (toJson decided) (toJson expected)

/-! ## Mutants of the golden decision module -/

private unsafe def decision (base : Environment) (theorems : List String) (change : String × String) (fn : String) : IO Json := do
  let read (module : Name) (file : String) : IO Source := return { module, text := ← IO.FS.readFile file }
  let job : Job := {
    modules := #[← read `Golden.Decision "Golden/Decision.lean"]
    properties := ← read `Golden.Decision.Properties "Golden/Decision/Properties.lean"
    requests := ← theorems.toArray.mapM request
    all := true }
  let ast ← json ((← IO.FS.readFile "Golden/Decision.ast.json").replace change.1 change.2)
  let mutant := Json.mkObj [("id", "m"), ("module", "Golden.Decision"), ("fn", fn), ("ast", ast)]
  return only ["status", "tested", "evaluated", "unaffected", "skipped", "kills"] (← runMutant job (.ofList [(0, base)]) mutant).1

private unsafe def mutants (base : Environment) : IO Unit := do
  let totals := "{\"approved\":{\"$bigint\":\"1\"},\"escalated\":{\"$bigint\":\"0\"},\"rejected\":{\"$bigint\":\"0\"}}"
  let limits := "{\"autoApprove\":{\"$bigint\":\"1\"},\"hard\":{\"$bigint\":\"1\"}}"
  let input := s!"[{limits},{totals}]"
  let budget (inputs : String) := s!"\{\"theorem\":\"budget_used_in_range\",\"inputs\":[{inputs}]}"
  let fn := "budgetUsedBasisPoints"
  expect "unchanged" (← decision base [budget input] ("", "") fn) (← json "{\"status\":\"survived\",\"tested\":1,
    \"evaluated\":[\"budget_used_in_range\"],\"unaffected\":[],\"skipped\":[],\"kills\":[]}")
  let twice := ("\"value\": \"10000\"", "\"value\": \"20000\"")
  expect "killed" (← decision base [budget input] twice fn) (← json (s!"\{\"status\":\"killed\",\"tested\":1,
    \"evaluated\":[\"budget_used_in_range\"],\"unaffected\":[],\"skipped\":[],\"kills\":[\{\"theorem\":\"budget_used_in_range\",
    \"kernel\":false,\"input\":{input}," ++ "\"conjunct\":\"Golden.Decision.budgetUsedBasisPoints limits totals ≤ 10000\",
    \"sides\":\"left {\\\"$bigint\\\":\\\"20000\\\"}, right {\\\"$bigint\\\":\\\"10000\\\"}\"}]}"))
  let nothing := "\"tested\":0,\"evaluated\":[],\"skipped\":[],\"kills\":[]"
  expect "no inputs" (← decision base [budget ""] twice fn) (← json (s!"\{\"status\":\"untested\",\"unaffected\":[],{nothing}}"))
  expect "no theorem reaches it" (← decision base [budget input] twice "cents")
    (← json (s!"\{\"status\":\"untested\",\"unaffected\":[\"budget_used_in_range\"],{nothing}}"))
  expectError "absent theorem" (decision base ["{\"theorem\":\"absent\",\"inputs\":[]}"] twice fn) "no theorem of the module has this name"
  expectError "absent function" (decision base [budget input] twice "absent") "does not exist"

-- One environment for every test: each more would hold another copy of the toolchain.
#eval show IO Unit from do
  let env ← load #[`PropertyRun.Fixtures]
  fixtures env
  failingCase env
  equivalence env
  parts env
  withoutProofs env
  kernel env
  mutants env

end PropertyRun.Tests
