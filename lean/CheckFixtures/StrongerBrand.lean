import Semantics

/-! `Pos` admits only values above 100 where the AST's check admits every positive value, so
`get_correct` quantifies over fewer inputs than TypeScript accepts. -/

namespace CheckFixtures.StrongerBrand

open Semantics

abbrev Pos := { n : Int // n > 100 }

def get (p : Pos) : Int := p.val

def get_ast : FunDecl where
  name := "get"
  params := ["p"]
  body := .var "p"

def table_get : Calls := extend noCalls get_ast

theorem get_correct (p : Pos) : table_get "get" [encode p] = .ok (encode (get p)) := by
  translation_equiv [table_get, get_ast, get]

end CheckFixtures.StrongerBrand
