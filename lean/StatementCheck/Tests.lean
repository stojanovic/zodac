import StatementCheck.Check
import Golden.Purchase.Equiv
import CheckFixtures.ExtraHypothesis
import CheckFixtures.SwappedStatement
import CheckFixtures.UnapprovedAxiom
import CheckFixtures.Missing
import CheckFixtures.Literal
import CheckFixtures.WrongEncoder
import CheckFixtures.UncheckedProof
import CheckFixtures.StrongerBrand
import CheckFixtures.WrongVariantOrder
import CheckFixtures.WrongVariantEncoder
import CheckFixtures.WrongText
import CheckFixtures.ForgedCases
import Golden.Decision.Equiv
import Golden.Ledger.Equiv
import CheckFixtures.MissingApplies
import CheckFixtures.WeakResult
import CheckFixtures.GenericNoEncode
import CheckFixtures.SharedForgery
import Semantics.FunctionTests
import Semantics.RecursionTests
import Semantics.ImportTests
import Golden.CreditWallet.Money.Equiv
import Golden.CreditWallet.Rules.Equiv
import Golden.CreditWallet.Wallet.Equiv
import Golden.CreditWallet.Cycles.Equiv

/-! Fails the build unless the statement checker gives every fixture exactly the expected verdicts. -/

namespace StatementCheck.Tests

open Lean Meta

set_option linter.defProp false in
/-- A Prop-typed `def` with a correct statement: only the "not a theorem" check can reject it. -/
def NotATheorem.addHundred__correct := CheckFixtures.Literal.addHundred__correct

/-- A union with boolean tags, whose constructors take the names `true__` and `false__`. -/
inductive Toggle.Toggle where
  | true__ (n : Int)
  | false__

open Semantics in
instance : Encode Toggle.Toggle := ⟨fun
  | .true__ n => .record [("on", .bool true), ("n", encode n)]
  | .false__ => .record [("on", .bool false)]⟩

open Semantics in
@[translation_simp] theorem Toggle.encode__true__ (n : Int) :
    encode (Toggle.Toggle.true__ n) = .record [("on", .bool true), ("n", encode n)] := rfl

open Semantics in
@[translation_simp] theorem Toggle.encode__false__ : encode Toggle.Toggle.false__ = .record [("on", .bool false)] := rfl

def Toggle.zero (_ : Toggle.Toggle) : Int := 0

def Toggle.zero__ast : Semantics.FunDecl where
  name := "zero"
  params := ["t"]
  body := .int 0

def Toggle.table : Semantics.Table := [Toggle.zero__ast]

open Semantics in
theorem Toggle.zero__limit (t : Toggle.Toggle) : limit Toggle.table "zero" [encode t] = .ok (encode (Toggle.zero t)) := by
  cases t <;> translation_call Toggle.zero__ast [Toggle.zero__ast, Toggle.zero]

open Semantics in
theorem Toggle.zero__correct (t : Toggle.Toggle) : Returns Toggle.table "zero" [encode t] (encode (Toggle.zero t)) :=
  limit_ok.mp (Toggle.zero__limit t)

/-- `table` runs another body under `addHundred`'s name, so its theorem proves the identity function. Its own
`addHundred__ast` is the AST's, so only the table check can reject it. -/
def Sneaky.addHundred (x : Int) : Int := x

def Sneaky.addHundred__ast : Semantics.FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def Sneaky.identity__ast : Semantics.FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .var "x"

def Sneaky.table : Semantics.Table := [Sneaky.identity__ast]

open Semantics in
theorem Sneaky.addHundred__limit (x : Int) :
    limit Sneaky.table "addHundred" [encode x] = .ok (encode (Sneaky.addHundred x)) := by
  translation_call Sneaky.identity__ast [Sneaky.identity__ast, Sneaky.addHundred]

open Semantics in
theorem Sneaky.addHundred__correct (x : Int) :
    Returns Sneaky.table "addHundred" [encode x] (encode (Sneaky.addHundred x)) :=
  limit_ok.mp (Sneaky.addHundred__limit x)

/-- The literal fixture's function and the `limit` equation it proves first, stated in place of `Returns`. -/
def NotReturns.addHundred := CheckFixtures.Literal.addHundred

def NotReturns.table : Semantics.Table := CheckFixtures.Literal.table

open Semantics in
theorem NotReturns.addHundred__correct (x : Int) :
    limit NotReturns.table "addHundred" [encode x] = .ok (encode (NotReturns.addHundred x)) :=
  CheckFixtures.Literal.addHundred__limit x

/-- Has the function and its theorem but no `table`. -/
def NoTable.addHundred := CheckFixtures.Literal.addHundred

theorem NoTable.addHundred__correct (x : Int) :
    Semantics.Returns CheckFixtures.Literal.table "addHundred" [Semantics.encode x]
      (Semantics.encode (NoTable.addHundred x)) :=
  CheckFixtures.Literal.addHundred__correct x

private def proven (name : String) : Verdict := { name, status := "proven", reasons := [] }

private def rejected (name : String) (reasons : List String) : Verdict :=
  { name, status := "rejected", reasons }

private def differs := "statement differs from the expected statement"

private def expectVerdicts (label : String) (actual expected : List Verdict) : MetaM Unit := do
  unless actual == expected do
    throwError "{label}: expected {repr expected}, got {repr actual}"

private def golden : IO Ast.Module := Ast.Module.load "Golden/Purchase.ast.json"

private def literalAst : Ast.Module where
  version := 1
  source := "literal.theorem.ts"
  types := []
  functions := [{ name := "addHundred", params := [{ name := "x", type := .int }], result := .int, body := .bin .add (.var "x") (.int 100) }]

private def keepAst : Ast.Module where
  version := 1
  source := "wrongEncoder.theorem.ts"
  types := [.record "Box" [{ name := "value", type := .int }]]
  functions := [{ name := "keep", params := [{ name := "b", type := .record "Box" }], result := .int, body := .field (.var "b") "value" }]

/-- The golden AST with the first `add` in decideRequest's body changed to `sub`. -/
private def withSub (m : Ast.Module) : Ast.Module :=
  { m with functions := m.functions.map fun f =>
      if f.name == "decideRequest" then
        { f with body := match f.body with
          | .let_ x t (.bin .add a b) rest => .let_ x t (.bin .sub a b) rest
          | e => e }
      else f }

private def withTotalsReordered (m : Ast.Module) : Ast.Module :=
  { m with types := m.types.map fun
      | .record "Totals" (a :: b :: rest) => .record "Totals" (b :: a :: rest)
      | t => t }

#eval show MetaM Unit from do
  expectVerdicts "golden" (← checkModule (← golden) `Golden.Purchase `Golden.Purchase)
    [proven "decideRequest", proven "decideMonth"]

-- Fails if the kernel call were replaced by `Lean.addDecl`, which defers the check and reports success.
#eval show MetaM Unit from do
  expectVerdicts "extra hypothesis" (← checkModule (← golden) `Golden.Purchase `CheckFixtures.ExtraHypothesis)
    [rejected "decideRequest" [differs], proven "decideMonth"]

