-- Generated from Golden/Decision.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Golden.Decision

open Semantics

abbrev Cents := { n : Int // n > 0 }

abbrev RequestId := Int

structure Limits where
  autoApprove : Int
  hard : NonZero

instance : Encode Limits := ⟨fun r => .record [("autoApprove", encode r.autoApprove), ("hard", encode r.hard)]⟩

@[translation_simp ←] theorem Limits.encode_mk (autoApprove : Int) (hard : NonZero) :
    encode (Limits.mk autoApprove hard) = .record [("autoApprove", encode autoApprove), ("hard", encode hard)] := rfl

@[translation_simp] theorem Limits.field_autoApprove (r : Limits) : getField (encode r) "autoApprove" = .ok (encode r.autoApprove) := rfl

@[translation_simp] theorem Limits.field_hard (r : Limits) : getField (encode r) "hard" = .ok (encode r.hard) := rfl

structure Totals where
  approved : Int
  escalated : Int
  rejected : Int

instance : Encode Totals := ⟨fun r => .record [("approved", encode r.approved), ("escalated", encode r.escalated), ("rejected", encode r.rejected)]⟩

@[translation_simp ←] theorem Totals.encode_mk (approved : Int) (escalated : Int) (rejected : Int) :
    encode (Totals.mk approved escalated rejected) = .record [("approved", encode approved), ("escalated", encode escalated), ("rejected", encode rejected)] := rfl

@[translation_simp] theorem Totals.field_approved (r : Totals) : getField (encode r) "approved" = .ok (encode r.approved) := rfl

@[translation_simp] theorem Totals.field_escalated (r : Totals) : getField (encode r) "escalated" = .ok (encode r.escalated) := rfl

@[translation_simp] theorem Totals.field_rejected (r : Totals) : getField (encode r) "rejected" = .ok (encode r.rejected) := rfl

structure RawRequest where
  id : Int
  amount : Int
  waived : Bool

instance : Encode RawRequest := ⟨fun r => .record [("id", encode r.id), ("amount", encode r.amount), ("waived", encode r.waived)]⟩

@[translation_simp ←] theorem RawRequest.encode_mk (id : Int) (amount : Int) (waived : Bool) :
    encode (RawRequest.mk id amount waived) = .record [("id", encode id), ("amount", encode amount), ("waived", encode waived)] := rfl

@[translation_simp] theorem RawRequest.field_id (r : RawRequest) : getField (encode r) "id" = .ok (encode r.id) := rfl

@[translation_simp] theorem RawRequest.field_amount (r : RawRequest) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

@[translation_simp] theorem RawRequest.field_waived (r : RawRequest) : getField (encode r) "waived" = .ok (encode r.waived) := rfl

structure Request where
  id : RequestId
  amount : Cents
  waived : Bool

instance : Encode Request := ⟨fun r => .record [("id", encode r.id), ("amount", encode r.amount), ("waived", encode r.waived)]⟩

@[translation_simp ←] theorem Request.encode_mk (id : RequestId) (amount : Cents) (waived : Bool) :
    encode (Request.mk id amount waived) = .record [("id", encode id), ("amount", encode amount), ("waived", encode waived)] := rfl

@[translation_simp] theorem Request.field_id (r : Request) : getField (encode r) "id" = .ok (encode r.id) := rfl

@[translation_simp] theorem Request.field_amount (r : Request) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

@[translation_simp] theorem Request.field_waived (r : Request) : getField (encode r) "waived" = .ok (encode r.waived) := rfl

inductive RequestError where
  | nonPositiveAmount (amount : Int)

instance : Encode RequestError := ⟨fun
  | .nonPositiveAmount amount => .record [("kind", .str "nonPositiveAmount"), ("amount", encode amount)]⟩

@[translation_simp] theorem RequestError.encode_nonPositiveAmount (amount : Int) :
    encode (RequestError.nonPositiveAmount amount) = .record [("kind", .str "nonPositiveAmount"), ("amount", encode amount)] := rfl

inductive Decision where
  | approved (amount : Cents)
  | escalated (amount : Cents)
  | rejected (amount : Cents) (excess : Int)

instance : Encode Decision := ⟨fun
  | .approved amount => .record [("kind", .str "approved"), ("amount", encode amount)]
  | .escalated amount => .record [("kind", .str "escalated"), ("amount", encode amount)]
  | .rejected amount excess => .record [("kind", .str "rejected"), ("amount", encode amount), ("excess", encode excess)]⟩

@[translation_simp] theorem Decision.encode_approved (amount : Cents) :
    encode (Decision.approved amount) = .record [("kind", .str "approved"), ("amount", encode amount)] := rfl

@[translation_simp] theorem Decision.encode_escalated (amount : Cents) :
    encode (Decision.escalated amount) = .record [("kind", .str "escalated"), ("amount", encode amount)] := rfl

@[translation_simp] theorem Decision.encode_rejected (amount : Cents) (excess : Int) :
    encode (Decision.rejected amount excess) = .record [("kind", .str "rejected"), ("amount", encode amount), ("excess", encode excess)] := rfl

@[translation_def] def cents (n : Int) : Option Cents :=
  if h : n > 0 then
    some ⟨n, h⟩
  else
    none

@[translation_def] def validate (raw : RawRequest) : Except RequestError Request :=
  let amount : Option Cents := cents raw.amount
  match amount with
  | none => .error (.nonPositiveAmount raw.amount)
  | some amount => .ok { id := raw.id, amount := amount, waived := raw.waived }

@[translation_def] def decide (limits : Limits) (totals : Totals) (request : Request) : Decision :=
  let after : Int := totals.approved + totals.escalated + request.amount.val
  let overAutoApprove : Bool := (after > limits.autoApprove) && !request.waived
  if !overAutoApprove then
    .approved request.amount
  else if after ≤ limits.hard.val then
    .escalated request.amount
  else
    .rejected request.amount (after - limits.hard.val)

@[translation_def] def apply (totals : Totals) (decision : Decision) : Totals :=
  match decision with
  | .approved amount => { approved := totals.approved + amount.val, escalated := totals.escalated, rejected := totals.rejected }
  | .escalated amount => { approved := totals.approved, escalated := totals.escalated + amount.val, rejected := totals.rejected }
  | .rejected amount _ => { approved := totals.approved, escalated := totals.escalated, rejected := totals.rejected + amount.val }

@[translation_def] def largestRejected (largest : Option Cents) (decision : Decision) : Option Cents :=
  match decision with
  | .approved _ => largest
  | .escalated _ => largest
  | .rejected amount _ =>
    let current : Cents := largest.getD amount
    if amount.val > current.val then
      some amount
    else
      some current

@[translation_def] def budgetUsedBasisPoints (limits : Limits) (totals : Totals) : Int :=
  ((totals.approved + totals.escalated) * 10000).tdiv limits.hard.val

@[translation_def] def averageAmount (total : Int) (count : Int) : Except DivisionByZero Int :=
  if count = 0 then
    .error .divisionByZero
  else
    .ok (total.tdiv count)

@[translation_def] def requestAmount (result : Except RequestError Request) : Int :=
  match result with
  | .ok value => value.amount.val
  | .error _ => 0

def cents_ast : FunDecl where
  name := "cents"
  params := ["n"]
  body := .ite (.bin .gt (.var "n") (.int 0)) (.var "n") (.null)

def table_cents : Calls := extend noCalls cents_ast

def validate_ast : FunDecl where
  name := "validate"
  params := ["raw"]
  body := .let_ "amount" (.call "cents" [.field (.var "raw") "amount"]) (.ite (.bin .eq (.var "amount") (.null)) (.record [("ok", .bool false), ("error", .record [("kind", .str "nonPositiveAmount"), ("amount", .field (.var "raw") "amount")])]) (.record [("ok", .bool true), ("value", .record [("id", .field (.var "raw") "id"), ("amount", .var "amount"), ("waived", .field (.var "raw") "waived")])]))

def table_validate : Calls := extend table_cents validate_ast

def decide_ast : FunDecl where
  name := "decide"
  params := ["limits", "totals", "request"]
  body := .let_ "after" (.bin .add (.bin .add (.field (.var "totals") "approved") (.field (.var "totals") "escalated")) (.field (.var "request") "amount")) (.let_ "overAutoApprove" (.and (.bin .gt (.var "after") (.field (.var "limits") "autoApprove")) (.not (.field (.var "request") "waived"))) (.ite (.not (.var "overAutoApprove")) (.record [("kind", .str "approved"), ("amount", .field (.var "request") "amount")]) (.ite (.bin .le (.var "after") (.field (.var "limits") "hard")) (.record [("kind", .str "escalated"), ("amount", .field (.var "request") "amount")]) (.record [("kind", .str "rejected"), ("amount", .field (.var "request") "amount"), ("excess", .bin .sub (.var "after") (.field (.var "limits") "hard"))]))))

def table_decide : Calls := extend table_validate decide_ast

def apply_ast : FunDecl where
  name := "apply"
  params := ["totals", "decision"]
  body := .ite (.bin .eq (.field (.var "decision") "kind") (.str "approved")) (.record [("approved", .bin .add (.field (.var "totals") "approved") (.field (.var "decision") "amount")), ("escalated", .field (.var "totals") "escalated"), ("rejected", .field (.var "totals") "rejected")]) (.ite (.bin .eq (.field (.var "decision") "kind") (.str "escalated")) (.record [("approved", .field (.var "totals") "approved"), ("escalated", .bin .add (.field (.var "totals") "escalated") (.field (.var "decision") "amount")), ("rejected", .field (.var "totals") "rejected")]) (.record [("approved", .field (.var "totals") "approved"), ("escalated", .field (.var "totals") "escalated"), ("rejected", .bin .add (.field (.var "totals") "rejected") (.field (.var "decision") "amount"))]))

def table_apply : Calls := extend table_decide apply_ast

def largestRejected_ast : FunDecl where
  name := "largestRejected"
  params := ["largest", "decision"]
  body := .ite (.bin .eq (.field (.var "decision") "kind") (.str "rejected")) (.let_ "current" (.ite (.bin .eq (.var "largest") (.null)) (.field (.var "decision") "amount") (.var "largest")) (.ite (.bin .gt (.field (.var "decision") "amount") (.var "current")) (.field (.var "decision") "amount") (.var "current"))) (.var "largest")

def table_largestRejected : Calls := extend table_apply largestRejected_ast

def budgetUsedBasisPoints_ast : FunDecl where
  name := "budgetUsedBasisPoints"
  params := ["limits", "totals"]
  body := .bin .div (.bin .mul (.bin .add (.field (.var "totals") "approved") (.field (.var "totals") "escalated")) (.int 10000)) (.field (.var "limits") "hard")

def table_budgetUsedBasisPoints : Calls := extend table_largestRejected budgetUsedBasisPoints_ast

def averageAmount_ast : FunDecl where
  name := "averageAmount"
  params := ["total", "count"]
  body := .ite (.bin .eq (.var "count") (.int 0)) (.record [("ok", .bool false), ("error", .record [("kind", .str "divisionByZero")])]) (.record [("ok", .bool true), ("value", .bin .div (.var "total") (.var "count"))])

def table_averageAmount : Calls := extend table_budgetUsedBasisPoints averageAmount_ast

def requestAmount_ast : FunDecl where
  name := "requestAmount"
  params := ["result"]
  body := .ite (.field (.var "result") "ok") (.field (.field (.var "result") "value") "amount") (.int 0)

def table_requestAmount : Calls := extend table_averageAmount requestAmount_ast

end Golden.Decision
