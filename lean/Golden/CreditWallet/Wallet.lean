-- Generated from Golden/CreditWallet/Wallet.ast.json by `lake exe translate`. Do not edit.
import Semantics
import Golden.CreditWallet.Money
import Golden.CreditWallet.Rules

namespace Golden.CreditWallet.Wallet

open Semantics
open Golden.CreditWallet.Money
open Golden.CreditWallet.Rules

structure Spend where
  day : Int
  amount : Int
  deriving DecidableEq

instance : Encode Spend := ⟨fun r => .record [("day", encode r.day), ("amount", encode r.amount)]⟩

@[translation_simp ←] theorem Spend.encode__mk (day : Int) (amount : Int) :
    encode (Spend.mk day amount) = .record [("day", encode day), ("amount", encode amount)] := rfl

@[translation_simp] theorem Spend.field__day (r : Spend) : getField (encode r) "day" = .ok (encode r.day) := rfl

@[translation_simp] theorem Spend.field__amount (r : Spend) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

structure CycleInput where
  rules : PlanRules
  previousBalance : Int
  cycleLength : Int
  activeFrom : Int
  spends : List Spend
  today : Int
  deriving DecidableEq

instance : Encode CycleInput := ⟨fun r => .record [("rules", encode r.rules), ("previousBalance", encode r.previousBalance), ("cycleLength", encode r.cycleLength), ("activeFrom", encode r.activeFrom), ("spends", encode r.spends), ("today", encode r.today)]⟩

@[translation_simp ←] theorem CycleInput.encode__mk (rules : PlanRules) (previousBalance : Int) (cycleLength : Int) (activeFrom : Int) (spends : List Spend) (today : Int) :
    encode (CycleInput.mk rules previousBalance cycleLength activeFrom spends today) = .record [("rules", encode rules), ("previousBalance", encode previousBalance), ("cycleLength", encode cycleLength), ("activeFrom", encode activeFrom), ("spends", encode spends), ("today", encode today)] := rfl

@[translation_simp] theorem CycleInput.field__rules (r : CycleInput) : getField (encode r) "rules" = .ok (encode r.rules) := rfl

@[translation_simp] theorem CycleInput.field__previousBalance (r : CycleInput) : getField (encode r) "previousBalance" = .ok (encode r.previousBalance) := rfl

@[translation_simp] theorem CycleInput.field__cycleLength (r : CycleInput) : getField (encode r) "cycleLength" = .ok (encode r.cycleLength) := rfl

@[translation_simp] theorem CycleInput.field__activeFrom (r : CycleInput) : getField (encode r) "activeFrom" = .ok (encode r.activeFrom) := rfl

@[translation_simp] theorem CycleInput.field__spends (r : CycleInput) : getField (encode r) "spends" = .ok (encode r.spends) := rfl

@[translation_simp] theorem CycleInput.field__today (r : CycleInput) : getField (encode r) "today" = .ok (encode r.today) := rfl

structure CycleResult where
  carried : Int
  grant : Int
  spent : Int
  expired : Int
  balance : Int
  deriving DecidableEq

instance : Encode CycleResult := ⟨fun r => .record [("carried", encode r.carried), ("grant", encode r.grant), ("spent", encode r.spent), ("expired", encode r.expired), ("balance", encode r.balance)]⟩

@[translation_simp ←] theorem CycleResult.encode__mk (carried : Int) (grant : Int) (spent : Int) (expired : Int) (balance : Int) :
    encode (CycleResult.mk carried grant spent expired balance) = .record [("carried", encode carried), ("grant", encode grant), ("spent", encode spent), ("expired", encode expired), ("balance", encode balance)] := rfl

@[translation_simp] theorem CycleResult.field__carried (r : CycleResult) : getField (encode r) "carried" = .ok (encode r.carried) := rfl

@[translation_simp] theorem CycleResult.field__grant (r : CycleResult) : getField (encode r) "grant" = .ok (encode r.grant) := rfl

