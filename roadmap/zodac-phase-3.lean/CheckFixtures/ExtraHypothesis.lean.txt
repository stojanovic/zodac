import Golden.Purchase.Equiv
import Semantics

/-! `decideRequest__correct` assumes `request.amount = 0`. Lean accepts its proof; the checker must reject it. -/

namespace CheckFixtures.ExtraHypothesis

open Semantics Golden.Purchase

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) (h : request.amount = 0) :
    table__decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table__decideRequest, decideRequest__ast, decideRequest]

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    table__decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table__decideMonth, decideMonth__ast, decideMonth, Golden.Purchase.decideRequest__correct]

end CheckFixtures.ExtraHypothesis
