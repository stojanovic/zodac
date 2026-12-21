import Semantics

/-! `size__correct` holds only because `size` reads fields by name: the `Encode Shape` instance writes
the tag after the other fields, where the AST declares it first. -/

namespace CheckFixtures.WrongVariantEncoder

open Semantics

inductive Shape where
  | circle (r : Int)
  | square (side : Int)
  deriving DecidableEq

instance : Encode Shape := ⟨fun
  | .circle r => .record [("r", encode r), ("kind", .str "circle")]
  | .square side => .record [("side", encode side), ("kind", .str "square")]⟩

@[translation_simp] theorem Shape.encode__circle (r : Int) :
    encode (Shape.circle r) = .record [("r", encode r), ("kind", .str "circle")] := rfl

@[translation_simp] theorem Shape.encode__square (side : Int) :
    encode (Shape.square side) = .record [("side", encode side), ("kind", .str "square")] := rfl

@[translation_def] def size (s : Shape) : Int :=
  match s with
  | .circle r => r
  | .square side => side

def size__ast : FunDecl where
  name := "size"
  params := ["s"]
  body := .ite (.bin .eq (.field (.var "s") "kind") (.str "circle")) (.field (.var "s") "r") (.field (.var "s") "side")

def table : Table := [size__ast]

theorem size__limit (s : Shape) : limit table "size" [encode s] = .ok (encode (size s)) := by
  cases s <;> translation_call size__ast [size__ast, size]

theorem size__correct (s : Shape) : Returns table "size" [encode s] (encode (size s)) :=
  limit_ok.mp (size__limit s)

end CheckFixtures.WrongVariantEncoder
