-- Generated from Golden/Purchase.ast.json by `lake exe translate`. Do not edit.
import Golden.Purchase

namespace Golden.Purchase

open Semantics

theorem decideRequest__limit (limits : Limits) (totals : Totals) (request : Request) :
    limit table "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) := by
  translation_call decideRequest__ast [decideRequest__ast, decideRequest]

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    Returns table "decideRequest" [encode limits, encode totals, encode request] (encode (decideRequest limits totals request)) :=
  limit_ok.mp (decideRequest__limit limits totals request)

theorem decideMonth__limit (limits : Limits) (start : Totals) (requests : List Request) :
    limit table "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_call decideMonth__ast [decideMonth__ast, decideMonth, decideRequest__limit]

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    Returns table "decideMonth" [encode limits, encode start, encode requests] (encode (decideMonth limits start requests)) :=
  limit_ok.mp (decideMonth__limit limits start requests)

end Golden.Purchase
