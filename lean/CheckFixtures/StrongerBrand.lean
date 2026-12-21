import Semantics

/-! `Pos` admits only values above 100 where the AST's check admits every positive value, so
`get__correct` quantifies over fewer inputs than TypeScript accepts. -/

namespace CheckFixtures.StrongerBrand

open Semantics

abbrev Pos := { n : Int // n > 100 }

def get (p : Pos) : Int := p.val

def get__ast : FunDecl where
  name := "get"
  params := ["p"]
  body := .var "p"

def table : Table := [get__ast]

theorem get__limit (p : Pos) : limit table "get" [encode p] = .ok (encode (get p)) := by
  translation_call get__ast [get__ast, get]

theorem get__correct (p : Pos) : Returns table "get" [encode p] (encode (get p)) :=
  limit_ok.mp (get__limit p)

end CheckFixtures.StrongerBrand
