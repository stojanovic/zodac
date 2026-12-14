-- Generated from Acceptance/Refactored.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Refactored

namespace Acceptance.Refactored

open Semantics

theorem committedSpend_correct (totals : Totals) :
    table_committedSpend "committedSpend" [encode totals] = .ok (encode (committedSpend totals)) := by
  translation_equiv [table_committedSpend, committedSpend_ast, committedSpend]

theorem decideRequest_correct (limits : Limits) (totals : Totals) (request : Request) :
    table_decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table_decideRequest, decideRequest_ast, decideRequest, committedSpend_correct]

theorem decideMonth_correct (limits : Limits) (start : Totals) (requests : List Request) :
    table_decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table_decideMonth, decideMonth_ast, decideMonth, decideRequest_correct]

end Acceptance.Refactored
