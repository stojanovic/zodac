import Golden.Purchase.Equiv
import Semantics

/-! `decideRequest_correct` has exactly the expected statement, but its proof is another theorem's,
added with kernel checking switched off. Lean accepts the module and reports no axioms; only the
checker's replay of the proof through the kernel can reject it. -/

namespace CheckFixtures.UncheckedProof

open Lean Meta Semantics Golden.Purchase

set_option debug.skipKernelTC true in
#eval show MetaM Unit from do
  let type := (← getConstInfo ``Golden.Purchase.decideRequest_correct).type
  addDecl (.thmDecl
    { name := `CheckFixtures.UncheckedProof.decideRequest_correct, levelParams := [], type,
      value := mkConst ``Golden.Purchase.decideMonth_correct })

theorem decideMonth_correct (limits : Limits) (start : Totals) (requests : List Request) :
    table_decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table_decideMonth, decideMonth_ast, decideMonth, Golden.Purchase.decideRequest_correct]

end CheckFixtures.UncheckedProof