@[translation_simp] theorem CycleResult.field__spent (r : CycleResult) : getField (encode r) "spent" = .ok (encode r.spent) := rfl

@[translation_simp] theorem CycleResult.field__expired (r : CycleResult) : getField (encode r) "expired" = .ok (encode r.expired) := rfl

@[translation_simp] theorem CycleResult.field__balance (r : CycleResult) : getField (encode r) "balance" = .ok (encode r.balance) := rfl

@[translation_def] def maxCycleLength : Int :=
  400

@[translation_def] def maxSpends : Int :=
  1000

@[translation_def] def isValidSpend (cycleLength : Int) (s : Spend) : Bool :=
  (((0 < s.amount) && (s.amount ≤ (maxAmount))) && (0 ≤ s.day)) && (s.day < cycleLength)

@[translation_def] def isValid (i : CycleInput) : Bool :=
  (((((((((((((isAmount i.rules.cycleGrant) && (isAmount i.rules.carryOverCap)) && (isAmount i.rules.overdraftLimit)) && ((0 - (maxAmount)) ≤ i.previousBalance)) && (i.previousBalance ≤ (maxAmount))) && (0 < i.cycleLength)) && (i.cycleLength ≤ (maxCycleLength))) && (0 ≤ i.activeFrom)) && (i.activeFrom < i.cycleLength)) && (0 ≤ i.today)) && (i.today < i.cycleLength)) && (isValidLastDay i.cycleLength i.rules.carryOverLastDay)) && ((i.spends.length : Int) ≤ (maxSpends))) && (i.spends.all (fun s => isValidSpend i.cycleLength s))

@[translation_def] def proratedGrant (grant : Int) (cycleLength : Int) (activeFrom : Int) : Int :=
  let days : Option NonZero := (if h : cycleLength ≠ 0 then some ⟨cycleLength, h⟩ else none)
  match days with
  | none => 0
  | some days => (grant * (cycleLength - activeFrom)).tdiv days.val

@[translation_def] def carriedOver (previousBalance : Int) (cap : Int) : Int :=
  if previousBalance ≤ 0 then
    previousBalance
  else
    min previousBalance cap

@[translation_def] def spendAmount (s : Spend) : Int :=
  s.amount

@[translation_def] def sumAmounts (spends : List Spend) : Int :=
  sumBy spends spendAmount

@[translation_def] def countsAgainstCarry (s : Spend) (lastDay : Int) : Bool :=
  s.day ≤ lastDay

@[translation_def] def onOrBefore__lambda1 (lastDay : Int) (s : Spend) : Bool :=
  countsAgainstCarry s lastDay

@[translation_def] def onOrBefore (lastDay : Int) : Spend → Bool :=
  fun s => countsAgainstCarry s lastDay

@[translation_def] def spentThrough (spends : List Spend) (lastDay : Int) : Int :=
  sumAmounts (spends.filter (onOrBefore lastDay))

@[translation_def] def unspentCarry (carry : Int) (spends : List Spend) (lastDay : Int) : Int :=
  match spends with
  | [] => carry
  | head :: tail =>
    let left : Int := (if countsAgainstCarry head lastDay then max 0 (carry - head.amount) else carry)
    unspentCarry left tail lastDay

@[translation_def] def expiredAmount (i : CycleInput) (carried : Int) : Int :=
  let lastDay : Option Int := i.rules.carryOverLastDay
  match lastDay with
  | none => 0
  | some lastDay =>
    if i.today ≤ lastDay then
      0
    else if carried ≤ 0 then
      0
    else
      unspentCarry carried i.spends lastDay

@[translation_def] def closeCycle (i : CycleInput) : CycleResult :=
  let carried : Int := carriedOver i.previousBalance i.rules.carryOverCap
  let grant : Int := proratedGrant i.rules.cycleGrant i.cycleLength i.activeFrom
  let spent : Int := sumAmounts i.spends
  let expired : Int := expiredAmount i carried
  { carried := carried, grant := grant, spent := spent, expired := expired, balance := carried + grant - spent - expired }

