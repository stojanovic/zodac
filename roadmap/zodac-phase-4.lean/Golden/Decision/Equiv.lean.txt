-- Generated from Golden/Decision.ast.json by `lake exe translate`. Do not edit.
import Golden.Decision

namespace Golden.Decision

open Semantics

theorem cents__limit (n : Int) :
    limit table "cents" [encode n] = .ok (encode (cents n)) := by
  translation_call cents__ast [cents__ast, cents]

theorem cents__correct (n : Int) :
    Returns table "cents" [encode n] (encode (cents n)) :=
  limit_ok.mp (cents__limit n)

theorem validate__limit (raw : RawRequest) :
    limit table "validate" [encode raw] = .ok (encode (validate raw)) := by
  translation_call validate__ast [validate__ast, validate, cents__limit]

theorem validate__correct (raw : RawRequest) :
    Returns table "validate" [encode raw] (encode (validate raw)) :=
  limit_ok.mp (validate__limit raw)

theorem decide__limit (limits : Limits) (totals : Totals) (request : Request) :
    limit table "decide" [encode limits, encode totals, encode request] = .ok (encode (decide limits totals request)) := by
  translation_call decide__ast [decide__ast, decide]

theorem decide__correct (limits : Limits) (totals : Totals) (request : Request) :
    Returns table "decide" [encode limits, encode totals, encode request] (encode (decide limits totals request)) :=
  limit_ok.mp (decide__limit limits totals request)

theorem apply__limit (totals : Totals) (decision : Decision) :
    limit table "apply" [encode totals, encode decision] = .ok (encode (apply totals decision)) := by
  cases decision <;> translation_call apply__ast [apply__ast, apply]

theorem apply__correct (totals : Totals) (decision : Decision) :
    Returns table "apply" [encode totals, encode decision] (encode (apply totals decision)) :=
  limit_ok.mp (apply__limit totals decision)

theorem largestRejected__limit (largest : Option Cents) (decision : Decision) :
    limit table "largestRejected" [encode largest, encode decision] = .ok (encode (largestRejected largest decision)) := by
  cases largest <;> cases decision <;> translation_call largestRejected__ast [largestRejected__ast, largestRejected]

theorem largestRejected__correct (largest : Option Cents) (decision : Decision) :
    Returns table "largestRejected" [encode largest, encode decision] (encode (largestRejected largest decision)) :=
  limit_ok.mp (largestRejected__limit largest decision)

theorem budgetUsedBasisPoints__limit (limits : Limits) (totals : Totals) :
    limit table "budgetUsedBasisPoints" [encode limits, encode totals] = .ok (encode (budgetUsedBasisPoints limits totals)) := by
  translation_call budgetUsedBasisPoints__ast [budgetUsedBasisPoints__ast, budgetUsedBasisPoints]

theorem budgetUsedBasisPoints__correct (limits : Limits) (totals : Totals) :
    Returns table "budgetUsedBasisPoints" [encode limits, encode totals] (encode (budgetUsedBasisPoints limits totals)) :=
  limit_ok.mp (budgetUsedBasisPoints__limit limits totals)

theorem averageAmount__limit (total : Int) (count : Int) :
    limit table "averageAmount" [encode total, encode count] = .ok (encode (averageAmount total count)) := by
  translation_call averageAmount__ast [averageAmount__ast, averageAmount]

theorem averageAmount__correct (total : Int) (count : Int) :
    Returns table "averageAmount" [encode total, encode count] (encode (averageAmount total count)) :=
  limit_ok.mp (averageAmount__limit total count)

theorem requestAmount__limit (result : Except RequestError Request) :
    limit table "requestAmount" [encode result] = .ok (encode (requestAmount result)) := by
  cases result <;> translation_call requestAmount__ast [requestAmount__ast, requestAmount]

theorem requestAmount__correct (result : Except RequestError Request) :
    Returns table "requestAmount" [encode result] (encode (requestAmount result)) :=
  limit_ok.mp (requestAmount__limit result)

end Golden.Decision
