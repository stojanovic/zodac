import Semantics

/-! `Axiom`'s axiom is here a theorem no kernel checked, so no axiom shows and only its proof can reject it. -/

namespace CheckFixtures.SameName

open Semantics

def offset : Int := 100

def addHundred (x : Int) : Int := x + offset

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table : Table := [addHundred__ast]

open Lean Meta in
set_option debug.skipKernelTC true in
#eval show MetaM Unit from
  addDecl (.thmDecl { name := `CheckFixtures.SameName.cheat, levelParams := [], type := mkConst ``False, value := mkConst ``True.intro })

theorem addHundred__correct (x : Int) :
    Returns table "addHundred" [encode x] (encode (addHundred x)) :=
  cheat.elim

end CheckFixtures.SameName
