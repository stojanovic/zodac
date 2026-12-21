import Semantics

/-! `Shape` declares its constructors in the opposite order to the AST's variants. -/

namespace CheckFixtures.WrongVariantOrder

open Semantics

inductive Shape where
  | square (side : Int)
  | circle (r : Int)
  deriving DecidableEq

instance : Encode Shape := ⟨fun
  | .square side => .record [("kind", .str "square"), ("side", encode side)]
  | .circle r => .record [("kind", .str "circle"), ("r", encode r)]⟩

@[translation_simp] theorem Shape.encode__square (side : Int) :
    encode (Shape.square side) = .record [("kind", .str "square"), ("side", encode side)] := rfl

@[translation_simp] theorem Shape.encode__circle (r : Int) :
    encode (Shape.circle r) = .record [("kind", .str "circle"), ("r", encode r)] := rfl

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

end CheckFixtures.WrongVariantOrder
