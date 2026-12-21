-- Generated from Acceptance/Shapes.ast.json by `lake exe translate`. Do not edit.
import Acceptance.Shapes

namespace Acceptance.Shapes

open Semantics

theorem litCmp__limit (a : Int) :
    limit table "litCmp" [encode a] = .ok (encode (litCmp a)) := by
  translation_call litCmp__ast [litCmp__ast, litCmp]

theorem litCmp__correct (a : Int) :
    Returns table "litCmp" [encode a] (encode (litCmp a)) :=
  limit_ok.mp (litCmp__limit a)

theorem foldCmp__limit (xs : List Int) :
    limit table "foldCmp" [encode xs] = .ok (encode (foldCmp xs)) := by
  translation_call foldCmp__ast [foldCmp__ast, foldCmp]

theorem foldCmp__correct (xs : List Int) :
    Returns table "foldCmp" [encode xs] (encode (foldCmp xs)) :=
  limit_ok.mp (foldCmp__limit xs)

theorem recvIte__limit (c : Int) :
    limit table "recvIte" [encode c] = .ok (encode (recvIte c)) := by
  translation_call recvIte__ast [recvIte__ast, recvIte]

theorem recvIte__correct (c : Int) :
    Returns table "recvIte" [encode c] (encode (recvIte c)) :=
  limit_ok.mp (recvIte__limit c)

theorem recvLet__limit (c : Int) :
    limit table "recvLet" [encode c] = .ok (encode (recvLet c)) := by
  translation_call recvLet__ast [recvLet__ast, recvLet]

theorem recvLet__correct (c : Int) :
    Returns table "recvLet" [encode c] (encode (recvLet c)) :=
  limit_ok.mp (recvLet__limit c)

theorem recvFold__limit (xs : List Int) :
    limit table "recvFold" [encode xs] = .ok (encode (recvFold xs)) := by
  translation_call recvFold__ast [recvFold__ast, recvFold]

theorem recvFold__correct (xs : List Int) :
    Returns table "recvFold" [encode xs] (encode (recvFold xs)) :=
  limit_ok.mp (recvFold__limit xs)

end Acceptance.Shapes
