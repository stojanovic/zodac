import Golden.Purchase.Equiv
import Semantics

/-! Has no `decideMonth_correct`. -/

namespace CheckFixtures.Missing

open Semantics Golden.Purchase

theorem decideRequest_correct (limits : Limits) (totals : Totals) (request : Request) :
    table_decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table_decideRequest, decideRequest_ast, decideRequest]

end CheckFixtures.Missing
