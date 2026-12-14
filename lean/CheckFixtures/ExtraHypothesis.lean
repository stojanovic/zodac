import Golden.Purchase.Equiv
import Semantics

/-! `decideRequest_correct` assumes `request.amount = 0`. Lean accepts its proof; the checker must reject it. -/

namespace CheckFixtures.ExtraHypothesis

open Semantics Golden.Purchase

theorem decideRequest_correct (limits : Limits) (totals : Totals) (request : Request) (h : request.amount = 0) :
    table_decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table_decideRequest, decideRequest_ast, decideRequest]

theorem decideMonth_correct (limits : Limits) (start : Totals) (requests : List Request) :
    table_decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table_decideMonth, decideMonth_ast, decideMonth, Golden.Purchase.decideRequest_correct]

end CheckFixtures.ExtraHypothesis
