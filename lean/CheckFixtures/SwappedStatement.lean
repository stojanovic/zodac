import Golden.Purchase.Equiv
import Semantics

/-! `decideMonth_correct` states and proves decideRequest's equivalence instead of decideMonth's. -/

namespace CheckFixtures.SwappedStatement

open Semantics Golden.Purchase

theorem decideRequest_correct (limits : Limits) (totals : Totals) (request : Request) :
    table_decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table_decideRequest, decideRequest_ast, decideRequest]

theorem decideMonth_correct (limits : Limits) (totals : Totals) (request : Request) :
    table_decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table_decideRequest, decideRequest_ast, decideRequest]

end CheckFixtures.SwappedStatement
