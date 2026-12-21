-- Generated from Golden/CreditWallet/Rules.ast.json by `lake exe translate`. Do not edit.
import Semantics
import Golden.CreditWallet.Money

namespace Golden.CreditWallet.Rules

open Semantics
open Golden.CreditWallet.Money

structure PlanRules where
  cycleGrant : Int
  carryOverCap : Int
  carryOverLastDay : Option Int
  overdraftAllowed : Bool
  overdraftLimit : Int
  deriving DecidableEq

instance : Encode PlanRules := ⟨fun r => .record [("cycleGrant", encode r.cycleGrant), ("carryOverCap", encode r.carryOverCap), ("carryOverLastDay", encode r.carryOverLastDay), ("overdraftAllowed", encode r.overdraftAllowed), ("overdraftLimit", encode r.overdraftLimit)]⟩

@[translation_simp ←] theorem PlanRules.encode__mk (cycleGrant : Int) (carryOverCap : Int) (carryOverLastDay : Option Int) (overdraftAllowed : Bool) (overdraftLimit : Int) :
    encode (PlanRules.mk cycleGrant carryOverCap carryOverLastDay overdraftAllowed overdraftLimit) = .record [("cycleGrant", encode cycleGrant), ("carryOverCap", encode carryOverCap), ("carryOverLastDay", encode carryOverLastDay), ("overdraftAllowed", encode overdraftAllowed), ("overdraftLimit", encode overdraftLimit)] := rfl

@[translation_simp] theorem PlanRules.field__cycleGrant (r : PlanRules) : getField (encode r) "cycleGrant" = .ok (encode r.cycleGrant) := rfl

@[translation_simp] theorem PlanRules.field__carryOverCap (r : PlanRules) : getField (encode r) "carryOverCap" = .ok (encode r.carryOverCap) := rfl

@[translation_simp] theorem PlanRules.field__carryOverLastDay (r : PlanRules) : getField (encode r) "carryOverLastDay" = .ok (encode r.carryOverLastDay) := rfl

@[translation_simp] theorem PlanRules.field__overdraftAllowed (r : PlanRules) : getField (encode r) "overdraftAllowed" = .ok (encode r.overdraftAllowed) := rfl

@[translation_simp] theorem PlanRules.field__overdraftLimit (r : PlanRules) : getField (encode r) "overdraftLimit" = .ok (encode r.overdraftLimit) := rfl

inductive GrantRule where
  | flat (amount : Int)
  | plus (bonus : Int) (inner : GrantRule)
  | capped (cap : Int) (inner : GrantRule)
  deriving DecidableEq

def GrantRule.encode__ : GrantRule → Value
  | .flat amount => .record [("kind", .str "flat"), ("amount", encode amount)]
  | .plus bonus inner => .record [("kind", .str "plus"), ("bonus", encode bonus), ("inner", GrantRule.encode__ inner)]
  | .capped cap inner => .record [("kind", .str "capped"), ("cap", encode cap), ("inner", GrantRule.encode__ inner)]

instance : Encode GrantRule := ⟨GrantRule.encode__⟩

@[translation_simp] theorem GrantRule.encode__flat (amount : Int) :
    encode (GrantRule.flat amount) = .record [("kind", .str "flat"), ("amount", encode amount)] := rfl

@[translation_simp] theorem GrantRule.encode__plus (bonus : Int) (inner : GrantRule) :
    encode (GrantRule.plus bonus inner) = .record [("kind", .str "plus"), ("bonus", encode bonus), ("inner", encode inner)] := rfl

@[translation_simp] theorem GrantRule.encode__capped (cap : Int) (inner : GrantRule) :
    encode (GrantRule.capped cap inner) = .record [("kind", .str "capped"), ("cap", encode cap), ("inner", encode inner)] := rfl

@[translation_def] def ruleGrant (rule : GrantRule) : Int :=
  match rule with
  | .flat amount => amount
  | .plus bonus inner => bonus + (ruleGrant inner)
  | .capped cap inner => min cap (ruleGrant inner)

@[translation_def] def isValidRule (rule : GrantRule) : Bool :=
  match rule with
  | .flat amount => isAmount amount
  | .plus bonus inner => (isAmount bonus) && (isValidRule inner)
  | .capped cap inner => (isAmount cap) && (isValidRule inner)

@[translation_def] def withGrantRule (rules : PlanRules) (rule : GrantRule) : PlanRules :=
  { rules with cycleGrant := ruleGrant rule }

@[translation_def] def spendFloor (r : PlanRules) : Int :=
  if r.overdraftAllowed then
    0 - r.overdraftLimit
  else
    0

@[translation_def] def isValidLastDay (cycleLength : Int) (lastDay : Option Int) : Bool :=
  match lastDay with
  | none => true
  | some lastDay => (0 ≤ lastDay) && (lastDay < cycleLength)

def ruleGrant__ast : FunDecl where
  name := "ruleGrant"
  params := ["rule"]
  body := .ite (.bin .eq (.field (.var "rule") "kind") (.str "flat")) (.field (.var "rule") "amount") (.ite (.bin .eq (.field (.var "rule") "kind") (.str "plus")) (.bin .add (.field (.var "rule") "bonus") (.call "ruleGrant" [.field (.var "rule") "inner"])) (.bin .min (.field (.var "rule") "cap") (.call "ruleGrant" [.field (.var "rule") "inner"])))

def isValidRule__ast : FunDecl where
  name := "isValidRule"
  params := ["rule"]
  body := .ite (.bin .eq (.field (.var "rule") "kind") (.str "flat")) (.call "isAmount" [.field (.var "rule") "amount"]) (.ite (.bin .eq (.field (.var "rule") "kind") (.str "plus")) (.and (.call "isAmount" [.field (.var "rule") "bonus"]) (.call "isValidRule" [.field (.var "rule") "inner"])) (.and (.call "isAmount" [.field (.var "rule") "cap"]) (.call "isValidRule" [.field (.var "rule") "inner"])))

def withGrantRule__ast : FunDecl where
  name := "withGrantRule"
  params := ["rules", "rule"]
  body := .record [("cycleGrant", .call "ruleGrant" [.var "rule"]), ("carryOverCap", .field (.var "rules") "carryOverCap"), ("carryOverLastDay", .field (.var "rules") "carryOverLastDay"), ("overdraftAllowed", .field (.var "rules") "overdraftAllowed"), ("overdraftLimit", .field (.var "rules") "overdraftLimit")]

def spendFloor__ast : FunDecl where
  name := "spendFloor"
  params := ["r"]
  body := .ite (.field (.var "r") "overdraftAllowed") (.bin .sub (.int 0) (.field (.var "r") "overdraftLimit")) (.int 0)

def isValidLastDay__ast : FunDecl where
  name := "isValidLastDay"
  params := ["cycleLength", "lastDay"]
  body := .ite (.bin .eq (.var "lastDay") (.null)) (.bool true) (.and (.bin .le (.int 0) (.var "lastDay")) (.bin .lt (.var "lastDay") (.var "cycleLength")))

def table : Table := Golden.CreditWallet.Money.table ++ [ruleGrant__ast, isValidRule__ast, withGrantRule__ast, spendFloor__ast, isValidLastDay__ast]

end Golden.CreditWallet.Rules
