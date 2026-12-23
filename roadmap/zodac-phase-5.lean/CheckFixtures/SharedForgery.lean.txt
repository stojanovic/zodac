import Semantics

/-! Two of four functions have proofs that name `forged`, a theorem the kernel never checked. Each must be rejected
whatever was checked before it, and the other two proven. -/

namespace CheckFixtures.SharedForgery

open Semantics

def one (x : Int) : Int := x + 1

def one__ast : FunDecl where
  name := "one"
  params := ["x"]
  body := .bin .add (.var "x") (.int 1)

def two (x : Int) : Int := x + 1

def two__ast : FunDecl where
  name := "two"
  params := ["x"]
  body := .bin .add (.var "x") (.int 1)

def three (x : Int) : Int := x + 1

def three__ast : FunDecl where
  name := "three"
  params := ["x"]
  body := .bin .add (.var "x") (.int 1)

def four (x : Int) : Int := x + 1

def four__ast : FunDecl where
  name := "four"
  params := ["x"]
  body := .bin .add (.var "x") (.int 1)

def table : Table := [one__ast, two__ast, three__ast, four__ast]

open Lean Meta in
set_option debug.skipKernelTC true in
#eval show MetaM Unit from
  addDecl (.thmDecl { name := `CheckFixtures.SharedForgery.forged, levelParams := [], type := mkConst ``False, value := mkConst ``True.intro })

theorem one__limit (x : Int) : limit table "one" [encode x] = .ok (encode (one x)) := by
  translation_call one__ast [one__ast, one]

theorem one__correct (x : Int) : Returns table "one" [encode x] (encode (one x)) :=
  limit_ok.mp (one__limit x)

theorem two__limit (x : Int) : limit table "two" [encode x] = .ok (encode (two x)) := by
  translation_call two__ast [two__ast, two]

theorem two__correct (x : Int) : Returns table "two" [encode x] (encode (two x)) :=
  (fun _ : False => limit_ok.mp (two__limit x)) forged

theorem three__limit (x : Int) : limit table "three" [encode x] = .ok (encode (three x)) := by
  translation_call three__ast [three__ast, three]

theorem three__correct (x : Int) : Returns table "three" [encode x] (encode (three x)) :=
  (fun _ : False => limit_ok.mp (three__limit x)) forged

theorem four__limit (x : Int) : limit table "four" [encode x] = .ok (encode (four x)) := by
  translation_call four__ast [four__ast, four]

theorem four__correct (x : Int) : Returns table "four" [encode x] (encode (four x)) :=
  limit_ok.mp (four__limit x)

end CheckFixtures.SharedForgery
