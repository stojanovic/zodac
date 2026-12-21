-- Generated from Golden/CreditWallet/Money.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Golden.CreditWallet.Money

open Semantics

@[translation_def] def maxAmount : Int :=
  1000000000

@[translation_def] def isAmount (x : Int) : Bool :=
  (0 ≤ x) && (x ≤ (maxAmount))

@[translation_def] def sumBy {T : Type} (xs : List T) (f : T → Int) : Int :=
  xs.foldl (fun total x => total + (f x)) (0 : Int)

def maxAmount__ast : FunDecl where
  name := "maxAmount"
  params := []
  body := .int 1000000000

def isAmount__ast : FunDecl where
  name := "isAmount"
  params := ["x"]
  body := .and (.bin .le (.int 0) (.var "x")) (.bin .le (.var "x") (.call "maxAmount" []))

def sumBy__ast : FunDecl where
  name := "sumBy"
  params := ["xs", "f"]
  body := .foldl (.var "xs") (.int 0) "total" "x" (.bin .add (.var "total") (.apply (.var "f") [.var "x"]))

/-- Every function of this module. -/
def table : Table := [maxAmount__ast, isAmount__ast, sumBy__ast]

end Golden.CreditWallet.Money
