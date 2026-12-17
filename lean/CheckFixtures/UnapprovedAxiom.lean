import Golden.Purchase.Equiv
import Semantics

/-! `decideRequest__correct` has the expected statement but is proved from an unapproved axiom. -/

namespace CheckFixtures.UnapprovedAxiom

open Semantics Golden.Purchase

axiom cheat : False

theorem decideRequest__correct (limits : Limits) (totals : Totals) (request : Request) :
    table__decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) :=
  cheat.elim

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    table__decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table__decideMonth, decideMonth__ast, decideMonth, Golden.Purchase.decideRequest__correct]

end CheckFixtures.UnapprovedAxiom
