-- Generated from Golden/CreditWallet/Rules.ast.json by `lake exe translate`. Do not edit.
import Golden.CreditWallet.Rules
import Golden.CreditWallet.Money.Equiv

namespace Golden.CreditWallet.Rules

open Semantics
open Golden.CreditWallet.Money

theorem table__extends__Money : Golden.CreditWallet.Money.table.Extends table := Table.extends_append _ _

/-- Each imported function this module calls, carried into this module's table without re-proof. -/
theorem isAmount__imported (x : Int) :
    limit table "isAmount" [encode x] = .ok (encode (isAmount x)) :=
  limit_extend table__extends__Money (Golden.CreditWallet.Money.isAmount__limit x)

theorem ruleGrant__limit (rule : GrantRule) :
    limit table "ruleGrant" [encode rule] = .ok (encode (ruleGrant rule)) := by
  induction rule <;> translation_call ruleGrant__ast [ruleGrant__ast, ruleGrant]

theorem ruleGrant__correct (rule : GrantRule) :
    Returns table "ruleGrant" [encode rule] (encode (ruleGrant rule)) :=
  limit_ok.mp (ruleGrant__limit rule)

theorem isValidRule__limit (rule : GrantRule) :
    limit table "isValidRule" [encode rule] = .ok (encode (isValidRule rule)) := by
  induction rule <;> translation_call isValidRule__ast [isValidRule__ast, isValidRule, isAmount__imported]

theorem isValidRule__correct (rule : GrantRule) :
    Returns table "isValidRule" [encode rule] (encode (isValidRule rule)) :=
  limit_ok.mp (isValidRule__limit rule)

theorem withGrantRule__limit (rules : PlanRules) (rule : GrantRule) :
    limit table "withGrantRule" [encode rules, encode rule] = .ok (encode (withGrantRule rules rule)) := by
  translation_call withGrantRule__ast [withGrantRule__ast, withGrantRule, ruleGrant__limit]

theorem withGrantRule__correct (rules : PlanRules) (rule : GrantRule) :
    Returns table "withGrantRule" [encode rules, encode rule] (encode (withGrantRule rules rule)) :=
  limit_ok.mp (withGrantRule__limit rules rule)

theorem spendFloor__limit (r : PlanRules) :
    limit table "spendFloor" [encode r] = .ok (encode (spendFloor r)) := by
  translation_call spendFloor__ast [spendFloor__ast, spendFloor]

theorem spendFloor__correct (r : PlanRules) :
    Returns table "spendFloor" [encode r] (encode (spendFloor r)) :=
  limit_ok.mp (spendFloor__limit r)

theorem isValidLastDay__limit (cycleLength : Int) (lastDay : Option Int) :
    limit table "isValidLastDay" [encode cycleLength, encode lastDay] = .ok (encode (isValidLastDay cycleLength lastDay)) := by
  cases lastDay <;> translation_call isValidLastDay__ast [isValidLastDay__ast, isValidLastDay]

theorem isValidLastDay__correct (cycleLength : Int) (lastDay : Option Int) :
    Returns table "isValidLastDay" [encode cycleLength, encode lastDay] (encode (isValidLastDay cycleLength lastDay)) :=
  limit_ok.mp (isValidLastDay__limit cycleLength lastDay)

end Golden.CreditWallet.Rules