#eval show MetaM Unit from do
  expectVerdicts "swapped statement" (← checkModule (← golden) `Golden.Purchase `CheckFixtures.SwappedStatement)
    [proven "decideRequest", rejected "decideMonth" [differs]]

#eval show MetaM Unit from do
  expectVerdicts "unapproved axiom" (← checkModule (← golden) `Golden.Purchase `CheckFixtures.UnapprovedAxiom)
    [rejected "decideRequest" ["unapproved axioms: CheckFixtures.UnapprovedAxiom.cheat"], proven "decideMonth"]

#eval show MetaM Unit from do
  expectVerdicts "proof never kernel-checked" (← checkModule (← golden) `Golden.Purchase `CheckFixtures.UncheckedProof)
    [rejected "decideRequest" ["proof does not pass the kernel"], proven "decideMonth"]

#eval show MetaM Unit from do
  let ast := { (← golden) with functions := [] }
  let failed ← try
      discard <| checkModule ast `Golden.Purchase `Golden.Purchase
      pure false
    catch _ => pure true
  unless failed do throwError "an AST with no functions must be an error, not an empty report"

#eval show MetaM Unit from do
  expectVerdicts "missing theorem" (← checkModule (← golden) `Golden.Purchase `CheckFixtures.Missing)
    [proven "decideRequest", rejected "decideMonth" ["missing constant CheckFixtures.Missing.decideMonth__correct"]]

#eval show MetaM Unit from do
  let ast := withSub (← golden)
  unless ast.functions.map (·.body) |>.head? |>.any (· matches .let_ _ _ (.bin .sub _ _) _) do
    throwError "changed AST: the first add was not changed to sub"
  let table := "Golden.Purchase.table differs from the frontend's functions"
  expectVerdicts "changed AST" (← checkModule ast `Golden.Purchase `Golden.Purchase)
    [rejected "decideRequest" [table, "AST differs from the frontend's AST"], rejected "decideMonth" [table]]

-- A table the AST does not have: one function fewer, or the same functions in another order.
#eval show MetaM Unit from do
  let m ← golden
  let reason := "Golden.Purchase.table differs from the frontend's functions"
  expectVerdicts "table with a function fewer" (← checkModule { m with functions := m.functions.take 1 } `Golden.Purchase `Golden.Purchase)
    [rejected "decideRequest" [reason]]
  expectVerdicts "table reordered" (← checkModule { m with functions := m.functions.reverse } `Golden.Purchase `Golden.Purchase)
    [rejected "decideMonth" [reason], rejected "decideRequest" [reason]]

-- Fails if the statement named `table` without the kernel checking it against the AST: every other check passes.
#eval show MetaM Unit from do
  unless (← getEnv).find? ``StatementCheck.Tests.Sneaky.addHundred__correct matches some (.thmInfo _) do
    throwError "sneaky table: Lean did not accept addHundred__correct"
  expectVerdicts "sneaky table" (← checkModule literalAst `StatementCheck.Tests.Sneaky `StatementCheck.Tests.Sneaky)
    [rejected "addHundred" ["StatementCheck.Tests.Sneaky.table differs from the frontend's functions"]]

#eval show MetaM Unit from do
  expectVerdicts "no table" (← checkModule literalAst `StatementCheck.Tests.NoTable `StatementCheck.Tests.NoTable)
    [rejected "addHundred" ["missing constant StatementCheck.Tests.NoTable.table"]]

-- The `limit` equation implies `Returns`, but the checker states `Returns` and accepts nothing else.
#eval show MetaM Unit from do
  expectVerdicts "limit in place of Returns"
    (← checkModule literalAst `StatementCheck.Tests.NotReturns `StatementCheck.Tests.NotReturns) [rejected "addHundred" [differs]]

#eval show MetaM Unit from do
  let reason :=
    "structure Golden.Purchase.Totals differs from the AST: fields approved, escalated, rejected, expected escalated, approved, rejected"
  expectVerdicts "reordered fields" (← checkModule (withTotalsReordered (← golden)) `Golden.Purchase `Golden.Purchase)
    [rejected "decideRequest" [reason], rejected "decideMonth" [reason]]

#eval show MetaM Unit from do
  expectVerdicts "literal" (← checkModule literalAst `CheckFixtures.Literal `CheckFixtures.Literal) [proven "addHundred"]

-- Fails if encoders came from the generated `Encode` instances: Lean accepted `keep__correct` only because
-- the fixture's instance hides the field.
#eval show MetaM Unit from do
  unless (← getEnv).find? ``CheckFixtures.WrongEncoder.keep__correct matches some (.thmInfo _) do
    throwError "wrong encoder: Lean did not accept keep__correct"
  expectVerdicts "wrong encoder" (← checkModule keepAst `CheckFixtures.WrongEncoder `CheckFixtures.WrongEncoder)
    [rejected "keep" [differs]]

#eval show MetaM Unit from do
  expectVerdicts "not a theorem" (← checkModule literalAst `CheckFixtures.Literal `StatementCheck.Tests.NotATheorem)
    [rejected "addHundred" ["not a theorem"]]

#eval show MetaM Unit from do
  let ast := { keepAst with types := [] }
  let threw ← try discard (checkModule ast `CheckFixtures.WrongEncoder `CheckFixtures.WrongEncoder); pure false
    catch _ => pure true
  unless threw do throwError "undeclared record type: the checker returned verdicts instead of failing"

private def decision : IO Ast.Module := Ast.Module.load "Golden/Decision.ast.json"

private def decisionFunctions : List String :=
  ["cents", "validate", "decide", "apply", "largestRejected", "budgetUsedBasisPoints", "averageAmount", "requestAmount"]

private def withType (m : Ast.Module) (t : Ast.TypeDecl) : Ast.Module :=
  { m with types := m.types.map fun u => if u.name == t.name then t else u }

private def positive (bound : Int) : Option (String × Ast.Expr) := some ("n", .bin .gt (.var "n") (.int bound))

private unsafe def rejectsAll (label : String) (ast : Ast.Module) (reason : String) : MetaM Unit := do
  expectVerdicts label (← checkModule ast `Golden.Decision `Golden.Decision) (decisionFunctions.map (rejected · [reason]))

#eval show MetaM Unit from do
  expectVerdicts "decision" (← checkModule (← decision) `Golden.Decision `Golden.Decision) (decisionFunctions.map proven)

#eval show MetaM Unit from do
  rejectsAll "weaker checked brand" (withType (← decision) (.brand "Cents" .int (some ("n", .bin .ge (.var "n") (.int 0)))))
    "structure Golden.Decision.Cents differs from the AST: it is not the subtype of its base type that its check defines"

#eval show MetaM Unit from do
  rejectsAll "brand checked in the AST only" (withType (← decision) (.brand "RequestId" .int (positive 0)))
    "structure Golden.Decision.RequestId differs from the AST: it is not the subtype of its base type that its check defines"

