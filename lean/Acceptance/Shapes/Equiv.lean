-- Generated from Acceptance/Shapes.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Shapes

namespace Acceptance.Shapes

open Semantics

theorem litCmp__correct (a : Int) :
    table__litCmp "litCmp" [encode a] = .ok (encode (litCmp a)) := by
  translation_equiv [table__litCmp, litCmp__ast, litCmp]

theorem foldCmp__correct (xs : List Int) :
    table__foldCmp "foldCmp" [encode xs] = .ok (encode (foldCmp xs)) := by
  translation_equiv [table__foldCmp, foldCmp__ast, foldCmp]

theorem recvIte__correct (c : Int) :
    table__recvIte "recvIte" [encode c] = .ok (encode (recvIte c)) := by
  translation_equiv [table__recvIte, recvIte__ast, recvIte]

theorem recvLet__correct (c : Int) :
    table__recvLet "recvLet" [encode c] = .ok (encode (recvLet c)) := by
  translation_equiv [table__recvLet, recvLet__ast, recvLet]

theorem recvFold__correct (xs : List Int) :
    table__recvFold "recvFold" [encode xs] = .ok (encode (recvFold xs)) := by
  translation_equiv [table__recvFold, recvFold__ast, recvFold]

end Acceptance.Shapes
