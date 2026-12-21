import Semantics

/-! `keep__correct` omits the hypothesis that `fv` applies as `f`. It holds anyway, since `keep` never calls `f`;
the checker must still reject it, because the expected statement states that hypothesis. -/

namespace CheckFixtures.MissingApplies

open Semantics

@[translation_def] def keep (x : Int) (_f : Int → Int) : Int := x

def keep__ast : FunDecl where
  name := "keep"
  params := ["x", "f"]
  body := .var "x"

def table : Table := [keep__ast]

theorem keep__limit (x : Int) (fv : Value) (f : Int → Int) :
    limit table "keep" [encode x, fv] = .ok (encode (keep x f)) := by
  translation_call keep__ast [keep__ast, keep]

theorem keep__correct (x : Int) (fv : Value) (f : Int → Int) :
    Returns table "keep" [encode x, fv] (encode (keep x f)) :=
  limit_ok.mp (keep__limit x fv f)

end CheckFixtures.MissingApplies