@[translation_def] def withSpend (i : CycleInput) (s : Spend) : CycleInput :=
  { i with spends := i.spends ++ [s] }

@[translation_def] def canSpend (i : CycleInput) (amount : Int) : Bool :=
  (0 < amount) && ((closeCycle (withSpend i { day := i.today, amount := amount })).balance ≥ (spendFloor i.rules))

def maxCycleLength__ast : FunDecl where
  name := "maxCycleLength"
  params := []
  body := .int 400

def maxSpends__ast : FunDecl where
  name := "maxSpends"
  params := []
  body := .int 1000

def isValidSpend__ast : FunDecl where
  name := "isValidSpend"
  params := ["cycleLength", "s"]
  body := .and (.and (.and (.bin .lt (.int 0) (.field (.var "s") "amount")) (.bin .le (.field (.var "s") "amount") (.call "maxAmount" []))) (.bin .le (.int 0) (.field (.var "s") "day"))) (.bin .lt (.field (.var "s") "day") (.var "cycleLength"))

def isValid__ast : FunDecl where
  name := "isValid"
  params := ["i"]
  body := .and (.and (.and (.and (.and (.and (.and (.and (.and (.and (.and (.and (.and (.call "isAmount" [.field (.field (.var "i") "rules") "cycleGrant"]) (.call "isAmount" [.field (.field (.var "i") "rules") "carryOverCap"])) (.call "isAmount" [.field (.field (.var "i") "rules") "overdraftLimit"])) (.bin .le (.bin .sub (.int 0) (.call "maxAmount" [])) (.field (.var "i") "previousBalance"))) (.bin .le (.field (.var "i") "previousBalance") (.call "maxAmount" []))) (.bin .lt (.int 0) (.field (.var "i") "cycleLength"))) (.bin .le (.field (.var "i") "cycleLength") (.call "maxCycleLength" []))) (.bin .le (.int 0) (.field (.var "i") "activeFrom"))) (.bin .lt (.field (.var "i") "activeFrom") (.field (.var "i") "cycleLength"))) (.bin .le (.int 0) (.field (.var "i") "today"))) (.bin .lt (.field (.var "i") "today") (.field (.var "i") "cycleLength"))) (.call "isValidLastDay" [.field (.var "i") "cycleLength", .field (.field (.var "i") "rules") "carryOverLastDay"])) (.bin .le (.length (.field (.var "i") "spends")) (.call "maxSpends" []))) (.every (.field (.var "i") "spends") "s" (.call "isValidSpend" [.field (.var "i") "cycleLength", .var "s"]))

def proratedGrant__ast : FunDecl where
  name := "proratedGrant"
  params := ["grant", "cycleLength", "activeFrom"]
  body := .let_ "days" (.ite (.bin .ne (.var "cycleLength") (.int 0)) (.var "cycleLength") (.null)) (.ite (.bin .eq (.var "days") (.null)) (.int 0) (.bin .div (.bin .mul (.var "grant") (.bin .sub (.var "cycleLength") (.var "activeFrom"))) (.var "days")))

def carriedOver__ast : FunDecl where
  name := "carriedOver"
  params := ["previousBalance", "cap"]
  body := .ite (.bin .le (.var "previousBalance") (.int 0)) (.var "previousBalance") (.bin .min (.var "previousBalance") (.var "cap"))

def spendAmount__ast : FunDecl where
  name := "spendAmount"
  params := ["s"]
  body := .field (.var "s") "amount"

def sumAmounts__ast : FunDecl where
  name := "sumAmounts"
  params := ["spends"]
  body := .call "sumBy" [.var "spends", .closure "spendAmount" []]

def countsAgainstCarry__ast : FunDecl where
  name := "countsAgainstCarry"
  params := ["s", "lastDay"]
  body := .bin .le (.field (.var "s") "day") (.var "lastDay")

def onOrBefore__lambda1__ast : FunDecl where
  name := "onOrBefore__lambda1"
  params := ["lastDay", "s"]
  body := .call "countsAgainstCarry" [.var "s", .var "lastDay"]

