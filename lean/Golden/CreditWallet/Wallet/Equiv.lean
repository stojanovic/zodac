-- Generated from Golden/CreditWallet/Wallet.ast.json by `lake exe translate`. Do not edit.
import Golden.CreditWallet.Wallet
import Golden.CreditWallet.Money.Equiv
import Golden.CreditWallet.Rules.Equiv

namespace Golden.CreditWallet.Wallet

open Semantics
open Golden.CreditWallet.Money
open Golden.CreditWallet.Rules

theorem table__extends__Rules : Golden.CreditWallet.Rules.table.Extends table := Table.extends_append _ _

theorem table__extends__Money : Golden.CreditWallet.Money.table.Extends table :=
  fun f d h => table__extends__Rules f d (Golden.CreditWallet.Rules.table__extends__Money f d h)

/-- Each imported function this module calls, carried into this module's table without re-proof. -/
theorem maxAmount__imported :
    limit table "maxAmount" [] = .ok (encode maxAmount) :=
  limit_extend table__extends__Money Golden.CreditWallet.Money.maxAmount__limit

theorem isAmount__imported (x : Int) :
    limit table "isAmount" [encode x] = .ok (encode (isAmount x)) :=
  limit_extend table__extends__Money (Golden.CreditWallet.Money.isAmount__limit x)

theorem spendFloor__imported (r : PlanRules) :
    limit table "spendFloor" [encode r] = .ok (encode (spendFloor r)) :=
  limit_extend table__extends__Rules (Golden.CreditWallet.Rules.spendFloor__limit r)

theorem isValidLastDay__imported (cycleLength : Int) (lastDay : Option Int) :
    limit table "isValidLastDay" [encode cycleLength, encode lastDay] = .ok (encode (isValidLastDay cycleLength lastDay)) :=
  limit_extend table__extends__Rules (Golden.CreditWallet.Rules.isValidLastDay__limit cycleLength lastDay)

theorem maxCycleLength__limit :
    limit table "maxCycleLength" [] = .ok (encode maxCycleLength) := by
  translation_call maxCycleLength__ast [maxCycleLength__ast, maxCycleLength]

theorem maxCycleLength__correct :
    Returns table "maxCycleLength" [] (encode maxCycleLength) :=
  limit_ok.mp maxCycleLength__limit

theorem maxSpends__limit :
    limit table "maxSpends" [] = .ok (encode maxSpends) := by
  translation_call maxSpends__ast [maxSpends__ast, maxSpends]

theorem maxSpends__correct :
    Returns table "maxSpends" [] (encode maxSpends) :=
  limit_ok.mp maxSpends__limit

theorem isValidSpend__limit (cycleLength : Int) (s : Spend) :
    limit table "isValidSpend" [encode cycleLength, encode s] = .ok (encode (isValidSpend cycleLength s)) := by
  translation_call isValidSpend__ast [isValidSpend__ast, isValidSpend, maxAmount__imported]

theorem isValidSpend__correct (cycleLength : Int) (s : Spend) :
    Returns table "isValidSpend" [encode cycleLength, encode s] (encode (isValidSpend cycleLength s)) :=
  limit_ok.mp (isValidSpend__limit cycleLength s)

theorem isValid__limit (i : CycleInput) :
    limit table "isValid" [encode i] = .ok (encode (isValid i)) := by
  translation_call isValid__ast [isValid__ast, isValid, isAmount__imported, maxAmount__imported, maxCycleLength__limit, isValidLastDay__imported, maxSpends__limit, isValidSpend__limit]

theorem isValid__correct (i : CycleInput) :
    Returns table "isValid" [encode i] (encode (isValid i)) :=
  limit_ok.mp (isValid__limit i)

theorem proratedGrant__limit (grant : Int) (cycleLength : Int) (activeFrom : Int) :
    limit table "proratedGrant" [encode grant, encode cycleLength, encode activeFrom] = .ok (encode (proratedGrant grant cycleLength activeFrom)) := by
  translation_call proratedGrant__ast [proratedGrant__ast, proratedGrant]

