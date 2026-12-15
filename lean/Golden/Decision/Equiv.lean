-- Generated from Golden/Decision.ast.json by `lake exe translate`. Do not edit.
import Golden.Decision

namespace Golden.Decision

open Semantics

theorem cents_correct (n : Int) :
    table_cents "cents" [encode n] = .ok (encode (cents n)) := by
  translation_equiv [table_cents, cents_ast, cents]

theorem validate_correct (raw : RawRequest) :
    table_validate "validate" [encode raw] = .ok (encode (validate raw)) := by
  translation_equiv [table_validate, validate_ast, validate, cents_correct]

theorem decide_correct (limits : Limits) (totals : Totals) (request : Request) :
    table_decide "decide" [encode limits, encode totals, encode request] = .ok (encode (decide limits totals request)) := by
  translation_equiv [table_decide, decide_ast, decide]

theorem apply_correct (totals : Totals) (decision : Decision) :
    table_apply "apply" [encode totals, encode decision] = .ok (encode (apply totals decision)) := by
  cases decision <;> translation_equiv [table_apply, apply_ast, apply]

theorem largestRejected_correct (largest : Option Cents) (decision : Decision) :
    table_largestRejected "largestRejected" [encode largest, encode decision] = .ok (encode (largestRejected largest decision)) := by
  cases largest <;> cases decision <;> translation_equiv [table_largestRejected, largestRejected_ast, largestRejected]

theorem budgetUsedBasisPoints_correct (limits : Limits) (totals : Totals) :
    table_budgetUsedBasisPoints "budgetUsedBasisPoints" [encode limits, encode totals] = .ok (encode (budgetUsedBasisPoints limits totals)) := by
  translation_equiv [table_budgetUsedBasisPoints, budgetUsedBasisPoints_ast, budgetUsedBasisPoints]

theorem averageAmount_correct (total : Int) (count : Int) :
    table_averageAmount "averageAmount" [encode total, encode count] = .ok (encode (averageAmount total count)) := by
  translation_equiv [table_averageAmount, averageAmount_ast, averageAmount]

theorem requestAmount_correct (result : Except RequestError Request) :
    table_requestAmount "requestAmount" [encode result] = .ok (encode (requestAmount result)) := by
  cases result <;> translation_equiv [table_requestAmount, requestAmount_ast, requestAmount]

end Golden.Decision
