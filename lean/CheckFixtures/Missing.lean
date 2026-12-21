import Golden.Purchase.Equiv
import Semantics

/-! Has no `decideMonth__correct`. -/

namespace CheckFixtures.Missing

open Semantics Golden.Purchase

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    Returns table "decideRequest" [encode limits, encode totals, encode request] (encode (decideRequest limits totals request)) :=
  limit_ok.mp (decideRequest__limit limits totals request)

end CheckFixtures.Missing
