-- Generated from Zodac/Calendar.ast.json by `lake exe translate`. Do not edit.
import Semantics

namespace Zodac.Calendar

open Semantics

abbrev Day := Int

structure CalendarDate where
  year : Int
  month : Int
  day : Int
  deriving DecidableEq

instance : Encode CalendarDate := ⟨fun r => .record [("year", encode r.year), ("month", encode r.month), ("day", encode r.day)]⟩

@[translation_simp ←] theorem CalendarDate.encode__mk (year : Int) (month : Int) (day : Int) :
    encode (CalendarDate.mk year month day) = .record [("year", encode year), ("month", encode month), ("day", encode day)] := rfl

@[translation_simp] theorem CalendarDate.field__year (r : CalendarDate) : getField (encode r) "year" = .ok (encode r.year) := rfl

@[translation_simp] theorem CalendarDate.field__month (r : CalendarDate) : getField (encode r) "month" = .ok (encode r.month) := rfl

@[translation_simp] theorem CalendarDate.field__day (r : CalendarDate) : getField (encode r) "day" = .ok (encode r.day) := rfl

@[translation_def] def isLeapYear (year : Int) : Bool :=
  (((year.tmod 4) = 0) && ((year.tmod 100) ≠ 0)) || ((year.tmod 400) = 0)

@[translation_def] def daysInMonth (year : Int) (month : Int) : Int :=
  if month = 2 then
    if isLeapYear year then
      29
    else
      28
  else if (((month = 4) || (month = 6)) || (month = 9)) || (month = 11) then
    30
  else
    31

@[translation_def] def calendarDay (date : CalendarDate) : Int :=
  let year : Int := (if date.month ≤ 2 then date.year - 1 else date.year)
  let era : Int := ((if year ≥ 0 then year else year - 399)).tdiv 400
  let yearOfEra : Int := year - (era * 400)
  let monthFromMarch : Int := (if date.month > 2 then date.month - 3 else date.month + 9)
  let dayOfYear : Int := (((153 * monthFromMarch) + 2).tdiv 5) + date.day - 1
  (era * 146097) + (yearOfEra * 365) + (yearOfEra.tdiv 4) - (yearOfEra.tdiv 100) + dayOfYear - 719468

@[translation_def] def dayOf (year : Int) (month : Int) (day : Int) : Option Day :=
  if (((month < 1) || (month > 12)) || (day < 1)) || (day > (daysInMonth year month)) then
    none
  else
    some (calendarDay { year := year, month := month, day := day })

@[translation_def] def dateOf (day : Day) : CalendarDate :=
  let sinceMarch : Int := day + 719468
  let era : Int := ((if sinceMarch ≥ 0 then sinceMarch else sinceMarch - 146096)).tdiv 146097
  let dayOfEra : Int := sinceMarch - (era * 146097)
  let yearOfEra : Int := (dayOfEra - (dayOfEra.tdiv 1460) + (dayOfEra.tdiv 36524) - (dayOfEra.tdiv 146096)).tdiv 365
  let dayOfYear : Int := dayOfEra - ((365 * yearOfEra) + (yearOfEra.tdiv 4) - (yearOfEra.tdiv 100))
  let monthFromMarch : Int := ((5 * dayOfYear) + 2).tdiv 153
  let month : Int := (if monthFromMarch < 10 then monthFromMarch + 3 else monthFromMarch - 9)
  let year : Int := yearOfEra + (era * 400)
  { year := (if month ≤ 2 then year + 1 else year), month := month, day := dayOfYear - (((153 * monthFromMarch) + 2).tdiv 5) + 1 }

@[translation_def] def weekdayOf (day : Day) : Int :=
  let rest : Int := (day + 4).tmod 7
  if rest < 0 then
    rest + 7
  else
    rest

@[translation_def] def addDays (day : Day) (days : Int) : Day :=
  day + days

@[translation_def] def startOfMonth (day : Day) : Day :=
  day - (dateOf day).day + 1

@[translation_def] def endOfMonth (day : Day) : Day :=
  let date : CalendarDate := dateOf day
  day - date.day + (daysInMonth date.year date.month)

@[translation_def] def addMonths (day : Day) (months : Int) : Day :=
  let date : CalendarDate := dateOf day
  let total : Int := (date.year * 12) + date.month - 1 + months
  let year : Int := ((if total ≥ 0 then total else total - 11)).tdiv 12
  let month : Int := total - (year * 12) + 1
  let last : Int := daysInMonth year month
  calendarDay { year := year, month := month, day := (if date.day < last then date.day else last) }

