-- Generated from Golden/Purchase.ast.json by `lake exe translate`. Do not edit.
import Golden.Purchase

namespace Golden.Purchase

open Semantics

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    table__decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_equiv [table__decideRequest, decideRequest__ast, decideRequest]

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    table__decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table__decideMonth, decideMonth__ast, decideMonth, decideRequest__correct]

end Golden.Purchase
