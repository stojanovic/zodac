import CheckFixtures.SameName.Twin

/-! `addHundred__correct` rests on `addHundred__limit`, which this module lacks and `Control` declares. -/

namespace CheckFixtures.SameName

open Semantics

def offset : Int := 100

def addHundred (x : Int) : Int := x + offset

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table : Table := [addHundred__ast]

#eval show Lean.MetaM Unit from Twin.forge `addHundred__correct

end CheckFixtures.SameName
