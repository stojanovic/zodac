-- Generated from Golden/CreditWallet/Cycles.ast.json by `lake exe translate`. Do not edit.
import Golden.CreditWallet.Cycles
import Golden.CreditWallet.Wallet.Equiv

namespace Golden.CreditWallet.Cycles

open Semantics
open Golden.CreditWallet.Wallet

theorem table__extends__Wallet : Golden.CreditWallet.Wallet.table.Extends table := Table.extends_append _ _

theorem table__extends__Money : Golden.CreditWallet.Money.table.Extends table :=
  fun f d h => table__extends__Wallet f d (Golden.CreditWallet.Wallet.table__extends__Money f d h)

theorem table__extends__Rules : Golden.CreditWallet.Rules.table.Extends table :=
  fun f d h => table__extends__Wallet f d (Golden.CreditWallet.Wallet.table__extends__Rules f d h)

/-- Each imported function this module calls, carried into this module's table without re-proof. -/
theorem closeCycle__imported (i : CycleInput) :
    limit table "closeCycle" [encode i] = .ok (encode (closeCycle i)) :=
  limit_extend table__extends__Wallet (Golden.CreditWallet.Wallet.closeCycle__limit i)

theorem nextCycle__limit (i : CycleInput) (r : CycleResult) :
    limit table "nextCycle" [encode i, encode r] = .ok (encode (nextCycle i r)) := by
  translation_call nextCycle__ast [nextCycle__ast, nextCycle]

theorem nextCycle__correct (i : CycleInput) (r : CycleResult) :
    Returns table "nextCycle" [encode i, encode r] (encode (nextCycle i r)) :=
  limit_ok.mp (nextCycle__limit i r)

/-- A well-founded definition is unfolded once per case (`rw`), never by `simp`. -/
theorem closeCycles__limit (i : CycleInput) (n : Int) :
    limit table "closeCycles" [encode i, encode n] = .ok (encode (closeCycles i n)) := by
  fun_induction closeCycles i n <;> (try simp +zetaDelta only at *) <;>
    translation_call closeCycles__ast [closeCycles__ast, closeCycle__imported, nextCycle__limit]

theorem closeCycles__correct (i : CycleInput) (n : Int) :
    Returns table "closeCycles" [encode i, encode n] (encode (closeCycles i n)) :=
  limit_ok.mp (closeCycles__limit i n)

end Golden.CreditWallet.Cycles
