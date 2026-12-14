import Semantics

/-! A correct translation with an integer literal, whose elaborated form differs syntactically from `toExpr`'s. -/

namespace CheckFixtures.Literal

open Semantics

def addHundred (x : Int) : Int := x + 100

def addHundred_ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table_addHundred : Calls := extend noCalls addHundred_ast

theorem addHundred_correct (x : Int) :
    table_addHundred "addHundred" [encode x] = .ok (encode (addHundred x)) := by
  translation_equiv [table_addHundred, addHundred_ast, addHundred]

end CheckFixtures.Literal
