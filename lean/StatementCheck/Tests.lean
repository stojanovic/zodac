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
import Golden.Decision.Equiv
import Golden.Ledger.Equiv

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

def Toggle.table__zero : Semantics.Calls := Semantics.extend Semantics.noCalls Toggle.zero__ast

open Semantics in
theorem Toggle.zero__correct (t : Toggle.Toggle) : Toggle.table__zero "zero" [encode t] = .ok (encode (Toggle.zero t)) := by
  cases t <;> translation_equiv [Toggle.table__zero, Toggle.zero__ast, Toggle.zero]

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
  expectVerdicts "changed AST" (← checkModule ast `Golden.Purchase `Golden.Purchase)
    [rejected "decideRequest" [differs, "AST differs from the frontend's AST"], rejected "decideMonth" [differs]]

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

def Pairs.table__count : Semantics.Calls := Semantics.extend Semantics.noCalls Pairs.count__ast

open Semantics in
theorem Pairs.count__correct (m : List (Int × Bool)) :
    Pairs.table__count "count" [encode m] = .ok (encode (Pairs.count m)) := by
  translation_equiv [Pairs.table__count, Pairs.count__ast, Pairs.count]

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

def Entry.table__key : Semantics.Calls := Semantics.extend Semantics.noCalls Entry.key__ast

open Semantics in
theorem Entry.key__correct (e : Int × Bool) : Entry.table__key "key" [encode e] = .ok (encode (Entry.key e)) := by
  translation_equiv [Entry.table__key, Entry.key__ast, Entry.key]

private def keyAst (value : Ast.Ty) : Ast.Module where
  version := 4
  source := "entry.theorem.ts"
  types := []
  functions := [{ name := "key", params := [{ name := "e", type := .entry value }], result := .int, body := .field (.var "e") "key" }]

#eval show MetaM Unit from do
  expectVerdicts "entry" (← checkModule (keyAst .bool) `StatementCheck.Tests.Entry `StatementCheck.Tests.Entry) [proven "key"]
  expectVerdicts "entry with another value type"
    (← checkModule (keyAst .int) `StatementCheck.Tests.Entry `StatementCheck.Tests.Entry) [rejected "key" [differs]]

end StatementCheck.Tests