theorem proratedGrant__correct (grant : Int) (cycleLength : Int) (activeFrom : Int) :
    Returns table "proratedGrant" [encode grant, encode cycleLength, encode activeFrom] (encode (proratedGrant grant cycleLength activeFrom)) :=
  limit_ok.mp (proratedGrant__limit grant cycleLength activeFrom)

theorem carriedOver__limit (previousBalance : Int) (cap : Int) :
    limit table "carriedOver" [encode previousBalance, encode cap] = .ok (encode (carriedOver previousBalance cap)) := by
  translation_call carriedOver__ast [carriedOver__ast, carriedOver]

theorem carriedOver__correct (previousBalance : Int) (cap : Int) :
    Returns table "carriedOver" [encode previousBalance, encode cap] (encode (carriedOver previousBalance cap)) :=
  limit_ok.mp (carriedOver__limit previousBalance cap)

theorem spendAmount__limit (s : Spend) :
    limit table "spendAmount" [encode s] = .ok (encode (spendAmount s)) := by
  translation_call spendAmount__ast [spendAmount__ast, spendAmount]

theorem spendAmount__correct (s : Spend) :
    Returns table "spendAmount" [encode s] (encode (spendAmount s)) :=
  limit_ok.mp (spendAmount__limit s)

theorem sumAmounts__limit (spends : List Spend) :
    limit table "sumAmounts" [encode spends] = .ok (encode (sumAmounts spends)) := by
  translation_call sumAmounts__ast [sumAmounts__ast, sumAmounts, spendAmount__limit]
    calls [sumBy__within table table__extends__Money _ _ spendAmount]

theorem sumAmounts__correct (spends : List Spend) :
    Returns table "sumAmounts" [encode spends] (encode (sumAmounts spends)) :=
  limit_ok.mp (sumAmounts__limit spends)

theorem countsAgainstCarry__limit (s : Spend) (lastDay : Int) :
    limit table "countsAgainstCarry" [encode s, encode lastDay] = .ok (encode (countsAgainstCarry s lastDay)) := by
  translation_call countsAgainstCarry__ast [countsAgainstCarry__ast, countsAgainstCarry]

theorem countsAgainstCarry__correct (s : Spend) (lastDay : Int) :
    Returns table "countsAgainstCarry" [encode s, encode lastDay] (encode (countsAgainstCarry s lastDay)) :=
  limit_ok.mp (countsAgainstCarry__limit s lastDay)

theorem onOrBefore__lambda1__limit (lastDay : Int) (s : Spend) :
    limit table "onOrBefore__lambda1" [encode lastDay, encode s] = .ok (encode (onOrBefore__lambda1 lastDay s)) := by
  translation_call onOrBefore__lambda1__ast [onOrBefore__lambda1__ast, onOrBefore__lambda1, countsAgainstCarry__limit]

theorem onOrBefore__lambda1__correct (lastDay : Int) (s : Spend) :
    Returns table "onOrBefore__lambda1" [encode lastDay, encode s] (encode (onOrBefore__lambda1 lastDay s)) :=
  limit_ok.mp (onOrBefore__lambda1__limit lastDay s)

theorem onOrBefore__limit (lastDay : Int) :
    ∃ v, limit table "onOrBefore" [encode lastDay] = .ok v ∧
      ∀ s : Spend, applyValue (limit table) v [encode s] = .ok (encode (onOrBefore lastDay s)) := by
  apply Exists.intro
  constructor
  · translation_call onOrBefore__ast [onOrBefore__ast]
  · intro s
    simp [translation_simp, onOrBefore, onOrBefore__lambda1, onOrBefore__lambda1__limit]

theorem onOrBefore__correct (lastDay : Int) :
    ∃ v, Returns table "onOrBefore" [encode lastDay] v ∧
      ∀ s : Spend, Applies table v [encode s] (encode (onOrBefore lastDay s)) := by
  obtain ⟨v, hv, hap⟩ := onOrBefore__limit lastDay
  exact ⟨v, limit_ok.mp hv, fun s => limit_apply.mp (hap s)⟩

