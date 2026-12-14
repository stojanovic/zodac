import StatementCheck.Check
import Golden.Purchase.Equiv
import CheckFixtures.ExtraHypothesis
import CheckFixtures.SwappedStatement
import CheckFixtures.UnapprovedAxiom
import CheckFixtures.Missing
import CheckFixtures.Literal
import CheckFixtures.WrongEncoder
import CheckFixtures.UncheckedProof

/-! Fails the build unless the statement checker gives every fixture exactly the expected verdicts. -/

namespace StatementCheck.Tests

open Lean Meta

set_option linter.defProp false in
/-- A Prop-typed `def` with a correct statement: only the "not a theorem" check can reject it. -/
def NotATheorem.addHundred_correct := CheckFixtures.Literal.addHundred_correct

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
  types := [{ name := "Box", fields := [{ name := "value", type := .int }] }]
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
  { m with types := m.types.map fun t =>
      if t.name == "Totals" then
        { t with fields := match t.fields with
          | a :: b :: rest => b :: a :: rest
          | fs => fs }
      else t }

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
    [proven "decideRequest", rejected "decideMonth" ["missing constant CheckFixtures.Missing.decideMonth_correct"]]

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

-- Fails if encoders came from the generated `Encode` instances: Lean accepted `keep_correct` only because
-- the fixture's instance hides the field.
#eval show MetaM Unit from do
  unless (← getEnv).find? ``CheckFixtures.WrongEncoder.keep_correct matches some (.thmInfo _) do
    throwError "wrong encoder: Lean did not accept keep_correct"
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

end StatementCheck.Tests
