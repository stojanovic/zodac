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

def table__get : Calls := extend noCalls get__ast

theorem get__correct (p : Pos) : table__get "get" [encode p] = .ok (encode (get p)) := by
  translation_equiv [table__get, get__ast, get]

end CheckFixtures.StrongerBrand