def onOrBefore__ast : FunDecl where
  name := "onOrBefore"
  params := ["lastDay"]
  body := .closure "onOrBefore__lambda1" ["lastDay"]

def spentThrough__ast : FunDecl where
  name := "spentThrough"
  params := ["spends", "lastDay"]
  body := .let_ "callback__1" (.call "onOrBefore" [.var "lastDay"]) (.call "sumAmounts" [.filter (.var "spends") "item__1" (.apply (.var "callback__1") [.var "item__1"])])

def unspentCarry__ast : FunDecl where
  name := "unspentCarry"
  params := ["carry", "spends", "lastDay"]
  body := .let_ "next" (.uncons (.var "spends")) (.ite (.bin .eq (.var "next") (.null)) (.var "carry") (.let_ "left" (.ite (.call "countsAgainstCarry" [.field (.var "next") "head", .var "lastDay"]) (.bin .max (.int 0) (.bin .sub (.var "carry") (.field (.field (.var "next") "head") "amount"))) (.var "carry")) (.call "unspentCarry" [.var "left", .field (.var "next") "tail", .var "lastDay"])))

def expiredAmount__ast : FunDecl where
  name := "expiredAmount"
  params := ["i", "carried"]
  body := .let_ "lastDay" (.field (.field (.var "i") "rules") "carryOverLastDay") (.ite (.bin .eq (.var "lastDay") (.null)) (.int 0) (.ite (.bin .le (.field (.var "i") "today") (.var "lastDay")) (.int 0) (.ite (.bin .le (.var "carried") (.int 0)) (.int 0) (.call "unspentCarry" [.var "carried", .field (.var "i") "spends", .var "lastDay"]))))

def closeCycle__ast : FunDecl where
  name := "closeCycle"
  params := ["i"]
  body := .let_ "carried" (.call "carriedOver" [.field (.var "i") "previousBalance", .field (.field (.var "i") "rules") "carryOverCap"]) (.let_ "grant" (.call "proratedGrant" [.field (.field (.var "i") "rules") "cycleGrant", .field (.var "i") "cycleLength", .field (.var "i") "activeFrom"]) (.let_ "spent" (.call "sumAmounts" [.field (.var "i") "spends"]) (.let_ "expired" (.call "expiredAmount" [.var "i", .var "carried"]) (.record [("carried", .var "carried"), ("grant", .var "grant"), ("spent", .var "spent"), ("expired", .var "expired"), ("balance", .bin .sub (.bin .sub (.bin .add (.var "carried") (.var "grant")) (.var "spent")) (.var "expired"))]))))

def withSpend__ast : FunDecl where
  name := "withSpend"
  params := ["i", "s"]
  body := .record [("rules", .field (.var "i") "rules"), ("previousBalance", .field (.var "i") "previousBalance"), ("cycleLength", .field (.var "i") "cycleLength"), ("activeFrom", .field (.var "i") "activeFrom"), ("spends", .concat (.field (.var "i") "spends") (.array [.var "s"])), ("today", .field (.var "i") "today")]

def canSpend__ast : FunDecl where
  name := "canSpend"
  params := ["i", "amount"]
  body := .and (.bin .lt (.int 0) (.var "amount")) (.bin .ge (.field (.call "closeCycle" [.call "withSpend" [.var "i", .record [("day", .field (.var "i") "today"), ("amount", .var "amount")]]]) "balance") (.call "spendFloor" [.field (.var "i") "rules"]))

def table : Table := Golden.CreditWallet.Rules.table ++ [maxCycleLength__ast, maxSpends__ast, isValidSpend__ast, isValid__ast, proratedGrant__ast, carriedOver__ast, spendAmount__ast, sumAmounts__ast, countsAgainstCarry__ast, onOrBefore__lambda1__ast, onOrBefore__ast, spentThrough__ast, unspentCarry__ast, expiredAmount__ast, closeCycle__ast, withSpend__ast, canSpend__ast]

end Golden.CreditWallet.Wallet
