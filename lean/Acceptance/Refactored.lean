-- Generated from Acceptance/Refactored.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Acceptance.Refactored

open Semantics

structure Limits where
  autoApprove : Int
  hard : Int

instance : Encode Limits := ⟨fun r => .record [("autoApprove", encode r.autoApprove), ("hard", encode r.hard)]⟩

@[translation_simp ←] theorem Limits.encode_mk (autoApprove : Int) (hard : Int) :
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

structure Request where
  id : Int
  amount : Int

instance : Encode Request := ⟨fun r => .record [("id", encode r.id), ("amount", encode r.amount)]⟩

@[translation_simp ←] theorem Request.encode_mk (id : Int) (amount : Int) :
    encode (Request.mk id amount) = .record [("id", encode id), ("amount", encode amount)] := rfl

@[translation_simp] theorem Request.field_id (r : Request) : getField (encode r) "id" = .ok (encode r.id) := rfl

@[translation_simp] theorem Request.field_amount (r : Request) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

@[translation_def] def committedSpend (totals : Totals) : Int :=
  totals.approved + totals.escalated

@[translation_def] def decideRequest (limits : Limits) (totals : Totals) (request : Request) : Totals :=
  let after : Int := (committedSpend totals) + request.amount
  if after ≤ limits.autoApprove then
    { approved := totals.approved + request.amount, escalated := totals.escalated, rejected := totals.rejected }
  else if after ≤ limits.hard then
    { approved := totals.approved, escalated := totals.escalated + request.amount, rejected := totals.rejected }
  else
    { approved := totals.approved, escalated := totals.escalated, rejected := totals.rejected + request.amount }

@[translation_def] def decideMonth (limits : Limits) (start : Totals) (requests : List Request) : Totals :=
  requests.foldl (fun totals request => decideRequest limits totals request) start

def committedSpend_ast : FunDecl where
  name := "committedSpend"
  params := ["totals"]
  body := .bin .add (.field (.var "totals") "approved") (.field (.var "totals") "escalated")

def table_committedSpend : Calls := extend noCalls committedSpend_ast

def decideRequest_ast : FunDecl where
  name := "decideRequest"
  params := ["limits", "totals", "request"]
  body := .let_ "after" (.bin .add (.call "committedSpend" [.var "totals"]) (.field (.var "request") "amount")) (.ite (.bin .le (.var "after") (.field (.var "limits") "autoApprove")) (.record [("approved", .bin .add (.field (.var "totals") "approved") (.field (.var "request") "amount")), ("escalated", .field (.var "totals") "escalated"), ("rejected", .field (.var "totals") "rejected")]) (.ite (.bin .le (.var "after") (.field (.var "limits") "hard")) (.record [("approved", .field (.var "totals") "approved"), ("escalated", .bin .add (.field (.var "totals") "escalated") (.field (.var "request") "amount")), ("rejected", .field (.var "totals") "rejected")]) (.record [("approved", .field (.var "totals") "approved"), ("escalated", .field (.var "totals") "escalated"), ("rejected", .bin .add (.field (.var "totals") "rejected") (.field (.var "request") "amount"))])))

def table_decideRequest : Calls := extend table_committedSpend decideRequest_ast

def decideMonth_ast : FunDecl where
  name := "decideMonth"
  params := ["limits", "start", "requests"]
  body := .foldl (.var "requests") (.var "start") "totals" "request" (.call "decideRequest" [.var "limits", .var "totals", .var "request"])

def table_decideMonth : Calls := extend table_decideRequest decideMonth_ast

end Acceptance.Refactored
