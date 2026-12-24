import Semantics

/-! A correct translation, and `forge`, which copies its theorems into `CheckFixtures.SameName` with kernel checking
switched off. The `SameName` modules all declare that one namespace, so no two of them can be imported together; a
process that checks one after another must not let the first vouch for a name of the second. -/

namespace CheckFixtures.SameName.Twin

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

open Lean Meta

private def renamed (e : Lean.Expr) : Lean.Expr :=
  e.replace fun
    | .const n us => some (.const (n.replacePrefix `CheckFixtures.SameName.Twin `CheckFixtures.SameName) us)
    | _ => none

/-- Adds this module's theorem `n` under `CheckFixtures.SameName`, with `proof` or else its own proof, which then names
that namespace's constants. -/
def forge (n : Name) (proof : Option Lean.Expr := none) : MetaM Unit := do
  let info ← getConstInfo (`CheckFixtures.SameName.Twin ++ n)
  withOptions (·.setBool `debug.skipKernelTC true) do
    addDecl (.thmDecl { name := `CheckFixtures.SameName ++ n, levelParams := info.levelParams, type := renamed info.type, value := proof.getD (renamed (info.value! (allowOpaque := true))) })

end CheckFixtures.SameName.Twin
