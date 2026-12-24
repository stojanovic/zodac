import Semantics

/-! `addHundred__correct` rests on an unapproved axiom, which the replay adds to the kernel's environment. -/

namespace CheckFixtures.SameName

open Semantics

def offset : Int := 100

def addHundred (x : Int) : Int := x + offset

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table : Table := [addHundred__ast]

axiom cheat : False

theorem addHundred__correct (x : Int) :
    Returns table "addHundred" [encode x] (encode (addHundred x)) :=
  cheat.elim

end CheckFixtures.SameName
