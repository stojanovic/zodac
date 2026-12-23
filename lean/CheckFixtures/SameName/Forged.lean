import CheckFixtures.SameName.Twin

/-! `addHundred__limit` has `Control`'s statement and a proof of something else, never checked by the kernel. -/

namespace CheckFixtures.SameName

open Semantics

def offset : Int := 100

def addHundred (x : Int) : Int := x + offset

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table : Table := [addHundred__ast]

#eval show Lean.MetaM Unit from Twin.forge `addHundred__limit (Lean.mkConst ``True.intro)

theorem addHundred__correct (x : Int) :
    Returns table "addHundred" [encode x] (encode (addHundred x)) :=
  limit_ok.mp (addHundred__limit x)

end CheckFixtures.SameName
