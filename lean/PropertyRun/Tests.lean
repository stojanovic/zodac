import PropertyRun.Mutate
import PropertyRun.Describe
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

private def expectUntestable (label : String) (line : List (String × Json)) (reason : String) : IO Unit := do
  expect label (only ["status"] line) (.mkObj [("status", "untestable")])
  unless (((Json.mkObj line).getObjValAs? String "reason").toOption.getD "").contains reason do
    throw (.userError s!"{label}: {(only ["reason"] line).compress}")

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
    expectUntestable name line reason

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

private def statementOf (env : Environment) (name : Name) : IO Expr := do
  let some info := env.find? name | throw (.userError s!"no {name}")
  return info.type

private unsafe def textAndChoices (env : Environment) : IO Unit := do
  let keys := ["status", "held", "failed", "noPremise", "invalid", "firstInvalid", "hypotheses"]
  let ids ← runFixture env r#"{"theorem":"text_binder","inputs":[["w-1","w-1"],["w-1","w-2"],["",""],["w-1",7]]}"#
  expect "text" (only keys ids) (← json r#"{"status":"tested","held":2,"failed":0,"noPremise":0,"invalid":1,
    "firstInvalid":"argument 1: expected a string, got 7","hypotheses":[{"text":"a = b","firstUnmet":1}]}"#)
  let choice ← runFixture env r#"{"theorem":"choice_binder","inputs":[["in-person"],["mail"],["phone"],["«in-person»"],["Mail"],[""],[null],[{}]]}"#
  expect "choice" (only keys choice) (← json r#"{"status":"tested","held":1,"failed":0,"noPremise":0,"invalid":6,
    "firstInvalid":"argument 0: no variant has this tag: \"phone\"","hypotheses":[{"text":"c ≠ PropertyRun.Channel.mail","firstUnmet":1}]}"#)
  let nested ← runFixture env r#"{"theorem":"choice_in_list","inputs":[[["mail","in-person"],"mail"],[[],"mail"],[[],null],
    [["mail"],"in-person"],[["mail","phone"],"mail"],[[],"phone"]]}"#
  expect "choices in a list" (only keys nested) (← json r#"{"status":"tested","held":2,"failed":0,"noPremise":0,"invalid":2,
    "firstInvalid":"argument 0: no variant has this tag: \"phone\"","hypotheses":[{"text":"o = some PropertyRun.Channel.mail","firstUnmet":2}]}"#)
  let described (name : Name) : IO Json := do inMeta env (describe (← statementOf env name))
  expect "text described" (← described ``text_binder) (← json r#"{"binders":[{"name":"a","type":{"kind":"text"}},{"name":"b","type":{"kind":"text"}}],
    "hypotheses":[{"kind":"cmp","op":"eq","left":{"kind":"var","name":"a"},"right":{"kind":"var","name":"b"}}],"types":[]}"#)
  expect "choice described" (← described ``choice_binder) (← json r#"{"binders":[{"name":"c","type":{"kind":"choice","name":"PropertyRun.Channel"}}],
    "hypotheses":[{"kind":"cmp","op":"ne","left":{"kind":"var","name":"c"},"right":{"kind":"str","value":"mail"}}],
    "types":[{"kind":"choice","name":"PropertyRun.Channel","values":["mail","in-person"]}]}"#)
  let atInput (text : String) : IO (Option Bool) := do
    inMeta env (kernelDecides (← statementOf env ``choice_binder) #[.str text])
  expect "choice in the kernel" (toJson (← atInput "in-person")) (toJson (some true))
  expectError "no such choice in the kernel" (atInput "phone") "no variant of PropertyRun.Channel matches \"phone\""

-- What is read encodes to the JSON it was read from, also where a constructor has the name of another one's text.
private unsafe def readBack (env : Environment) : IO Unit := do
  let text := r#"inductive Swapped where | left | right | empty
  deriving DecidableEq
instance : Semantics.Encode Swapped := ⟨fun | .left => .str "right" | .right => .str "left" | .empty => .str ""⟩
theorem echo (s : Swapped) (t : String) (o : Option Swapped) (xs : List Swapped) : s = s ∧ t = t ∧ o = o ∧ xs = xs := by decide
theorem named (s : Swapped) (h : s ≠ .right) (t : String) (g : t ≠ "a \"b\"") : s = .left := by decide"#
  let env ← IO.ofExcept (← elaborate env "readBack" text .statements)
  let inputs ← #[r#"["right","a \"b\" \\ é 😀\n",null,["left","","right"]]"#, r#"["left","","",[]]"#, r#"["","null","left",[""]]"#].mapM fun input => do
    IO.ofExcept (← json input).getArr?
  let line ← runTheorem env 0 `echo { name := `echo, inputs, each := true }
  let cases := inputs.map fun input =>
    let parts := (#["s", "t", "o", "xs"].zip input).map fun (x, j) =>
      Json.mkObj [("conjunct", .str s!"{x} = {x}"), ("sides", .str s!"left {j.compress}, right {j.compress}")]
    Json.mkObj [("outcome", "held"), ("parts", .arr parts)] |>.mergeObj parts[0]!
  expect "read back" (only ["cases"] line) (.mkObj [("cases", .arr cases)])
  let named ← statementOf env `named
  for (input, expected) in [("right", some true), ("", some false), ("left", some true)] do
    expect s!"kernel {input}" (toJson (← inMeta env (kernelDecides named #[.str input, .str "x"]))) (toJson expected)
  let judged ← runTheorem env 1 `named { name := `named, inputs := #["right", "", "left"].map fun s => #[.str s, .str "x"] }
  expect "named" (only ["held", "failed", "hypotheses"] judged) (← json r#"{"held":1,"failed":1,
    "hypotheses":[{"text":"s ≠ Swapped.right","firstUnmet":1},{"text":"t ≠ \"a \\\"b\\\"\"","firstUnmet":0}]}"#)
  let description ← inMeta env (describe named)
  expect "named described" description (← json r#"{"binders":[{"name":"s","type":{"kind":"choice","name":"Swapped"}},{"name":"t","type":{"kind":"text"}}],
    "hypotheses":[{"kind":"cmp","op":"ne","left":{"kind":"var","name":"s"},"right":{"kind":"str","value":"left"}},
      {"kind":"cmp","op":"ne","left":{"kind":"var","name":"t"},"right":{"kind":"str","value":"a \"b\""}}],
    "types":[{"kind":"choice","name":"Swapped","values":["right","left",""]}]}"#)

-- A field that is a word of Lean's own is read, described and decided under the name the TypeScript has.
private unsafe def fieldWords (env : Environment) : IO Unit := do
  let text := r#"structure Span where
  «from» : Int
  «until» : Option Int
  deriving DecidableEq
instance : Semantics.Encode Span := ⟨fun r => .record [("from", Semantics.encode r.«from»), ("until", Semantics.encode r.«until»)]⟩
theorem open_end (s : Span) (h : s.«from» = 1) : s.«until» = none := by decide"#
  let env ← IO.ofExcept (← elaborate env "fieldWords" text .statements)
  let span (start last : String) : IO Json := json s!"\{\"from\":\{\"$bigint\":\"{start}\"},\"until\":{last}}"
  let inputs := #[#[← span "1" "null"], #[← span "2" "null"], #[← span "1" "{\"$bigint\":\"5\"}"], #[← json r#"{"«from»":{"$bigint":"1"},"until":null}"#]]
  let line ← runTheorem env 0 `open_end { name := `open_end, inputs }
  expect "field words" (only ["status", "held", "failed", "noPremise", "invalid"] line) (← json r#"{"status":"tested","held":1,"failed":1,"noPremise":0,"invalid":1}"#)
  let statement ← statementOf env `open_end
  expect "field words in the kernel" (toJson (← inMeta env (kernelDecides statement #[← span "1" "null"]))) (toJson (some true))
  expect "field words described" (← inMeta env (describe statement)) (← json r#"{"binders":[{"name":"s","type":{"kind":"record","name":"Span"}}],
    "hypotheses":[{"kind":"cmp","op":"eq","left":{"kind":"field","record":{"kind":"var","name":"s"},"name":"from"},"right":{"kind":"int","value":"1"}}],
    "types":[{"kind":"record","name":"Span","fields":[{"name":"from","type":{"kind":"int"}},{"name":"until","type":{"kind":"nullable","inner":{"kind":"int"}}}]}]}"#)

-- A type whose text does not tell its values apart, or that is text only in part, is refused.
private unsafe def refusedChoices (env : Environment) : IO Unit := do
  let text := r#"inductive Blurred where | a | b
  deriving DecidableEq
instance : Semantics.Encode Blurred := ⟨fun | .a => .str "x" | .b => .str "x"⟩
theorem blurred (v : Blurred) : v = v := by decide
inductive Partly where | a | b (n : Int)
  deriving DecidableEq
instance : Semantics.Encode Partly := ⟨fun | .a => .str "a" | .b n => .int n⟩
theorem partly (v : Partly) : v = v := by decide
inductive Mixed where | a | b
  deriving DecidableEq
instance : Semantics.Encode Mixed := ⟨fun | .a => .str "a" | .b => .null⟩
theorem mixed (v : Mixed) : v = v := by decide"#
  let env ← IO.ofExcept (← elaborate env "refusedChoices" text .statements)
  for (name, reason) in [(`blurred, "two constructors of Blurred are encoded as \"x\""), (`partly, "Partly is not encoded as a record"),
      (`mixed, "Mixed is not encoded as a record")] do
    let type ← statementOf env name
    expectUntestable name.toString (← runTheorem env 0 name { name, inputs := #[#["x"]] }) reason
    expectError s!"{name} described" (inMeta env (describe type)) reason
    expectError s!"{name} in the kernel" (inMeta env (kernelDecides type #["x"])) reason

-- With another instance the inputs and the counterexample would name the wrong cases, or leave one out.
private unsafe def refusedInstances (env : Environment) : IO Unit := do
  let merged := r#"inductive Toggle where | on | off
  deriving DecidableEq
instance : Semantics.Encode Toggle := ⟨fun _ => .record [("kind", .str "on")]⟩
theorem always_on (t : Toggle) : t = .on := by decide"#
  let elsewhere (type : String) (encode : String := "Semantics.Encode") := s!"open PropertyRun
abbrev Mine := Channel
abbrev Shown (T : Type) := Semantics.Encode T
instance : {encode} {type} := ⟨fun _ => .str \"mail\"⟩
theorem swapped (c : Channel) : c = .mail := by decide
theorem in_list (cs : List Channel) : cs = [] := by decide
theorem by_result (n : Int) : (if n = 0 then Channel.mail else .«in-person») = .mail := by decide"
  let foreign := "is not declared in the module of its type"
  for (text, name, reason) in [(merged, `always_on, "two cases of Toggle are encoded with the tag \"on\""),
      (elsewhere "Channel", `swapped, foreign), (elsewhere "Channel", `in_list, foreign), (elsewhere "Mine", `swapped, foreign),
      (elsewhere "Channel" "Shown", `swapped, foreign)] do
    let env ← IO.ofExcept (← elaborate env "refusedInstances" text .statements)
    let type ← statementOf env name
    expectUntestable name.toString (← runTheorem env 0 name { name, inputs := #[] }) reason
    expectError s!"{name} described" (inMeta env (describe type)) reason
  -- No input has the type, so the property is tested, and its sides are left out.
  let env ← IO.ofExcept (← elaborate env "refusedInstances" (elsewhere "Channel") .statements)
  let result ← runTheorem env 0 `by_result (← request r#"{"theorem":"by_result","each":true,"inputs":[[{"$bigint":"1"}]]}"#)
  expect "sides" (.arr ((((Json.mkObj result).getObjValAs? (Array Json) "cases").toOption.getD #[]).map fun c => (c.getObjVal? "sides").toOption.getD .null)) (.arr #[""])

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
  textAndChoices env
  readBack env
  fieldWords env
  refusedChoices env
  refusedInstances env
  mutants env

end PropertyRun.Tests
