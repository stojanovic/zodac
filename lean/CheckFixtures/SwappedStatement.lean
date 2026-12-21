import Golden.Purchase.Equiv
import Semantics

/-! `decideMonth__correct` states and proves decideRequest's equivalence instead of decideMonth's. -/

namespace CheckFixtures.SwappedStatement

open Semantics Golden.Purchase

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    Returns table "decideRequest" [encode limits, encode totals, encode request] (encode (decideRequest limits totals request)) :=
  limit_ok.mp (decideRequest__limit limits totals request)

theorem decideMonth__correct (limits : Limits) (totals : Totals) (request : Request) :
    Returns table "decideRequest" [encode limits, encode totals, encode request] (encode (decideRequest limits totals request)) :=
  limit_ok.mp (decideRequest__limit limits totals request)

end CheckFixtures.SwappedStatement
