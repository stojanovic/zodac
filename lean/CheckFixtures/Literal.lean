import Semantics

/-! A correct translation with an integer literal, whose elaborated form differs syntactically from `toExpr`'s. -/

namespace CheckFixtures.Literal

open Semantics

def addHundred (x : Int) : Int := x + 100

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table : Table := [addHundred__ast]

theorem addHundred__limit (x : Int) :
    limit table "addHundred" [encode x] = .ok (encode (addHundred x)) := by
  translation_call addHundred__ast [addHundred__ast, addHundred]

theorem addHundred__correct (x : Int) :
    Returns table "addHundred" [encode x] (encode (addHundred x)) :=
  limit_ok.mp (addHundred__limit x)

end CheckFixtures.Literal