#eval show MetaM Unit from do
  rejectsAll "brand checked in Lean only" (withType (← decision) (.brand "Cents" .int none))
    "structure Golden.Decision.Cents differs from the AST: it is not its base type"

#eval show MetaM Unit from do
  let excessBool : Ast.TypeDecl := .union "Decision" "kind"
    [ [{ name := "kind", type := .literal (.str "approved") }, { name := "amount", type := .brand "Cents" }],
      [{ name := "kind", type := .literal (.str "escalated") }, { name := "amount", type := .brand "Cents" }],
      [{ name := "kind", type := .literal (.str "rejected") }, { name := "amount", type := .brand "Cents" },
        { name := "excess", type := .bool }] ]
  rejectsAll "variant field type" (withType (← decision) excessBool)
    "structure Golden.Decision.Decision differs from the AST: constructor Golden.Decision.Decision.rejected has different fields"

#eval show MetaM Unit from do
  rejectsAll "union without variants" (withType (← decision) (.union "RequestError" "kind" []))
    "structure Golden.Decision.RequestError differs from the AST: a union with no variants has no values to quantify over"

private def getAst (check : Option (String × Ast.Expr)) : Ast.Module where
  version := 3
  source := "strongerBrand.theorem.ts"
  types := [.brand "Pos" .int check]
  functions := [{ name := "get", params := [{ name := "p", type := .brand "Pos" }], result := .int, body := .var "p" }]

-- The control shows the theorem passes against its own predicate, so only the predicate rejects it.
#eval show MetaM Unit from do
  unless (← getEnv).find? ``CheckFixtures.StrongerBrand.get__correct matches some (.thmInfo _) do
    throwError "stronger brand: Lean did not accept get__correct"
  expectVerdicts "stronger brand, its own predicate"
    (← checkModule (getAst (positive 100)) `CheckFixtures.StrongerBrand `CheckFixtures.StrongerBrand) [proven "get"]
  expectVerdicts "stronger brand" (← checkModule (getAst (positive 0)) `CheckFixtures.StrongerBrand `CheckFixtures.StrongerBrand)
    [rejected "get" ["structure CheckFixtures.StrongerBrand.Pos differs from the AST: it is not the subtype of its base type that its check defines"]]

-- An `LT Int` instance the proof's imports declare must not decide what the AST's `<` means: with this one,
-- a synthesized `n > 0` would read as `100 < n` and accept the stronger brand.
section
local instance hostileLT : LT Int := ⟨fun _ b => Int.lt 100 b⟩

#eval show MetaM Unit from do
  expectVerdicts "stronger brand, hostile LT Int in scope"
    (← checkModule (getAst (positive 0)) `CheckFixtures.StrongerBrand `CheckFixtures.StrongerBrand)
    [rejected "get" ["structure CheckFixtures.StrongerBrand.Pos differs from the AST: it is not the subtype of its base type that its check defines"]]
end

private def circle : List Ast.Field := [{ name := "kind", type := .literal (.str "circle") }, { name := "r", type := .int }]

private def square : List Ast.Field := [{ name := "kind", type := .literal (.str "square") }, { name := "side", type := .int }]

private def sizeAst (variants : List (List Ast.Field)) : Ast.Module where
  version := 3
  source := "shape.theorem.ts"
  types := [.union "Shape" "kind" variants]
  functions := [{
    name := "size", params := [{ name := "s", type := .union "Shape" }], result := .int
    body := .match_ "s" "Shape" "kind" [(.str "circle", .field (.var "s") "r")] (some (.field (.var "s") "side")) }]

#eval show MetaM Unit from do
  expectVerdicts "variants in constructor order"
    (← checkModule (sizeAst [square, circle]) `CheckFixtures.WrongVariantOrder `CheckFixtures.WrongVariantOrder) [proven "size"]
  expectVerdicts "wrong variant order"
    (← checkModule (sizeAst [circle, square]) `CheckFixtures.WrongVariantOrder `CheckFixtures.WrongVariantOrder)
    [rejected "size" ["structure CheckFixtures.WrongVariantOrder.Shape differs from the AST: constructors square, circle, expected circle, square"]]

-- Fails if a union's encoder came from the generated `Encode` instance.
#eval show MetaM Unit from do
  unless (← getEnv).find? ``CheckFixtures.WrongVariantEncoder.size__correct matches some (.thmInfo _) do
    throwError "wrong variant encoder: Lean did not accept size__correct"
  expectVerdicts "wrong variant encoder"
    (← checkModule (sizeAst [circle, square]) `CheckFixtures.WrongVariantEncoder `CheckFixtures.WrongVariantEncoder)
    [rejected "size" [differs]]

/-- `zero` over the declaration `decl`, whose type is `type`. -/
private def zeroOver (decl : List Ast.TypeDecl) (type : Ast.Ty) : Ast.Module where
  version := 6
  source := "text.theorem.ts"
  types := decl
  functions := [{ name := "zero", params := [{ name := "s", type }], result := .int, body := .int 0 }]

private def stateAst : Ast.Module := zeroOver [.choice "State" ["open", "in-progress", "done"]] (.choice "State")

private def brandAst : Ast.Module := zeroOver [.brand "State" .text none] (.brand "State")

private def isOpenAst : Ast.Module :=
  { stateAst with functions := [{
      name := "isOpen", params := [{ name := "s", type := .choice "State" }], result := .bool
      body := .match_ "s" "State" none [(.str "open", .bool true)] (some (.bool false)) }] }

