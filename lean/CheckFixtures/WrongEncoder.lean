import Semantics

/-! `keep_correct` holds only because the `Encode Box` instance ignores its argument and so hides the field. -/

namespace CheckFixtures.WrongEncoder

open Semantics

structure Box where
  value : Int

instance : Encode Box := ⟨fun _ => .record [("value", encode (0 : Int))]⟩

theorem Box.encode_any (b : Box) : encode b = .record [("value", encode (0 : Int))] := rfl

def keep (_ : Box) : Int := 0

def keep_ast : FunDecl where
  name := "keep"
  params := ["b"]
  body := .field (.var "b") "value"

def table_keep : Calls := extend noCalls keep_ast

theorem keep_correct (b : Box) : table_keep "keep" [encode b] = .ok (encode (keep b)) := by
  translation_equiv [table_keep, keep_ast, keep, getField, Box.encode_any]

end CheckFixtures.WrongEncoder
