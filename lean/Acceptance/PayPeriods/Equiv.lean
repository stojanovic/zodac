-- Generated from Acceptance/PayPeriods.ast.json by `lake exe translate`. Do not edit.
import Acceptance.PayPeriods
import Zodac.Calendar.Equiv
import Acceptance.PayRules.Equiv

namespace Acceptance.PayPeriods

open Semantics
open Zodac.Calendar
open Acceptance.PayRules

theorem table__extends__PayRules : Acceptance.PayRules.table.Extends table := Table.extends_append _ _

theorem table__extends__Calendar : Zodac.Calendar.table.Extends table :=
  Table.extends_of rfl

/-- Each imported function this module calls, carried into this module's table without re-proof. -/
theorem dayOf__imported (year : Int) (month : Int) (day : Int) :
    limit table "dayOf" [encode year, encode month, encode day] = .ok (encode (dayOf year month day)) :=
  limit_extend table__extends__Calendar (Zodac.Calendar.dayOf__limit year month day)

theorem dateOf__imported (day : Day) :
    limit table "dateOf" [encode day] = .ok (encode (dateOf day)) :=
  limit_extend table__extends__Calendar (Zodac.Calendar.dateOf__limit day)

theorem weekdayOf__imported (day : Day) :
    limit table "weekdayOf" [encode day] = .ok (encode (weekdayOf day)) :=
  limit_extend table__extends__Calendar (Zodac.Calendar.weekdayOf__limit day)

theorem addDays__imported (day : Day) (days : Int) :
    limit table "addDays" [encode day, encode days] = .ok (encode (addDays day days)) :=
  limit_extend table__extends__Calendar (Zodac.Calendar.addDays__limit day days)

theorem startOfMonth__imported (day : Day) :
    limit table "startOfMonth" [encode day] = .ok (encode (startOfMonth day)) :=
  limit_extend table__extends__Calendar (Zodac.Calendar.startOfMonth__limit day)

theorem endOfMonth__imported (day : Day) :
    limit table "endOfMonth" [encode day] = .ok (encode (endOfMonth day)) :=
  limit_extend table__extends__Calendar (Zodac.Calendar.endOfMonth__limit day)

theorem addMonths__imported (day : Day) (months : Int) :
    limit table "addMonths" [encode day, encode months] = .ok (encode (addMonths day months)) :=
  limit_extend table__extends__Calendar (Zodac.Calendar.addMonths__limit day months)

theorem addYears__imported (day : Day) (years : Int) :
    limit table "addYears" [encode day, encode years] = .ok (encode (addYears day years)) :=
  limit_extend table__extends__Calendar (Zodac.Calendar.addYears__limit day years)

theorem perPeriod__imported (params : Contract) :
    limit table "perPeriod" [encode params] = .ok (encode (perPeriod params)) :=
  limit_extend table__extends__PayRules (Acceptance.PayRules.perPeriod__limit params)

theorem firstPayment__imported (contract : Contract) :
    limit table "firstPayment" [encode contract] = .ok (encode (firstPayment contract)) :=
  limit_extend table__extends__PayRules (Acceptance.PayRules.firstPayment__limit contract)

theorem periodEnd__limit (first : Day) (frequency : Frequency) :
    limit table "periodEnd" [encode first, encode frequency] = .ok (encode (periodEnd first frequency)) := by
  translation_call periodEnd__ast [periodEnd__ast, periodEnd, addDays__imported, dateOf__imported, startOfMonth__imported, endOfMonth__imported, addMonths__imported]

theorem periodEnd__correct (first : Day) (frequency : Frequency) :
    Returns table "periodEnd" [encode first, encode frequency] (encode (periodEnd first frequency)) :=
  limit_ok.mp (periodEnd__limit first frequency)

theorem periods__limit (start : Day) (frequency : Frequency) (count : Int) :
    limit table "periods" [encode start, encode frequency, encode count] = .ok (encode (periods start frequency count)) := by
  translation_call periods__ast [periods__ast, periods, periodEnd__limit, addDays__imported, ← periods__loop1.encode__mk]

theorem periods__correct (start : Day) (frequency : Frequency) (count : Int) :
    Returns table "periods" [encode start, encode frequency, encode count] (encode (periods start frequency count)) :=
  limit_ok.mp (periods__limit start frequency count)

theorem isWorkday__limit (day : Day) (holidays : List Day) :
    limit table "isWorkday" [encode day, encode holidays] = .ok (encode (isWorkday day holidays)) := by
  translation_call isWorkday__ast [isWorkday__ast, isWorkday, weekdayOf__imported]

theorem isWorkday__correct (day : Day) (holidays : List Day) :
    Returns table "isWorkday" [encode day, encode holidays] (encode (isWorkday day holidays)) :=
  limit_ok.mp (isWorkday__limit day holidays)

theorem workdays__limit (params : Period) (holidays : List Day) :
    limit table "workdays" [encode params, encode holidays] = .ok (encode (workdays params holidays)) := by
  translation_call workdays__ast [workdays__ast, workdays, isWorkday__limit, addDays__imported]

theorem workdays__correct (params : Period) (holidays : List Day) :
    Returns table "workdays" [encode params, encode holidays] (encode (workdays params holidays)) :=
  limit_ok.mp (workdays__limit params holidays)

theorem payment__limit (contract : Contract) (start : Day) (period : Period) :
    limit table "payment" [encode contract, encode start, encode period] = .ok (encode (payment contract start period)) := by
  translation_call payment__ast [payment__ast, payment, firstPayment__imported, perPeriod__imported]

theorem payment__correct (contract : Contract) (start : Day) (period : Period) :
    Returns table "payment" [encode contract, encode start, encode period] (encode (payment contract start period)) :=
  limit_ok.mp (payment__limit contract start period)

theorem payments__limit (contract : Contract) (start : Day) (count : Int) :
    limit table "payments" [encode contract, encode start, encode count] = .ok (encode (payments contract start count)) := by
  translation_call payments__ast [payments__ast, payments, periods__limit, payment__limit]

theorem payments__correct (contract : Contract) (start : Day) (count : Int) :
    Returns table "payments" [encode contract, encode start, encode count] (encode (payments contract start count)) :=
  limit_ok.mp (payments__limit contract start count)

theorem yearsWorked__limit (hired : Day) (today : Day) :
    limit table "yearsWorked" [encode hired, encode today] = .ok (encode (yearsWorked hired today)) := by
  translation_call yearsWorked__ast [yearsWorked__ast, yearsWorked, dateOf__imported, addYears__imported]

theorem yearsWorked__correct (hired : Day) (today : Day) :
    Returns table "yearsWorked" [encode hired, encode today] (encode (yearsWorked hired today)) :=
  limit_ok.mp (yearsWorked__limit hired today)

theorem firstOfYear__limit (year : Int) :
    limit table "firstOfYear" [encode year] = .ok (encode (firstOfYear year)) := by
  translation_call firstOfYear__ast [firstOfYear__ast, firstOfYear, dayOf__imported]

theorem firstOfYear__correct (year : Int) :
    Returns table "firstOfYear" [encode year] (encode (firstOfYear year)) :=
  limit_ok.mp (firstOfYear__limit year)

end Acceptance.PayPeriods