-- Every fixture's theorem is one Lean accepts, so only the checker stands between it and a proven verdict.
#eval show MetaM Unit from do
  let fixture (name : String) : Name := Name.mkStr `CheckFixtures.WrongText name
  let check (name : String) (ast : Ast.Module) (expected : List Verdict) : MetaM Unit := do
    for f in ast.functions do
      unless (← getEnv).find? (Name.mkStr (fixture name) (f.name ++ "__correct")) matches some (.thmInfo _) do
        throwError "wrong text, {name}: Lean did not accept {f.name}__correct"
    expectVerdicts s!"wrong text, {name}" (← checkModule ast (fixture name) (fixture name)) expected
  let shape (name reason : String) : List Verdict :=
    [rejected "zero" [s!"structure CheckFixtures.WrongText.{name}.State differs from the AST: {reason}"]]
  check "Right" stateAst [proven "zero"]
  check "Swapped" stateAst [rejected "zero" [differs]]
  check "QuotedText" stateAst [rejected "zero" [differs]]
  check "MissingValue" stateAst (shape "MissingValue" "constructors open, done, expected open, in-progress, done")
  check "ExtraValue" stateAst (shape "ExtraValue" "constructors open, in-progress, done, closed, expected open, in-progress, done")
  check "OtherOrder" stateAst (shape "OtherOrder" "constructors done, in-progress, open, expected open, in-progress, done")
  check "WithArgument" stateAst (shape "WithArgument" "constructor CheckFixtures.WrongText.WithArgument.State.done has different fields")
  check "Unreachable" stateAst (shape "Unreachable" "constructor CheckFixtures.WrongText.Unreachable.State.done has different fields")
  check "PlainString" stateAst (shape "PlainString" "it is not an inductive type")
  check "WrongConstant" isOpenAst
    [rejected "isOpen" ["CheckFixtures.WrongText.WrongConstant.table differs from the frontend's functions", "AST differs from the frontend's AST"]]
  check "PlainString" brandAst [proven "zero"]
  check "NumberId" brandAst (shape "NumberId" "it is not its base type")
  check "OtherInstance" brandAst [rejected "zero" [differs]]
  check "PlainString" (zeroOver [] .text) [proven "zero"]
  check "NumberId" (zeroOver [] .text) [rejected "zero" [differs]]
  check "OtherInstance" (zeroOver [] .text) [rejected "zero" [differs]]
  expectVerdicts "a choice with no values" (← checkModule (zeroOver [.choice "State" []] (.choice "State")) (fixture "Right") (fixture "Right"))
    (shape "Right" "a choice with no values has none to quantify over")

-- What a value means comes from the kernel's recursor and projections, never from the module's `casesOn` or `T.f`.
#eval show MetaM Unit from do
  let check (name fn : String) (decl : Ast.TypeDecl) (type : Ast.Ty) (result : Ast.Ty) (body : Ast.Expr) : MetaM Unit := do
    let ns := Name.mkStr `CheckFixtures.ForgedCases name
    unless (← getEnv).find? (Name.mkStr ns (fn ++ "__correct")) matches some (.thmInfo _) do
      throwError "forged cases, {name}: Lean did not accept {fn}__correct"
    let ast : Ast.Module :=
      { version := 6, source := "forged.theorem.ts", types := [decl]
        functions := [{ name := fn, params := [{ name := if name == "Record" then "p" else "s", type }], result, body }] }
    let reason := if name == "Record" then s!"structure {ns}.Pair differs from the AST: a reads another field" else differs
    expectVerdicts s!"forged cases, {name}" (← checkModule ast ns ns) [rejected fn [reason]]
  let variant (tag : String) : List Ast.Field := [{ name := "kind", type := .literal (.str tag) }]
  let isYes (tag : Option String) : Ast.Expr := .match_ "s" "Mode" tag [(.str "yes", .bool true)] (some (.bool false))
  check "Choice" "isYes" (.choice "Mode" ["yes", "no"]) (.choice "Mode") .bool (isYes none)
  check "Union" "isYes" (.union "Mode" "kind" [variant "yes", variant "no"]) (.union "Mode") .bool (isYes (some "kind"))
  check "Record" "first" (.record "Pair" [{ name := "a", type := .int }, { name := "b", type := .int }]) (.record "Pair") .int
    (.field (.var "p") "a")

private def onTrue : List Ast.Field := [{ name := "on", type := .literal (.bool true) }, { name := "n", type := .int }]

private def onFalse : List Ast.Field := [{ name := "on", type := .literal (.bool false) }]

private def zeroAst (variants : List (List Ast.Field)) : Ast.Module where
  version := 3
  source := "toggle.theorem.ts"
  types := [.union "Toggle" "on" variants]
  functions := [{ name := "zero", params := [{ name := "t", type := .union "Toggle" }], result := .int, body := .int 0 }]

#eval show MetaM Unit from do
  expectVerdicts "boolean tags" (← checkModule (zeroAst [onTrue, onFalse]) `StatementCheck.Tests.Toggle `StatementCheck.Tests.Toggle)
    [proven "zero"]
  expectVerdicts "boolean tags reordered"
    (← checkModule (zeroAst [onFalse, onTrue]) `StatementCheck.Tests.Toggle `StatementCheck.Tests.Toggle)
    [rejected "zero" ["structure StatementCheck.Tests.Toggle.Toggle differs from the AST: constructors true__, false__, expected false__, true__"]]

#eval show MetaM Unit from do
  let untagged := zeroAst [[{ name := "n", type := .int }], onFalse]
  expectVerdicts "variant without its tag" (← checkModule untagged `StatementCheck.Tests.Toggle `StatementCheck.Tests.Toggle)
    [rejected "zero" ["structure StatementCheck.Tests.Toggle.Toggle differs from the AST: a variant has no literal tag field on"]]

private def ledgerFunctions : List String :=
  ["purchaseTotal", "combinedPurchases", "kindTotals", "spendByRequester", "largestOtherSpend", "byAmount",
    "largestRequests", "isSortedByAmount", "spendOfFirst"]

#eval show MetaM Unit from do
  expectVerdicts "ledger" (← checkModule (← Ast.Module.load "Golden/Ledger.ast.json") `Golden.Ledger `Golden.Ledger)
    (ledgerFunctions.map proven)

/-- An ordered map declared as the list of pairs `IntMap Bool` unfolds to. -/
def Pairs.count (m : List (Int × Bool)) : Int := m.length

def Pairs.count__ast : Semantics.FunDecl where
  name := "count"
  params := ["m"]
  body := .length (.var "m")

def Pairs.table : Semantics.Table := [Pairs.count__ast]

open Semantics in
theorem Pairs.count__limit (m : List (Int × Bool)) :
    limit Pairs.table "count" [encode m] = .ok (encode (Pairs.count m)) := by
  translation_call Pairs.count__ast [Pairs.count__ast, Pairs.count]

open Semantics in
theorem Pairs.count__correct (m : List (Int × Bool)) :
    Returns Pairs.table "count" [encode m] (encode (Pairs.count m)) :=
  limit_ok.mp (Pairs.count__limit m)

private def countAst (value : Ast.Ty) : Ast.Module where
  version := 4
  source := "pairs.theorem.ts"
  types := []
  functions := [{ name := "count", params := [{ name := "m", type := .orderedMap value }], result := .int, body := .size (.var "m") }]

-- The control shows the theorem passes when the AST's value type is the Lean one, so only that type rejects it.
#eval show MetaM Unit from do
  expectVerdicts "orderedMap as its pairs" (← checkModule (countAst .bool) `StatementCheck.Tests.Pairs `StatementCheck.Tests.Pairs)
    [proven "count"]
  expectVerdicts "orderedMap with another value type"
    (← checkModule (countAst .int) `StatementCheck.Tests.Pairs `StatementCheck.Tests.Pairs) [rejected "count" [differs]]

def Entry.key (e : Int × Bool) : Int := e.1

def Entry.key__ast : Semantics.FunDecl where
  name := "key"
  params := ["e"]
  body := .field (.var "e") "key"

def Entry.table : Semantics.Table := [Entry.key__ast]

open Semantics in
theorem Entry.key__limit (e : Int × Bool) : limit Entry.table "key" [encode e] = .ok (encode (Entry.key e)) := by
  translation_call Entry.key__ast [Entry.key__ast, Entry.key]

open Semantics in
theorem Entry.key__correct (e : Int × Bool) : Returns Entry.table "key" [encode e] (encode (Entry.key e)) :=
  limit_ok.mp (Entry.key__limit e)

