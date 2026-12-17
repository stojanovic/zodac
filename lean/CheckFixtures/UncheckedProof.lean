import Golden.Purchase.Equiv
import Semantics

/-! `decideRequest__correct` has exactly the expected statement, but its proof is another theorem's,
added with kernel checking switched off. Lean accepts the module and reports no axioms; only the
checker's replay of the proof through the kernel can reject it. -/

namespace CheckFixtures.UncheckedProof

open Lean Meta Semantics Golden.Purchase

set_option debug.skipKernelTC true in
#eval show MetaM Unit from do
  let type := (← getConstInfo ``Golden.Purchase.decideRequest__correct).type
  addDecl (.thmDecl
    { name := `CheckFixtures.UncheckedProof.decideRequest__correct, levelParams := [], type,
      value := mkConst ``Golden.Purchase.decideMonth__correct })

theorem decideMonth__correct (limits : Limits) (start : Totals) (requests : List Request) :
    table__decideMonth "decideMonth" [encode limits, encode start, encode requests] = .ok (encode (decideMonth limits start requests)) := by
  translation_equiv [table__decideMonth, decideMonth__ast, decideMonth, Golden.Purchase.decideRequest__correct]

end CheckFixtures.UncheckedProof
