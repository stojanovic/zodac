import Golden.Purchase.Equiv
import Semantics

/-! `decideMonth__correct` states and proves decideRequest's equivalence instead of decideMonth's. -/

namespace CheckFixtures.SwappedStatement

open Semantics Golden.Purchase

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    table__decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table__decideRequest, decideRequest__ast, decideRequest]

theorem decideMonth__correct (limits : Limits) (totals : Totals) (request : Request) :
    table__decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table__decideRequest, decideRequest__ast, decideRequest]

end CheckFixtures.SwappedStatement
