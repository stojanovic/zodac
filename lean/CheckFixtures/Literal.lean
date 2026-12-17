import Semantics

/-! A correct translation with an integer literal, whose elaborated form differs syntactically from `toExpr`'s. -/

namespace CheckFixtures.Literal

open Semantics

def addHundred (x : Int) : Int := x + 100

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table__addHundred : Calls := extend noCalls addHundred__ast

theorem addHundred__correct (x : Int) :
    table__addHundred "addHundred" [encode x] = .ok (encode (addHundred x)) := by
  translation_equiv [table__addHundred, addHundred__ast, addHundred]

end CheckFixtures.Literal
