-- Generated from Acceptance/Refactored.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Refactored

namespace Acceptance.Refactored

open Semantics

theorem committedSpend__limit (totals : Totals) :
    limit table "committedSpend" [encode totals] = .ok (encode (committedSpend totals)) := by
  translation_call committedSpend__ast [committedSpend__ast, committedSpend]

theorem committedSpend__correct (totals : Totals) :
    Returns table "committedSpend" [encode totals] (encode (committedSpend totals)) :=
  limit_ok.mp (committedSpend__limit totals)

theorem decideRequest__limit (limits : Limits) (totals : Totals) (request : Request) :
    limit table "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_call decideRequest__ast [decideRequest__ast, decideRequest, committedSpend__limit]

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    Returns table "decideRequest" [encode limits, encode totals, encode request] (encode (decideRequest limits totals request)) :=
  limit_ok.mp (decideRequest__limit limits totals request)

theorem decideMonth__limit (limits : Limits) (start : Totals) (requests : List Request) :
    limit table "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_call decideMonth__ast [decideMonth__ast, decideMonth, decideRequest__limit]

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    Returns table "decideMonth" [encode limits, encode start, encode requests] (encode (decideMonth limits start requests)) :=
  limit_ok.mp (decideMonth__limit limits start requests)

end Acceptance.Refactored
