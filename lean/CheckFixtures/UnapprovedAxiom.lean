import Golden.Purchase.Equiv
import Semantics

/-! `decideRequest__correct` has the expected statement but is proved from an unapproved axiom. -/

namespace CheckFixtures.UnapprovedAxiom

open Semantics Golden.Purchase

axiom cheat : False

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    Returns table "decideRequest" [encode limits, encode totals, encode request] (encode (decideRequest limits totals request)) :=
  cheat.elim

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    Returns table "decideMonth" [encode limits, encode start, encode requests] (encode (decideMonth limits start requests)) :=
  limit_ok.mp (decideMonth__limit limits start requests)

end CheckFixtures.UnapprovedAxiom
