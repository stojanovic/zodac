-- Generated from Golden/CreditWallet/Cycles.ast.json by `lake exe translate`. Do not edit.
import Semantics
import Golden.CreditWallet.Wallet

namespace Golden.CreditWallet.Cycles

open Semantics
open Golden.CreditWallet.Wallet

@[translation_def] def nextCycle (i : CycleInput) (r : CycleResult) : CycleInput :=
  { i with previousBalance := r.balance, activeFrom := 0, spends := [] }

@[translation_def] def closeCycles (i : CycleInput) (n : Int) : CycleResult :=
  let r : CycleResult := closeCycle i
  if n ≤ 1 then
    r
  else
    closeCycles (nextCycle i r) (n - 1)
termination_by n.toNat
decreasing_by omega

def nextCycle__ast : FunDecl where
  name := "nextCycle"
  params := ["i", "r"]
  body := .record [("rules", .field (.var "i") "rules"), ("previousBalance", .field (.var "r") "balance"), ("cycleLength", .field (.var "i") "cycleLength"), ("activeFrom", .int 0), ("spends", .array []), ("today", .field (.var "i") "today")]

def closeCycles__ast : FunDecl where
  name := "closeCycles"
  params := ["i", "n"]
  body := .let_ "r" (.call "closeCycle" [.var "i"]) (.ite (.bin .le (.var "n") (.int 1)) (.var "r") (.call "closeCycles" [.call "nextCycle" [.var "i", .var "r"], .bin .sub (.var "n") (.int 1)]))

def table : Table := Golden.CreditWallet.Wallet.table ++ [nextCycle__ast, closeCycles__ast]

end Golden.CreditWallet.Cycles