theorem onOrBefore__returns (lastDay : Int) :
    limit table "onOrBefore" [encode lastDay] = .ok (resultOf table "onOrBefore" [encode lastDay]) := by
  obtain ⟨v, hv, _⟩ := onOrBefore__limit lastDay
  rw [resultOf_eq hv]; exact hv

theorem onOrBefore__applies (lastDay : Int) (s : Spend) :
    applyValue (limit table) (resultOf table "onOrBefore" [encode lastDay]) [encode s] = .ok (encode (onOrBefore lastDay s)) := by
  obtain ⟨v, hv, hap⟩ := onOrBefore__limit lastDay
  rw [resultOf_eq hv]; exact hap s

theorem spentThrough__limit (spends : List Spend) (lastDay : Int) :
    limit table "spentThrough" [encode spends, encode lastDay] = .ok (encode (spentThrough spends lastDay)) := by
  translation_call spentThrough__ast [spentThrough__ast, spentThrough, onOrBefore__returns, onOrBefore__applies, sumAmounts__limit]

theorem spentThrough__correct (spends : List Spend) (lastDay : Int) :
    Returns table "spentThrough" [encode spends, encode lastDay] (encode (spentThrough spends lastDay)) :=
  limit_ok.mp (spentThrough__limit spends lastDay)

theorem unspentCarry__limit (carry : Int) (spends : List Spend) (lastDay : Int) :
    limit table "unspentCarry" [encode carry, encode spends, encode lastDay] = .ok (encode (unspentCarry carry spends lastDay)) := by
  induction spends generalizing carry <;> translation_call unspentCarry__ast [unspentCarry__ast, unspentCarry, countsAgainstCarry__limit]

theorem unspentCarry__correct (carry : Int) (spends : List Spend) (lastDay : Int) :
    Returns table "unspentCarry" [encode carry, encode spends, encode lastDay] (encode (unspentCarry carry spends lastDay)) :=
  limit_ok.mp (unspentCarry__limit carry spends lastDay)

theorem expiredAmount__limit (i : CycleInput) (carried : Int) :
    limit table "expiredAmount" [encode i, encode carried] = .ok (encode (expiredAmount i carried)) := by
  translation_call expiredAmount__ast [expiredAmount__ast, expiredAmount, unspentCarry__limit]

theorem expiredAmount__correct (i : CycleInput) (carried : Int) :
    Returns table "expiredAmount" [encode i, encode carried] (encode (expiredAmount i carried)) :=
  limit_ok.mp (expiredAmount__limit i carried)

theorem closeCycle__limit (i : CycleInput) :
    limit table "closeCycle" [encode i] = .ok (encode (closeCycle i)) := by
  translation_call closeCycle__ast [closeCycle__ast, closeCycle, carriedOver__limit, proratedGrant__limit, sumAmounts__limit, expiredAmount__limit]

theorem closeCycle__correct (i : CycleInput) :
    Returns table "closeCycle" [encode i] (encode (closeCycle i)) :=
  limit_ok.mp (closeCycle__limit i)

theorem withSpend__limit (i : CycleInput) (s : Spend) :
    limit table "withSpend" [encode i, encode s] = .ok (encode (withSpend i s)) := by
  translation_call withSpend__ast [withSpend__ast, withSpend]

theorem withSpend__correct (i : CycleInput) (s : Spend) :
    Returns table "withSpend" [encode i, encode s] (encode (withSpend i s)) :=
  limit_ok.mp (withSpend__limit i s)

theorem canSpend__limit (i : CycleInput) (amount : Int) :
    limit table "canSpend" [encode i, encode amount] = .ok (encode (canSpend i amount)) := by
  translation_call canSpend__ast [canSpend__ast, canSpend, closeCycle__limit, withSpend__limit, spendFloor__imported]

theorem canSpend__correct (i : CycleInput) (amount : Int) :
    Returns table "canSpend" [encode i, encode amount] (encode (canSpend i amount)) :=
  limit_ok.mp (canSpend__limit i amount)

end Golden.CreditWallet.Wallet
