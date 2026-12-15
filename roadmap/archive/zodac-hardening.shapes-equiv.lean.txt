-- Generated from Acceptance/Shapes.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Shapes

namespace Acceptance.Shapes

open Semantics

theorem litCmp_correct (a : Int) :
    table_litCmp "litCmp" [encode a] = .ok (encode (litCmp a)) := by
  translation_equiv [table_litCmp, litCmp_ast, litCmp]

theorem foldCmp_correct (xs : List Int) :
    table_foldCmp "foldCmp" [encode xs] = .ok (encode (foldCmp xs)) := by
  translation_equiv [table_foldCmp, foldCmp_ast, foldCmp]

theorem recvIte_correct (c : Int) :
    table_recvIte "recvIte" [encode c] = .ok (encode (recvIte c)) := by
  translation_equiv [table_recvIte, recvIte_ast, recvIte]

theorem recvLet_correct (c : Int) :
    table_recvLet "recvLet" [encode c] = .ok (encode (recvLet c)) := by
  translation_equiv [table_recvLet, recvLet_ast, recvLet]

theorem recvFold_correct (xs : List Int) :
    table_recvFold "recvFold" [encode xs] = .ok (encode (recvFold xs)) := by
  translation_equiv [table_recvFold, recvFold_ast, recvFold]

end Acceptance.Shapes
