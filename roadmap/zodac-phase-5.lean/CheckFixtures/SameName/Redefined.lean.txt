import CheckFixtures.SameName.Twin

/-! Every name and proof term is `Control`'s except `offset`, which makes both theorems false. -/

namespace CheckFixtures.SameName

open Semantics

def offset : Int := 200

def addHundred (x : Int) : Int := x + offset

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table : Table := [addHundred__ast]

#eval show Lean.MetaM Unit from do
  Twin.forge `addHundred__limit
  Twin.forge `addHundred__correct

end CheckFixtures.SameName
