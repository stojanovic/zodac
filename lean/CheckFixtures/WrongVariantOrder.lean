import Semantics

/-! `Shape` declares its constructors in the opposite order to the AST's variants. -/

namespace CheckFixtures.WrongVariantOrder

open Semantics

inductive Shape where
  | square (side : Int)
  | circle (r : Int)

instance : Encode Shape := ⟨fun
  | .square side => .record [("kind", .str "square"), ("side", encode side)]
  | .circle r => .record [("kind", .str "circle"), ("r", encode r)]⟩

@[translation_simp] theorem Shape.encode_square (side : Int) :
    encode (Shape.square side) = .record [("kind", .str "square"), ("side", encode side)] := rfl

@[translation_simp] theorem Shape.encode_circle (r : Int) :
    encode (Shape.circle r) = .record [("kind", .str "circle"), ("r", encode r)] := rfl

@[translation_def] def size (s : Shape) : Int :=
  match s with
  | .circle r => r
  | .square side => side

def size_ast : FunDecl where
  name := "size"
  params := ["s"]
  body := .ite (.bin .eq (.field (.var "s") "kind") (.str "circle")) (.field (.var "s") "r") (.field (.var "s") "side")

def table_size : Calls := extend noCalls size_ast

theorem size_correct (s : Shape) : table_size "size" [encode s] = .ok (encode (size s)) := by
  cases s <;> translation_equiv [table_size, size_ast, size]

end CheckFixtures.WrongVariantOrder
