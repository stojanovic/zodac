import Semantics

/-! `size_correct` holds only because `size` reads fields by name: the `Encode Shape` instance writes
the tag after the other fields, where the AST declares it first. -/

namespace CheckFixtures.WrongVariantEncoder

open Semantics

inductive Shape where
  | circle (r : Int)
  | square (side : Int)

instance : Encode Shape := ⟨fun
  | .circle r => .record [("r", encode r), ("kind", .str "circle")]
  | .square side => .record [("side", encode side), ("kind", .str "square")]⟩

@[translation_simp] theorem Shape.encode_circle (r : Int) :
    encode (Shape.circle r) = .record [("r", encode r), ("kind", .str "circle")] := rfl

@[translation_simp] theorem Shape.encode_square (side : Int) :
    encode (Shape.square side) = .record [("side", encode side), ("kind", .str "square")] := rfl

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

end CheckFixtures.WrongVariantEncoder
