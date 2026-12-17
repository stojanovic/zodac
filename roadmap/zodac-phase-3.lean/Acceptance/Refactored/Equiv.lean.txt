-- Generated from Acceptance/Refactored.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Refactored

namespace Acceptance.Refactored

open Semantics

theorem committedSpend__correct (totals : Totals) :
    table__committedSpend "committedSpend" [encode totals] = .ok (encode (committedSpend totals)) := by
  translation_equiv [table__committedSpend, committedSpend__ast, committedSpend]

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    table__decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table__decideRequest, decideRequest__ast, decideRequest, committedSpend__correct]

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    table__decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table__decideMonth, decideMonth__ast, decideMonth, decideRequest__correct]

end Acceptance.Refactored
