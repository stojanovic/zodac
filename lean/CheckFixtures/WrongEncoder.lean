import Semantics

/-! `keep__correct` holds only because the `Encode Box` instance ignores its argument and so hides the field. -/

namespace CheckFixtures.WrongEncoder

open Semantics

structure Box where
  value : Int
  deriving DecidableEq

instance : Encode Box := ⟨fun _ => .record [("value", encode (0 : Int))]⟩

theorem Box.encode__any (b : Box) : encode b = .record [("value", encode (0 : Int))] := rfl

def keep (_ : Box) : Int := 0

def keep__ast : FunDecl where
  name := "keep"
  params := ["b"]
  body := .field (.var "b") "value"

def table__keep : Calls := extend noCalls keep__ast

theorem keep__correct (b : Box) : table__keep "keep" [encode b] = .ok (encode (keep b)) := by
  translation_equiv [table__keep, keep__ast, keep, getField, Box.encode__any]

end CheckFixtures.WrongEncoder
