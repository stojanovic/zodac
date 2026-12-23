import Semantics

/-! A correct translation: the control the other `SameName` modules are checked after. -/

namespace CheckFixtures.SameName

open Semantics

def offset : Int := 100

def addHundred (x : Int) : Int := x + offset

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table : Table := [addHundred__ast]

theorem addHundred__limit (x : Int) :
    limit table "addHundred" [encode x] = .ok (encode (addHundred x)) := by
  translation_call addHundred__ast [addHundred__ast, addHundred, offset]

theorem addHundred__correct (x : Int) :
    Returns table "addHundred" [encode x] (encode (addHundred x)) :=
  limit_ok.mp (addHundred__limit x)

end CheckFixtures.SameName
