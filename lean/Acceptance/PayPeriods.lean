-- Generated from Acceptance/PayPeriods.ast.json by `lake exe translate`. Do not edit.
import Semantics
import Zodac.Calendar
import Acceptance.PayRules

namespace Acceptance.PayPeriods

open Semantics
open Zodac.Calendar
open Acceptance.PayRules

structure Period where
  first : Day
  last : Day
  deriving DecidableEq

instance : Encode Period := ⟨fun r => .record [("first", encode r.first), ("last", encode r.last)]⟩

@[translation_simp ←] theorem Period.encode__mk (first : Day) (last : Day) :
    encode (Period.mk first last) = .record [("first", encode first), ("last", encode last)] := rfl

@[translation_simp] theorem Period.field__first (r : Period) : getField (encode r) "first" = .ok (encode r.first) := rfl

@[translation_simp] theorem Period.field__last (r : Period) : getField (encode r) "last" = .ok (encode r.last) := rfl

structure Payment where
  period : Period
  amount : Int
  deriving DecidableEq

instance : Encode Payment := ⟨fun r => .record [("period", encode r.period), ("amount", encode r.amount)]⟩

@[translation_simp ←] theorem Payment.encode__mk (period : Period) (amount : Int) :
    encode (Payment.mk period amount) = .record [("period", encode period), ("amount", encode amount)] := rfl

@[translation_simp] theorem Payment.field__period (r : Payment) : getField (encode r) "period" = .ok (encode r.period) := rfl

@[translation_simp] theorem Payment.field__amount (r : Payment) : getField (encode r) "amount" = .ok (encode r.amount) := rfl

structure periods__loop1 where
  next__loop1 : Day
  found__loop1 : List Period
  deriving DecidableEq

instance : Encode periods__loop1 := ⟨fun r => .record [("next__loop1", encode r.next__loop1), ("found__loop1", encode r.found__loop1)]⟩

theorem periods__loop1.encode__mk (next__loop1 : Day) (found__loop1 : List Period) :
    encode (periods__loop1.mk next__loop1 found__loop1) = .record [("next__loop1", encode next__loop1), ("found__loop1", encode found__loop1)] := rfl

@[translation_simp] theorem periods__loop1.field__next__loop1 (r : periods__loop1) : getField (encode r) "next__loop1" = .ok (encode r.next__loop1) := rfl

@[translation_simp] theorem periods__loop1.field__found__loop1 (r : periods__loop1) : getField (encode r) "found__loop1" = .ok (encode r.found__loop1) := rfl

@[translation_def] def periodEnd (first : Day) (frequency : Frequency) : Day :=
  match frequency with
  | .weekly => addDays first 6
  | .«bi-weekly» => addDays first 13
  | .«half-monthly» =>
    if (dateOf first).day < 16 then
      addDays (startOfMonth first) 14
    else
      endOfMonth first
  | .monthly => addDays (addMonths first 1) (-1)

@[translation_def] def periods (start : Day) (frequency : Frequency) (count : Int) : List Period :=
  let next : Day := start
  let found : List Period := []
  let loop1__state : periods__loop1 := (range 0 (min count 60)).foldl (fun loop1__state n => ((let last : Day := periodEnd loop1__state.next__loop1 frequency; (let found : List Period := (if n < count then loop1__state.found__loop1 ++ [{ first := loop1__state.next__loop1, last := last }] else loop1__state.found__loop1); { next__loop1 := addDays last 1, found__loop1 := found })) : periods__loop1)) ({ next__loop1 := next, found__loop1 := found } : periods__loop1)
  let next : Day := loop1__state.next__loop1
  let found : List Period := loop1__state.found__loop1
  found

@[translation_def] def isWorkday (day : Day) (holidays : List Day) : Bool :=
  let weekday : Int := weekdayOf day
  ((weekday ≠ 6) && (weekday ≠ 0)) && !(holidays.any (fun includes__item => includes__item = day))

@[translation_def] def workdays (params : Period) (holidays : List Day) : Int :=
  let first : Day := params.first
  let last : Day := params.last
  let days : Int := min (last - first + 1) 366
  (((range 0 days).filter (fun n => isWorkday (addDays first n) holidays)).length : Int)

@[translation_def] def payment (contract : Contract) (start : Day) (period : Period) : Payment :=
  { period := period, amount := (if period.first = start then firstPayment contract else perPeriod contract) }

@[translation_def] def payments (contract : Contract) (start : Day) (count : Int) : List Payment :=
  ((periods start contract.frequency count).map (fun period => payment contract start period)).filter (fun item__fields => (let amount : Int := item__fields.amount; amount ≥ 100))

