import Golden.Purchase.Equiv
import Lean

open Lean Meta
open Semantics (encode Value FunDecl)

deriving instance ToExpr for Semantics.BinOp
deriving instance ToExpr for Semantics.Expr
deriving instance ToExpr for Semantics.FunDecl

namespace Probe

/-- A deliberately weakened theorem: Lean accepts its proof, the checker must not. -/
theorem extraHyp (limits : Golden.Purchase.Limits) (totals : Golden.Purchase.Totals) (request : Golden.Purchase.Request)
    (_h : request.amount = 0) :
    Golden.Purchase.table_decideRequest "decideRequest" [encode limits, encode totals, encode request] =
      .ok (encode (Golden.Purchase.decideRequest limits totals request)) := by
  translation_equiv [Golden.Purchase.table_decideRequest, Golden.Purchase.decideRequest_ast, Golden.Purchase.decideRequest]

/-- A wrong encoder the translator could have emitted: it hides every field. -/
def constEncode : Golden.Purchase.Totals → Value := fun _ => .int 0

end Probe

-- The frontend's AST, written out here as the checker would decode it from JSON.
def frontendAst : FunDecl :=
  ⟨"decideRequest", ["limits", "totals", "request"],
    .let_ "committed" (.bin .add (.field (.var "totals") "approved") (.field (.var "totals") "escalated")) (.let_ "after" (.bin .add (.var "committed") (.field (.var "request") "amount")) (.ite (.bin .le (.var "after") (.field (.var "limits") "autoApprove")) (.record [("approved", .bin .add (.field (.var "totals") "approved") (.field (.var "request") "amount")), ("escalated", .field (.var "totals") "escalated"), ("rejected", .field (.var "totals") "rejected")]) (.ite (.bin .le (.var "after") (.field (.var "limits") "hard")) (.record [("approved", .field (.var "totals") "approved"), ("escalated", .bin .add (.field (.var "totals") "escalated") (.field (.var "request") "amount")), ("rejected", .field (.var "totals") "rejected")]) (.record [("approved", .field (.var "totals") "approved"), ("escalated", .field (.var "totals") "escalated"), ("rejected", .bin .add (.field (.var "totals") "rejected") (.field (.var "request") "amount"))]))))⟩

/-- The expected encoder for a record type, built from the AST's field list, never from the generated instance. -/
def recordEncoder (ty : Name) (fields : List String) : MetaM Expr := do
  withLocalDeclD `r (mkConst ty) fun r => do
    let pairs ← fields.mapM fun f => do
      let v ← mkAppM ``Semantics.Encode.encode #[← mkAppM (ty ++ f.toName) #[r]]
      mkAppM ``Prod.mk #[mkStrLit f, v]
    let lst ← mkListLit (← mkAppM ``Prod #[mkConst ``String, mkConst ``Semantics.Value]) pairs
    mkLambdaFVars #[r] (mkApp (mkConst ``Semantics.Value.record) lst)

def expectedStatement (theTable : Expr) : MetaM Expr := do
  let ns := `Golden.Purchase
  let encLimits ← recordEncoder (ns ++ `Limits) ["autoApprove", "hard"]
  let encTotals ← recordEncoder (ns ++ `Totals) ["approved", "escalated", "rejected"]
  let encRequest ← recordEncoder (ns ++ `Request) ["id", "amount"]
  withLocalDeclsD #[(`limits, fun _ => pure (mkConst (ns ++ `Limits))), (`totals, fun _ => pure (mkConst (ns ++ `Totals))),
      (`request, fun _ => pure (mkConst (ns ++ `Request)))] fun xs => do
    let args ← mkListLit (mkConst ``Semantics.Value)
      [mkApp encLimits xs[0]!, mkApp encTotals xs[1]!, mkApp encRequest xs[2]!]
    let lhs := mkApp2 theTable (mkStrLit "decideRequest") args
    let result := mkAppN (mkConst (ns ++ `decideRequest)) xs
    let rhs ← mkAppOptM ``Except.ok #[mkConst ``String, mkConst ``Semantics.Value, mkApp encTotals result]
    mkForallFVars xs (← mkEq lhs rhs)

/-- Asks the kernel whether `proof` proves `expected`, by adding a fresh theorem. -/
def kernelAccepts (label : String) (expected : Expr) (proof : Name) : MetaM Unit := do
  let decl := Declaration.thmDecl { name := Name.mkStr `kernelRecheck (label.replace " " "_"), levelParams := [], type := expected, value := mkConst proof }
  match Lean.Kernel.Environment.addDecl (← getEnv).toKernelEnv {} decl with
  | .ok _ => logInfo m!"{label}: kernel ACCEPTS"
  | .error _ => logInfo m!"{label}: kernel REJECTS"

def elaboratedLiteral : Semantics.Expr := .bin .add (.var "x") (.int 100)
def elaboratedNegative : Semantics.Expr := .int (-5)

#eval show MetaM Unit from do
  let env ← getEnv
  let some info := env.find? ``elaboratedNegative | throwError "missing"
  logInfo m!"negative literal syntactic eqv: {info.value!.eqv (toExpr (Semantics.Expr.int (-5)))}"

#eval show MetaM Unit from do
  let env ← getEnv
  let some info := env.find? ``elaboratedLiteral | throwError "missing"
  let fresh := toExpr (Semantics.Expr.bin .add (.var "x") (.int 100))
  let other := toExpr (Semantics.Expr.bin .add (.var "x") (.int 101))
  let show? (r : Except Kernel.Exception Bool) : String := match r with | .ok b => toString b | .error _ => "error"
  logInfo m!"literal syntactic eqv: {info.value!.eqv fresh}; kernel defeq: {show? (Lean.Kernel.isDefEq env {} info.value! fresh)}; kernel defeq with 101: {show? (Lean.Kernel.isDefEq env {} info.value! other)}"

#eval show MetaM Unit from do
  -- The table is rebuilt from the frontend's AST, not taken from the generated constant.
  let table := mkApp2 (mkConst ``Semantics.extend) (mkConst ``Semantics.noCalls) (toExpr frontendAst)
  let expected ← expectedStatement table
  kernelAccepts "golden decideRequest_correct" expected ``Golden.Purchase.decideRequest_correct
  kernelAccepts "extra hypothesis" expected ``Probe.extraHyp
  -- A frontend AST that differs (add changed to sub) must make the golden proof fail.
  let wrongAst : FunDecl := { frontendAst with body := match frontendAst.body with
    | .let_ x (.bin .add a b) rest => .let_ x (.bin .sub a b) rest
    | e => e }
  let wrongTable := mkApp2 (mkConst ``Semantics.extend) (mkConst ``Semantics.noCalls) (toExpr wrongAst)
  kernelAccepts "different frontend AST" (← expectedStatement wrongTable) ``Golden.Purchase.decideRequest_correct