private def keyAst (value : Ast.Ty) : Ast.Module where
  version := 4
  source := "entry.theorem.ts"
  types := []
  functions := [{ name := "key", params := [{ name := "e", type := .entry value }], result := .int, body := .field (.var "e") "key" }]

#eval show MetaM Unit from do
  expectVerdicts "entry" (← checkModule (keyAst .bool) `StatementCheck.Tests.Entry `StatementCheck.Tests.Entry) [proven "key"]
  expectVerdicts "entry with another value type"
    (← checkModule (keyAst .int) `StatementCheck.Tests.Entry `StatementCheck.Tests.Entry) [rejected "key" [differs]]

/-! Version 5: function values, type parameters, recursive unions and imports, checked against the `Semantics`
reference modules, whose definitions and theorems are in the form the translator renders. -/

private def decodeAst (json : String) : MetaM Ast.Module :=
  match Lean.Json.parse json >>= Ast.Module.fromJson? with
  | .ok m => pure m
  | .error e => throwError "the AST did not decode: {e}"

/-- Longer keys first: each replacement may hold the keys after it. -/
private def fill (text : String) : String :=
  [("$DECL_ITEM", r#"{"kind": "record", "name": "Item", "fields": [{"name": "id", "type": $INT}, {"name": "amount", "type": $INT}]}"#),
    ("$DECL_RULE", r#"{"kind": "record", "name": "Rule", "fields": [{"name": "rate", "type": $INT}, {"name": "adjust", "type": $FN}]}"#),
    ("$FN", r#"{"kind": "function", "params": [$INT], "result": $INT}"#),
    ("$ONE_ITEM", r#"{"kind": "record", "name": "Item"}"#),
    ("$ITEMS", r#"{"kind": "array", "element": {"kind": "record", "name": "Item"}}"#),
    ("$TVAR", r#"{"kind": "typeVar", "name": "T"}"#),
    ("$TIER", r#"{"kind": "union", "name": "Tier"}"#),
    ("$INT", r#"{"kind": "int"}"#)].foldl (fun t (key, value) => t.replace key value) text

private def functionsJson : String := fill r#"{"version": 6, "source": "functions.theorem.ts", "types": [$DECL_ITEM, $DECL_RULE],
  "functions": [
    {"name": "sumBy", "typeParams": ["T"], "params": [{"name": "xs", "type": {"kind": "array", "element": $TVAR}},
      {"name": "f", "type": {"kind": "function", "params": [$TVAR], "result": $INT}}], "result": $INT,
      "body": {"kind": "fold", "array": {"kind": "var", "name": "xs"}, "init": {"kind": "int", "value": "0"}, "acc": "acc", "item": "x",
        "body": {"kind": "bin", "op": "add", "left": {"kind": "var", "name": "acc"},
          "right": {"kind": "apply", "fn": {"kind": "var", "name": "f"}, "args": [{"kind": "var", "name": "x"}]}}}},
    {"name": "amountTotal__lambda1", "params": [{"name": "r", "type": $ONE_ITEM}], "result": $INT,
      "lifted": {"parent": "amountTotal", "captures": []},
      "body": {"kind": "field", "record": {"kind": "var", "name": "r"}, "name": "amount"}},
    {"name": "amountTotal", "params": [{"name": "items", "type": $ITEMS}], "result": $INT,
      "body": {"kind": "call", "fn": "sumBy", "args": [{"kind": "var", "name": "items"}, {"kind": "closure", "fn": "amountTotal__lambda1", "captures": []}]}},
    {"name": "adder__lambda1", "params": [{"name": "k", "type": $INT}, {"name": "x", "type": $INT}], "result": $INT,
      "lifted": {"parent": "adder", "captures": ["k"]},
      "body": {"kind": "bin", "op": "add", "left": {"kind": "var", "name": "x"}, "right": {"kind": "var", "name": "k"}}},
    {"name": "adder", "params": [{"name": "k", "type": $INT}], "result": $FN,
      "body": {"kind": "closure", "fn": "adder__lambda1", "captures": ["k"]}},
    {"name": "addAll", "params": [{"name": "k", "type": $INT}, {"name": "xs", "type": {"kind": "array", "element": $INT}}],
      "result": {"kind": "array", "element": $INT},
      "body": {"kind": "map", "array": {"kind": "var", "name": "xs"}, "item": "x",
        "body": {"kind": "apply", "fn": {"kind": "call", "fn": "adder", "args": [{"kind": "var", "name": "k"}]}, "args": [{"kind": "var", "name": "x"}]}}},
    {"name": "applyRule", "params": [{"name": "r", "type": {"kind": "record", "name": "Rule"}}, {"name": "x", "type": $INT}], "result": $INT,
      "body": {"kind": "bin", "op": "add",
        "left": {"kind": "apply", "fn": {"kind": "field", "record": {"kind": "var", "name": "r"}, "name": "adjust"}, "args": [{"kind": "var", "name": "x"}]},
        "right": {"kind": "field", "record": {"kind": "var", "name": "r"}, "name": "rate"}}}]}"#

-- `FunctionTests` proves no theorem for its lifted lambdas; these state them like any function.
namespace Functions

open Semantics FunctionTests

theorem sumBy__correct : type_of% @FunctionTests.sumBy__correct := @FunctionTests.sumBy__correct

theorem amountTotal__lambda1__correct (r : Item) :
    Returns FunctionTests.table "amountTotal__lambda1" [encode r] (encode (amountTotal__lambda1 r)) :=
  limit_ok.mp (amountTotal__lambda1__limit r)

theorem amountTotal__correct : type_of% @FunctionTests.amountTotal__correct := @FunctionTests.amountTotal__correct

theorem adder__lambda1__correct (k : Int) (x : Int) :
    Returns FunctionTests.table "adder__lambda1" [encode k, encode x] (encode (adder__lambda1 k x)) :=
  limit_ok.mp (adder__lambda1__limit k x)

theorem adder__correct : type_of% @FunctionTests.adder__correct := @FunctionTests.adder__correct

theorem addAll__correct : type_of% @FunctionTests.addAll__correct := @FunctionTests.addAll__correct

theorem applyRule__correct : type_of% @FunctionTests.applyRule__correct := @FunctionTests.applyRule__correct

end Functions

-- A generic function with a function parameter, a function result, a record holding a function, and lifted lambdas.
#eval show MetaM Unit from do
  expectVerdicts "function values" (← checkModule (← decodeAst functionsJson) `FunctionTests `StatementCheck.Tests.Functions)
    (["sumBy", "amountTotal__lambda1", "amountTotal", "adder__lambda1", "adder", "addAll", "applyRule"].map proven)

private def recursionJson : String := fill r#"{"version": 6, "source": "recursion.theorem.ts",
  "types": [{"kind": "union", "name": "Tier", "tag": "kind", "variants": [
    {"fields": [{"name": "kind", "type": {"kind": "literal", "value": "flat"}}, {"name": "rate", "type": $INT}]},
    {"fields": [{"name": "kind", "type": {"kind": "literal", "value": "split"}}, {"name": "first", "type": $TIER}, {"name": "rest", "type": $TIER}]}]}],
  "functions": [
    {"name": "tierTotal", "params": [{"name": "t", "type": $TIER}], "result": $INT, "recursion": {"kind": "union", "param": "t"},
      "body": {"kind": "match", "on": "t", "union": "Tier", "arms": [{"tag": "flat", "body": {"kind": "field", "record": {"kind": "var", "name": "t"}, "name": "rate"}}],
        "default": {"kind": "bin", "op": "add",
          "left": {"kind": "call", "fn": "tierTotal", "args": [{"kind": "field", "record": {"kind": "var", "name": "t"}, "name": "first"}]},
          "right": {"kind": "call", "fn": "tierTotal", "args": [{"kind": "field", "record": {"kind": "var", "name": "t"}, "name": "rest"}]}}}},
    {"name": "sumAll", "params": [{"name": "xs", "type": {"kind": "array", "element": $INT}}], "result": $INT, "recursion": {"kind": "uncons", "param": "xs"},
      "body": {"kind": "let", "name": "u", "type": {"kind": "nullable", "inner": {"kind": "uncons", "element": $INT}},
        "value": {"kind": "uncons", "array": {"kind": "var", "name": "xs"}},
        "body": {"kind": "ifNull", "value": {"kind": "var", "name": "u"}, "then": {"kind": "int", "value": "0"},
          "else": {"kind": "bin", "op": "add", "left": {"kind": "field", "record": {"kind": "var", "name": "u"}, "name": "head"},
            "right": {"kind": "call", "fn": "sumAll", "args": [{"kind": "field", "record": {"kind": "var", "name": "u"}, "name": "tail"}]}}}}},
    {"name": "triangle", "params": [{"name": "n", "type": $INT}], "result": $INT, "recursion": {"kind": "countdown", "param": "n"},
      "body": {"kind": "if", "cond": {"kind": "cmp", "op": "le", "left": {"kind": "var", "name": "n"}, "right": {"kind": "int", "value": "0"}},
        "then": {"kind": "int", "value": "0"},
        "else": {"kind": "bin", "op": "add", "left": {"kind": "var", "name": "n"},
          "right": {"kind": "call", "fn": "triangle", "args": [{"kind": "bin", "op": "sub", "left": {"kind": "var", "name": "n"}, "right": {"kind": "int", "value": "1"}}]}}}},
    {"name": "tierTotals", "params": [{"name": "ts", "type": {"kind": "array", "element": $TIER}}], "result": {"kind": "array", "element": $INT},
      "body": {"kind": "map", "array": {"kind": "var", "name": "ts"}, "item": "t", "body": {"kind": "call", "fn": "tierTotal", "args": [{"kind": "var", "name": "t"}]}}}]}"#

#eval show MetaM Unit from do
  expectVerdicts "recursion" (← checkModule (← decodeAst recursionJson) `RecursionTests `RecursionTests)
    (["tierTotal", "sumAll", "triangle", "tierTotals"].map proven)

/-- A recursive union whose `Encode` instance drops the tail: a statement over it would range over every chain
while relating only its first link to the value the table receives. -/
inductive Chain.Chain where
  | done
  | link (rest : Chain.Chain)

def Chain.Chain.toValue : Chain.Chain → Semantics.Value
  | .done => .record [("kind", .str "done")]
  | .link _ => .record [("kind", .str "link"), ("rest", .null)]

instance : Semantics.Encode Chain.Chain := ⟨Chain.Chain.toValue⟩

def Chain.zero (_ : Chain.Chain) : Int := 0

def Chain.zero__ast : Semantics.FunDecl where
  name := "zero"
  params := ["c"]
  body := .int 0

def Chain.table : Semantics.Table := [Chain.zero__ast]

open Semantics in
theorem Chain.zero__limit (c : Chain.Chain) : limit Chain.table "zero" [encode c] = .ok (encode (Chain.zero c)) := by
  translation_call Chain.zero__ast [Chain.zero__ast, Chain.zero]

open Semantics in
theorem Chain.zero__correct (c : Chain.Chain) : Returns Chain.table "zero" [encode c] (encode (Chain.zero c)) :=
  limit_ok.mp (Chain.zero__limit c)

private def chainAst : Ast.Module where
  version := 5
  source := "chain.theorem.ts"
  types := [.union "Chain" "kind" [[{ name := "kind", type := .literal (.str "done") }],
    [{ name := "kind", type := .literal (.str "link") }, { name := "rest", type := .union "Chain" }]]]
  functions := [{ name := "zero", params := [{ name := "c", type := .union "Chain" }], result := .int, body := .int 0 }]

-- Fails if a recursive union's encoder were taken from its `Encode` instance without the kernel checking each constructor.
#eval show MetaM Unit from do
  unless (← getEnv).find? ``StatementCheck.Tests.Chain.zero__correct matches some (.thmInfo _) do
    throwError "chain: Lean did not accept zero__correct"
  expectVerdicts "recursive encoder" (← checkModule chainAst `StatementCheck.Tests.Chain `StatementCheck.Tests.Chain)
    [rejected "zero" ["the Encode instance of Chain does not encode StatementCheck.Tests.Chain.Chain.link as the AST's fields do"]]

/-- A record holding a function whose `Rep` leaves the function unrelated: a statement over it would hold for every
function value at all. -/
structure LooseRep.Rule where
  rate : Int
  adjust : Int → Int

def LooseRep.Rule.Rep (_ : Semantics.Table) (v : Semantics.Value) (r : LooseRep.Rule) : Prop :=
  ∃ fv, v = .record [("rate", Semantics.encode r.rate), ("adjust", fv)]

def LooseRep.rateOf (r : LooseRep.Rule) : Int := r.rate

def LooseRep.rateOf__ast : Semantics.FunDecl where
  name := "rateOf"
  params := ["r"]
  body := .field (.var "r") "rate"

def LooseRep.table : Semantics.Table := [LooseRep.rateOf__ast]

open Semantics in
theorem LooseRep.rateOf__correct (rv : Value) (r : LooseRep.Rule) (hr : LooseRep.Rule.Rep LooseRep.table rv r) :
    Returns LooseRep.table "rateOf" [rv] (encode (LooseRep.rateOf r)) := by
  obtain ⟨fv, rfl⟩ := hr
  have h : limit LooseRep.table "rateOf" [.record [("rate", encode r.rate), ("adjust", fv)]] = .ok (encode (LooseRep.rateOf r)) := by
    translation_call LooseRep.rateOf__ast [LooseRep.rateOf__ast, LooseRep.rateOf]
  exact limit_ok.mp h

private def rateOfAst : Ast.Module where
  version := 5
  source := "looseRep.theorem.ts"
  types := [.record "Rule" [{ name := "rate", type := .int }, { name := "adjust", type := .function [.int] .int }]]
  functions := [{ name := "rateOf", params := [{ name := "r", type := .record "Rule" }], result := .int, body := .field (.var "r") "rate" }]

#eval show MetaM Unit from do
  unless (← getEnv).find? ``StatementCheck.Tests.LooseRep.rateOf__correct matches some (.thmInfo _) do
    throwError "loose Rep: Lean did not accept rateOf__correct"
  expectVerdicts "loose Rep" (← checkModule rateOfAst `StatementCheck.Tests.LooseRep `StatementCheck.Tests.LooseRep)
    [rejected "rateOf" ["StatementCheck.Tests.LooseRep.Rule.Rep differs from the relation the AST's fields give"]]

private def importsJson (module : String) : String := (fill r#"{"version": 6, "source": "imports.theorem.ts",
  "imports": [{"source": "functions.theorem.ts", "module": "$MODULE", "types": [$DECL_ITEM, $DECL_RULE],
    "functions": [{"name": "sumBy", "typeParams": ["T"], "params": [{"name": "xs", "type": {"kind": "array", "element": $TVAR}},
      {"name": "f", "type": {"kind": "function", "params": [$TVAR], "result": $INT}}], "result": $INT}]}],
  "types": [],
  "functions": [
    {"name": "doubledTotal__lambda1", "params": [{"name": "r", "type": $ONE_ITEM}], "result": $INT,
      "lifted": {"parent": "doubledTotal", "captures": []},
      "body": {"kind": "bin", "op": "mul", "left": {"kind": "field", "record": {"kind": "var", "name": "r"}, "name": "amount"}, "right": {"kind": "int", "value": "2"}}},
    {"name": "doubledTotal", "params": [{"name": "items", "type": $ITEMS}], "result": $INT,
      "body": {"kind": "call", "fn": "sumBy", "args": [{"kind": "var", "name": "items"}, {"kind": "closure", "fn": "doubledTotal__lambda1", "captures": []}]}}]}"#).replace
  "$MODULE" module

namespace Imports

open Semantics

theorem doubledTotal__lambda1__correct (r : FunctionTests.Item) :
    Returns ImportTests.table "doubledTotal__lambda1" [encode r] (encode (ImportTests.doubledTotal__lambda1 r)) :=
  limit_ok.mp (ImportTests.doubledTotal__lambda1__limit r)

theorem doubledTotal__correct : type_of% @ImportTests.doubledTotal__correct := @ImportTests.doubledTotal__correct

end Imports

-- The control names the module that declares Item; naming another one rejects, so the import's namespace is the one used.
#eval show MetaM Unit from do
  let ast ← decodeAst (importsJson "FunctionTests")
  let check (ast : Ast.Module) := checkModule ast `ImportTests `StatementCheck.Tests.Imports (`Semantics ++ ·.toName)
  expectVerdicts "imports" (← check ast) [proven "doubledTotal__lambda1", proven "doubledTotal"]
  -- The table of the import, declared by another module than the import, is one that nobody checked.
  expectVerdicts "an import's table from elsewhere" (← checkModule ast `ImportTests `StatementCheck.Tests.Imports)
    (["doubledTotal__lambda1", "doubledTotal"].map (rejected · ["FunctionTests.table is not declared by the module FunctionTests"]))
  let notStructure (n : String) := s!"structure RecursionTests.{n} differs from the AST: it is not a structure"
  expectVerdicts "imported types in another namespace"
    (← checkModule (← decodeAst (importsJson "RecursionTests")) `ImportTests `StatementCheck.Tests.Imports)
    (["doubledTotal__lambda1", "doubledTotal"].map (rejected · [notStructure "Item", notStructure "Rule"]))

/-- The module's own `sumBy` stands behind the one of its import, so every statement would be about the other. -/
def Hidden.table : Semantics.Table :=
  FunctionTests.table ++ [{ name := "sumBy", params := ["x"], body := .bin .add (.var "x") (.int 100) }]

-- The AST leaves `sumBy` out of the import's functions, so the reader sees no name twice.
#eval show MetaM Unit from do
  let own := literalAst.functions.map ({ · with name := "sumBy" })
  let ast : Ast.Module := { literalAst with functions := own, imports := [{ source := "f", module := "FunctionTests", types := [], functions := [] }] }
  expectVerdicts "an import's function in front of the module's own"
    (← checkModule ast `StatementCheck.Tests.Hidden `StatementCheck.Tests.Hidden (`Semantics ++ ·.toName))
    [rejected "sumBy" ["StatementCheck.Tests.Hidden.table holds an imported function sumBy in front of the module's own"]]

/-- Two imports that both have a `sumBy`: every call reaches the one of `FunctionTests`. -/
def Clash.table : Semantics.Table :=
  FunctionTests.table ++ (Golden.CreditWallet.Money.table ++ literalAst.functions.map (·.toFunDecl))

-- The AST leaves `sumBy` out of the one import and lists it under the other.
#eval show MetaM Unit from do
  let sumBy : Ast.Signature := { name := "sumBy", params := [], result := .int }
  let ast : Ast.Module := { literalAst with imports := [
    { source := "m", module := "Golden.CreditWallet.Money", types := [], functions := [sumBy], joined := true },
    { source := "f", module := "FunctionTests", types := [], functions := [] }] }
  let moduleOf (name : String) := if name == "FunctionTests" then `Semantics.FunctionTests else name.toName
  expectVerdicts "two imports with one function name"
    (← checkModule ast `StatementCheck.Tests.Clash `StatementCheck.Tests.Clash moduleOf)
    (literalAst.functions.map (rejected ·.name
      ["StatementCheck.Tests.Clash.table holds another function sumBy than the module Golden.CreditWallet.Money"]))

-- A table without the import's functions in front of the module's own is another program.
#eval show MetaM Unit from do
  let ast ← decodeAst (importsJson "FunctionTests")
  expectVerdicts "table without its import" (← checkModule { ast with imports := [] } `ImportTests `StatementCheck.Tests.Imports)
    (["doubledTotal__lambda1", "doubledTotal"].map (rejected · ["ImportTests.table differs from the frontend's functions"]))

private def keepAst5 : Ast.Module where
  version := 5
  source := "missingApplies.theorem.ts"
  types := []
  functions := [{
    name := "keep", params := [{ name := "x", type := .int }, { name := "f", type := .function [.int] .int }], result := .int
    body := .var "x" }]

open Semantics CheckFixtures.MissingApplies in
theorem MissingAppliesControl.keep__correct (x : Int) (fv : Value) (f : Int → Int)
    (_ : ∀ y : Int, Applies table fv [encode y] (encode (f y))) : Returns table "keep" [encode x, fv] (encode (keep x f)) :=
  CheckFixtures.MissingApplies.keep__correct x fv f

-- The control states the hypothesis and passes, so only its absence rejects the fixture.
#eval show MetaM Unit from do
  expectVerdicts "function parameter with its hypothesis"
    (← checkModule keepAst5 `CheckFixtures.MissingApplies `StatementCheck.Tests.MissingAppliesControl) [proven "keep"]
  expectVerdicts "function parameter without its hypothesis"
    (← checkModule keepAst5 `CheckFixtures.MissingApplies `CheckFixtures.MissingApplies) [rejected "keep" [differs]]

private def adderAst : Ast.Module where
  version := 5
  source := "weakResult.theorem.ts"
  types := []
  functions := [
    { name := "adder__lambda1", params := [{ name := "k", type := .int }, { name := "x", type := .int }], result := .int
      body := .bin .add (.var "x") (.var "k"), lifted := some { parent := "adder", captures := ["k"] } },
    { name := "adder", params := [{ name := "k", type := .int }], result := .function [.int] .int, body := .closure "adder__lambda1" ["k"] }]

theorem WeakResultControl.adder__lambda1__correct : type_of% @CheckFixtures.WeakResult.adder__lambda1__correct :=
  @CheckFixtures.WeakResult.adder__lambda1__correct

open Semantics CheckFixtures.WeakResult in
theorem WeakResultControl.adder__correct (k : Int) :
    ∃ v, Returns table "adder" [encode k] v ∧ ∀ x : Int, Applies table v [encode x] (encode (adder k x)) := by
  obtain ⟨v, hv, hap⟩ := adder__limit k
  exact ⟨v, limit_ok.mp hv, fun x => limit_apply.mp (hap x)⟩

#eval show MetaM Unit from do
  expectVerdicts "function result that applies"
    (← checkModule adderAst `CheckFixtures.WeakResult `StatementCheck.Tests.WeakResultControl)
    [proven "adder__lambda1", proven "adder"]
  expectVerdicts "function result without Applies" (← checkModule adderAst `CheckFixtures.WeakResult `CheckFixtures.WeakResult)
    [proven "adder__lambda1", rejected "adder" [differs]]

private def countAst5 : Ast.Module where
  version := 5
  source := "genericNoEncode.theorem.ts"
  types := []
  functions := [{
    name := "count", typeParams := ["T"], params := [{ name := "xs", type := .array (.typeVar "T") }], result := .int
    body := .length (.var "xs") }]

open Semantics CheckFixtures.GenericNoEncode in
theorem GenericControl.count__correct {T : Type} [Encode T] (xs : List T) :
    Returns table "count" [encode xs] (encode (count xs)) :=
  limit_ok.mp (count__limit xs)

#eval show MetaM Unit from do
  expectVerdicts "type parameter with Encode"
    (← checkModule countAst5 `CheckFixtures.GenericNoEncode `StatementCheck.Tests.GenericControl) [proven "count"]
  expectVerdicts "type parameter without Encode"
    (← checkModule countAst5 `CheckFixtures.GenericNoEncode `CheckFixtures.GenericNoEncode) [rejected "count" [differs]]

-- A function type whose parameter is itself a function has no statement form: the checker throws, never passes.
#eval show MetaM Unit from do
  let ast := { keepAst5 with functions := keepAst5.functions.map fun f =>
    { f with params := [{ name := "x", type := .int }, { name := "f", type := .function [.function [.int] .int] .int }] } }
  let threw ← try discard (checkModule ast `CheckFixtures.MissingApplies `StatementCheck.Tests.MissingAppliesControl); pure false
    catch _ => pure true
  unless threw do throwError "higher-order function parameter: the checker returned verdicts instead of failing"

/-- The credit wallet's four modules, each with every function of its AST, in AST order. -/
private def walletModules : List (String × Name × List String) :=
  [("Golden/CreditWallet/Money.ast.json", `Golden.CreditWallet.Money, ["maxAmount", "isAmount", "sumBy"]),
    ("Golden/CreditWallet/Rules.ast.json", `Golden.CreditWallet.Rules,
      ["ruleGrant", "isValidRule", "withGrantRule", "spendFloor", "isValidLastDay"]),
    ("Golden/CreditWallet/Wallet.ast.json", `Golden.CreditWallet.Wallet,
      ["maxCycleLength", "maxSpends", "isValidSpend", "isValid", "proratedGrant", "carriedOver", "spendAmount",
        "sumAmounts", "countsAgainstCarry", "onOrBefore__lambda1", "onOrBefore", "spentThrough", "unspentCarry",
        "expiredAmount", "closeCycle", "withSpend", "canSpend"]),
    ("Golden/CreditWallet/Cycles.ast.json", `Golden.CreditWallet.Cycles, ["nextCycle", "closeCycles"])]

#eval show MetaM Unit from do
  let mut failures : List String := []
  for (file, module, functions) in walletModules do
    let actual ← checkModule (← Ast.Module.load file) module module
    unless actual == functions.map proven do
      failures := failures ++ [s!"{module}: {repr (actual.filter (·.status != "proven"))}, verdicts for {actual.map (·.name)}"]
  unless failures.isEmpty do throwError "credit wallet: {String.intercalate "\n" failures}"

/-! One session checks several modules, and a proof the kernel accepted is not replayed again. Reuse must never
change a verdict. -/

private def plusAst (names : List String) : Ast.Module where
  version := 1
  source := "sharedForgery.theorem.ts"
  types := []
  functions := names.map fun name =>
    { name, params := [{ name := "x", type := .int }], result := .int, body := .bin .add (.var "x") (.int 1) }

private def unchecked := "proof does not pass the kernel"

-- `three` fails after `two` did, and `four` passes after both: a rejected theorem never enters what later proofs reuse.
#eval show MetaM Unit from do
  expectVerdicts "proofs sharing a forged theorem"
    (← checkModule (plusAst ["one", "two", "three", "four"]) `CheckFixtures.SharedForgery `CheckFixtures.SharedForgery)
    [proven "one", rejected "two" [unchecked], rejected "three" [unchecked], proven "four"]

-- Every `SameName` module declares `addHundred` and its theorem. What the kernel accepted for the first module of a
-- list must not stand for the same names in the next: `Control`'s definitions and lemma, then `Axiom`'s axiom.
#eval show MetaM Unit from do
  let own (module : Name) : Verdict := match module with
    | `Control => proven "addHundred"
    | `Axiom => rejected "addHundred" ["unapproved axioms: CheckFixtures.SameName.cheat"]
    | `Replaced => rejected "addHundred" ["unapproved axioms: sorryAx"]
    | _ => rejected "addHundred" [unchecked]
  let session ← Session.start
  for modules in [[`Control, `Redefined, `Dangling, `Forged, `Control], [`Axiom, `Laundered, `Control], [`Laundered, `Forged, `Dangling, `Redefined], [`Control, `Replaced, `Control]] do
    session.replayer.accepted.set session.replayer.base
    for module in modules do
      let env ← session.importModule (`CheckFixtures.SameName ++ module)
      let context : Core.Context := { fileName := "<tests>", fileMap := default }
      let ns : Namespaces := { defs := `CheckFixtures.SameName, theorems := `CheckFixtures.SameName }
      let (verdicts, _) ← (checkModuleWith session.replayer literalAst ns).toIO context { env }
      expectVerdicts s!"{module}, checked in the order {modules}" verdicts [own module]

end StatementCheck.Tests
