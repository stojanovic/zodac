-- Generated from Golden/Decision.ast.json by `lake exe translate`. Do not edit.
import Golden.Decision

namespace Golden.Decision

open Semantics

theorem cents__correct (n : Int) :
    table__cents "cents" [encode n] = .ok (encode (cents n)) := by
  translation_equiv [table__cents, cents__ast, cents]

theorem validate__correct (raw : RawRequest) :
    table__validate "validate" [encode raw] = .ok (encode (validate raw)) := by
  translation_equiv [table__validate, validate__ast, validate, cents__correct]

theorem decide__correct (limits : Limits) (totals : Totals) (request : Request) :
    table__decide "decide" [encode limits, encode totals, encode request] = .ok (encode (decide limits totals request)) := by
  translation_equiv [table__decide, decide__ast, decide]

theorem apply__correct (totals : Totals) (decision : Decision) :
    table__apply "apply" [encode totals, encode decision] = .ok (encode (apply totals decision)) := by
  cases decision <;> translation_equiv [table__apply, apply__ast, apply]

theorem largestRejected__correct (largest : Option Cents) (decision : Decision) :
    table__largestRejected "largestRejected" [encode largest, encode decision] = .ok (encode (largestRejected largest decision)) := by
  cases largest <;> cases decision <;> translation_equiv [table__largestRejected, largestRejected__ast, largestRejected]

theorem budgetUsedBasisPoints__correct (limits : Limits) (totals : Totals) :
    table__budgetUsedBasisPoints "budgetUsedBasisPoints" [encode limits, encode totals] = .ok (encode (budgetUsedBasisPoints limits totals)) := by
  translation_equiv [table__budgetUsedBasisPoints, budgetUsedBasisPoints__ast, budgetUsedBasisPoints]

theorem averageAmount__correct (total : Int) (count : Int) :
    table__averageAmount "averageAmount" [encode total, encode count] = .ok (encode (averageAmount total count)) := by
  translation_equiv [table__averageAmount, averageAmount__ast, averageAmount]

theorem requestAmount__correct (result : Except RequestError Request) :
    table__requestAmount "requestAmount" [encode result] = .ok (encode (requestAmount result)) := by
  cases result <;> translation_equiv [table__requestAmount, requestAmount__ast, requestAmount]

end Golden.Decision