@[translation_def] def monthsBetween (first : Day) (last : Day) : Int :=
  let start : CalendarDate := dateOf first
  let stop : CalendarDate := dateOf last
  (stop.year * 12) + stop.month - ((start.year * 12) + start.month)

@[translation_def] def dayInMonth (day : Day) (n : Int) : Day :=
  let date : CalendarDate := dateOf day
  let last : Int := daysInMonth date.year date.month
  day - date.day + (if n < 1 then 1 else (if n < last then n else last))

@[translation_def] def addYears (day : Day) (years : Int) : Day :=
  addMonths day (years * 12)

def isLeapYear__ast : FunDecl where
  name := "isLeapYear"
  params := ["year"]
  body := .or (.and (.bin .eq (.bin .mod (.var "year") (.int 4)) (.int 0)) (.bin .ne (.bin .mod (.var "year") (.int 100)) (.int 0))) (.bin .eq (.bin .mod (.var "year") (.int 400)) (.int 0))

def daysInMonth__ast : FunDecl where
  name := "daysInMonth"
  params := ["year", "month"]
  body := .ite (.bin .eq (.var "month") (.int 2)) (.ite (.call "isLeapYear" [.var "year"]) (.int 29) (.int 28)) (.ite (.or (.or (.or (.bin .eq (.var "month") (.int 4)) (.bin .eq (.var "month") (.int 6))) (.bin .eq (.var "month") (.int 9))) (.bin .eq (.var "month") (.int 11))) (.int 30) (.int 31))

def calendarDay__ast : FunDecl where
  name := "calendarDay"
  params := ["date"]
  body := .let_ "year" (.ite (.bin .le (.field (.var "date") "month") (.int 2)) (.bin .sub (.field (.var "date") "year") (.int 1)) (.field (.var "date") "year")) (.let_ "era" (.bin .div (.ite (.bin .ge (.var "year") (.int 0)) (.var "year") (.bin .sub (.var "year") (.int 399))) (.int 400)) (.let_ "yearOfEra" (.bin .sub (.var "year") (.bin .mul (.var "era") (.int 400))) (.let_ "monthFromMarch" (.ite (.bin .gt (.field (.var "date") "month") (.int 2)) (.bin .sub (.field (.var "date") "month") (.int 3)) (.bin .add (.field (.var "date") "month") (.int 9))) (.let_ "dayOfYear" (.bin .sub (.bin .add (.bin .div (.bin .add (.bin .mul (.int 153) (.var "monthFromMarch")) (.int 2)) (.int 5)) (.field (.var "date") "day")) (.int 1)) (.bin .sub (.bin .add (.bin .sub (.bin .add (.bin .add (.bin .mul (.var "era") (.int 146097)) (.bin .mul (.var "yearOfEra") (.int 365))) (.bin .div (.var "yearOfEra") (.int 4))) (.bin .div (.var "yearOfEra") (.int 100))) (.var "dayOfYear")) (.int 719468))))))

def dayOf__ast : FunDecl where
  name := "dayOf"
  params := ["year", "month", "day"]
  body := .ite (.or (.or (.or (.bin .lt (.var "month") (.int 1)) (.bin .gt (.var "month") (.int 12))) (.bin .lt (.var "day") (.int 1))) (.bin .gt (.var "day") (.call "daysInMonth" [.var "year", .var "month"]))) (.null) (.call "calendarDay" [.record [("year", .var "year"), ("month", .var "month"), ("day", .var "day")]])

def dateOf__ast : FunDecl where
  name := "dateOf"
  params := ["day"]
  body := .let_ "sinceMarch" (.bin .add (.var "day") (.int 719468)) (.let_ "era" (.bin .div (.ite (.bin .ge (.var "sinceMarch") (.int 0)) (.var "sinceMarch") (.bin .sub (.var "sinceMarch") (.int 146096))) (.int 146097)) (.let_ "dayOfEra" (.bin .sub (.var "sinceMarch") (.bin .mul (.var "era") (.int 146097))) (.let_ "yearOfEra" (.bin .div (.bin .sub (.bin .add (.bin .sub (.var "dayOfEra") (.bin .div (.var "dayOfEra") (.int 1460))) (.bin .div (.var "dayOfEra") (.int 36524))) (.bin .div (.var "dayOfEra") (.int 146096))) (.int 365)) (.let_ "dayOfYear" (.bin .sub (.var "dayOfEra") (.bin .sub (.bin .add (.bin .mul (.int 365) (.var "yearOfEra")) (.bin .div (.var "yearOfEra") (.int 4))) (.bin .div (.var "yearOfEra") (.int 100)))) (.let_ "monthFromMarch" (.bin .div (.bin .add (.bin .mul (.int 5) (.var "dayOfYear")) (.int 2)) (.int 153)) (.let_ "month" (.ite (.bin .lt (.var "monthFromMarch") (.int 10)) (.bin .add (.var "monthFromMarch") (.int 3)) (.bin .sub (.var "monthFromMarch") (.int 9))) (.let_ "year" (.bin .add (.var "yearOfEra") (.bin .mul (.var "era") (.int 400))) (.record [("year", .ite (.bin .le (.var "month") (.int 2)) (.bin .add (.var "year") (.int 1)) (.var "year")), ("month", .var "month"), ("day", .bin .add (.bin .sub (.var "dayOfYear") (.bin .div (.bin .add (.bin .mul (.int 153) (.var "monthFromMarch")) (.int 2)) (.int 5))) (.int 1))]))))))))