@[translation_def] def yearsWorked (hired : Day) (today : Day) : Int :=
  let years : Int := (dateOf today).year - (dateOf hired).year
  if (addYears hired years) > today then
    years - 1
  else
    years

@[translation_def] def firstOfYear (year : Int) : Option Day :=
  dayOf year 1 1

def periodEnd__ast : FunDecl where
  name := "periodEnd"
  params := ["first", "frequency"]
  body := .ite (.bin .eq (.var "frequency") (.str Frequency.text__weekly)) (.call "addDays" [.var "first", .int 6]) (.ite (.bin .eq (.var "frequency") (.str Frequency.«text__bi-weekly»)) (.call "addDays" [.var "first", .int 13]) (.ite (.bin .eq (.var "frequency") (.str Frequency.«text__half-monthly»)) (.ite (.bin .lt (.field (.call "dateOf" [.var "first"]) "day") (.int 16)) (.call "addDays" [.call "startOfMonth" [.var "first"], .int 14]) (.call "endOfMonth" [.var "first"])) (.call "addDays" [.call "addMonths" [.var "first", .int 1], .int (-1)])))

def periods__ast : FunDecl where
  name := "periods"
  params := ["start", "frequency", "count"]
  body := .let_ "next" (.var "start") (.let_ "found" (.array []) (.let_ "loop1__state" (.foldl (.range (.int 0) (.bin .min (.var "count") (.int 60))) (.record [("next__loop1", .var "next"), ("found__loop1", .var "found")]) "loop1__state" "n" (.let_ "last" (.call "periodEnd" [.field (.var "loop1__state") "next__loop1", .var "frequency"]) (.let_ "found" (.ite (.bin .lt (.var "n") (.var "count")) (.concat (.field (.var "loop1__state") "found__loop1") (.array [.record [("first", .field (.var "loop1__state") "next__loop1"), ("last", .var "last")]])) (.field (.var "loop1__state") "found__loop1")) (.record [("next__loop1", .call "addDays" [.var "last", .int 1]), ("found__loop1", .var "found")])))) (.let_ "next" (.field (.var "loop1__state") "next__loop1") (.let_ "found" (.field (.var "loop1__state") "found__loop1") (.var "found")))))

def isWorkday__ast : FunDecl where
  name := "isWorkday"
  params := ["day", "holidays"]
  body := .let_ "weekday" (.call "weekdayOf" [.var "day"]) (.and (.and (.bin .ne (.var "weekday") (.int 6)) (.bin .ne (.var "weekday") (.int 0))) (.not (.any (.var "holidays") "includes__item" (.bin .eq (.var "includes__item") (.var "day")))))

def workdays__ast : FunDecl where
  name := "workdays"
  params := ["params", "holidays"]
  body := .let_ "first" (.field (.var "params") "first") (.let_ "last" (.field (.var "params") "last") (.let_ "days" (.bin .min (.bin .add (.bin .sub (.var "last") (.var "first")) (.int 1)) (.int 366)) (.length (.filter (.range (.int 0) (.var "days")) "n" (.call "isWorkday" [.call "addDays" [.var "first", .var "n"], .var "holidays"])))))

def payment__ast : FunDecl where
  name := "payment"
  params := ["contract", "start", "period"]
  body := .record [("period", .var "period"), ("amount", .ite (.bin .eq (.field (.var "period") "first") (.var "start")) (.call "firstPayment" [.var "contract"]) (.call "perPeriod" [.var "contract"]))]

def payments__ast : FunDecl where
  name := "payments"
  params := ["contract", "start", "count"]
  body := .filter (.map (.call "periods" [.var "start", .field (.var "contract") "frequency", .var "count"]) "period" (.call "payment" [.var "contract", .var "start", .var "period"])) "item__fields" (.let_ "amount" (.field (.var "item__fields") "amount") (.bin .ge (.var "amount") (.int 100)))

def yearsWorked__ast : FunDecl where
  name := "yearsWorked"
  params := ["hired", "today"]
  body := .let_ "years" (.bin .sub (.field (.call "dateOf" [.var "today"]) "year") (.field (.call "dateOf" [.var "hired"]) "year")) (.ite (.bin .gt (.call "addYears" [.var "hired", .var "years"]) (.var "today")) (.bin .sub (.var "years") (.int 1)) (.var "years"))

def firstOfYear__ast : FunDecl where
  name := "firstOfYear"
  params := ["year"]
  body := .call "dayOf" [.var "year", .int 1, .int 1]

def table : Table := Acceptance.PayRules.table ++ (Zodac.Calendar.table ++ [periodEnd__ast, periods__ast, isWorkday__ast, workdays__ast, payment__ast, payments__ast, yearsWorked__ast, firstOfYear__ast])

end Acceptance.PayPeriods
