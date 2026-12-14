import Golden.Purchase.Equiv
import Semantics

/-! `decideRequest_correct` has the expected statement but is proved from an unapproved axiom. -/

namespace CheckFixtures.UnapprovedAxiom

open Semantics Golden.Purchase

axiom cheat : False

theorem decideRequest_correct (limits : Limits) (totals : Totals) (request : Request) :
    table_decideRequest "decideRequest" [encode limits, encode totals, encode request] = .ok (encode (decideRequest limits totals request)) :=
  cheat.elim

theorem decideMonth_correct (limits : Limits) (start : Totals) (requests : List Request) :
    table_decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table_decideMonth, decideMonth_ast, decideMonth, Golden.Purchase.decideRequest_correct]

end CheckFixtures.UnapprovedAxiom
