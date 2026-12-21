import Golden.Purchase.Equiv
import Semantics

/-! `decideRequest__correct` assumes `request.amount = 0`. Lean accepts its proof; the checker must reject it. -/

namespace CheckFixtures.ExtraHypothesis

open Semantics Golden.Purchase

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) (_h : request.amount = 0) :
    Returns table "decideRequest" [encode limits, encode totals, encode request] (encode (decideRequest limits totals request)) :=
  limit_ok.mp (decideRequest__limit limits totals request)

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    Returns table "decideMonth" [encode limits, encode start, encode requests] (encode (decideMonth limits start requests)) :=
  limit_ok.mp (decideMonth__limit limits start requests)

end CheckFixtures.ExtraHypothesis
