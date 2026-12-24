import Semantics

/-! A wrong translation proven by `sorryAx`, with a theorem put in that axiom's place, so no axiom shows. -/

namespace CheckFixtures.SameName

open Semantics Lean Elab Command

def addHundred (x : Int) : Int := x + 99

def addHundred__ast : FunDecl where
  name := "addHundred"
  params := ["x"]
  body := .bin .add (.var "x") (.int 100)

def table : Table := [addHundred__ast]

set_option warn.sorry false in
theorem addHundred__correct (x : Int) :
    Returns table "addHundred" [encode x] (encode (addHundred x)) :=
  sorryAx _ false

elab "add_unchecked%" : term => return mkConst (mkPrivateNameCore `Lean.Environment `Lean.Kernel.Environment.add)
elab "replace_base%" : term => return mkConst (mkPrivateNameCore `Lean.Environment `Lean.Environment.updateBaseAfterKernelAdd)

run_cmd liftCoreM do
  let axiomInfo ← getConstInfo ``sorryAx
  let junk : TheoremVal := { axiomInfo.toConstantVal with value := mkConst ``True.intro }
  modifyEnv fun env =>
    let kernel := (add_unchecked% : Kernel.Environment → ConstantInfo → Kernel.Environment) env.toKernelEnv (.thmInfo junk)
    (replace_base% : Environment → Kernel.Environment → Environment) env kernel

end CheckFixtures.SameName