def weekdayOf__ast : FunDecl where
  name := "weekdayOf"
  params := ["day"]
  body := .let_ "rest" (.bin .mod (.bin .add (.var "day") (.int 4)) (.int 7)) (.ite (.bin .lt (.var "rest") (.int 0)) (.bin .add (.var "rest") (.int 7)) (.var "rest"))

def addDays__ast : FunDecl where
  name := "addDays"
  params := ["day", "days"]
  body := .bin .add (.var "day") (.var "days")

def startOfMonth__ast : FunDecl where
  name := "startOfMonth"
  params := ["day"]
  body := .bin .add (.bin .sub (.var "day") (.field (.call "dateOf" [.var "day"]) "day")) (.int 1)

def endOfMonth__ast : FunDecl where
  name := "endOfMonth"
  params := ["day"]
  body := .let_ "date" (.call "dateOf" [.var "day"]) (.bin .add (.bin .sub (.var "day") (.field (.var "date") "day")) (.call "daysInMonth" [.field (.var "date") "year", .field (.var "date") "month"]))

def addMonths__ast : FunDecl where
  name := "addMonths"
  params := ["day", "months"]
  body := .let_ "date" (.call "dateOf" [.var "day"]) (.let_ "total" (.bin .add (.bin .sub (.bin .add (.bin .mul (.field (.var "date") "year") (.int 12)) (.field (.var "date") "month")) (.int 1)) (.var "months")) (.let_ "year" (.bin .div (.ite (.bin .ge (.var "total") (.int 0)) (.var "total") (.bin .sub (.var "total") (.int 11))) (.int 12)) (.let_ "month" (.bin .add (.bin .sub (.var "total") (.bin .mul (.var "year") (.int 12))) (.int 1)) (.let_ "last" (.call "daysInMonth" [.var "year", .var "month"]) (.call "calendarDay" [.record [("year", .var "year"), ("month", .var "month"), ("day", .ite (.bin .lt (.field (.var "date") "day") (.var "last")) (.field (.var "date") "day") (.var "last"))]])))))

def monthsBetween__ast : FunDecl where
  name := "monthsBetween"
  params := ["first", "last"]
  body := .let_ "start" (.call "dateOf" [.var "first"]) (.let_ "stop" (.call "dateOf" [.var "last"]) (.bin .sub (.bin .add (.bin .mul (.field (.var "stop") "year") (.int 12)) (.field (.var "stop") "month")) (.bin .add (.bin .mul (.field (.var "start") "year") (.int 12)) (.field (.var "start") "month"))))

def dayInMonth__ast : FunDecl where
  name := "dayInMonth"
  params := ["day", "n"]
  body := .let_ "date" (.call "dateOf" [.var "day"]) (.let_ "last" (.call "daysInMonth" [.field (.var "date") "year", .field (.var "date") "month"]) (.bin .add (.bin .sub (.var "day") (.field (.var "date") "day")) (.ite (.bin .lt (.var "n") (.int 1)) (.int 1) (.ite (.bin .lt (.var "n") (.var "last")) (.var "n") (.var "last")))))

def addYears__ast : FunDecl where
  name := "addYears"
  params := ["day", "years"]
  body := .call "addMonths" [.var "day", .bin .mul (.var "years") (.int 12)]

/-- Every function of this module. -/
def table : Table := [isLeapYear__ast, daysInMonth__ast, calendarDay__ast, dayOf__ast, dateOf__ast, weekdayOf__ast, addDays__ast, startOfMonth__ast, endOfMonth__ast, addMonths__ast, monthsBetween__ast, dayInMonth__ast, addYears__ast]

end Zodac.Calendar
