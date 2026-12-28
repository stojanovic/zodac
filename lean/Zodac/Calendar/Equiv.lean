-- Generated from Zodac/Calendar.ast.json by `lake exe translate`. Do not edit.
import Zodac.Calendar

namespace Zodac.Calendar

open Semantics

theorem isLeapYear__limit (year : Int) :
    limit table "isLeapYear" [encode year] = .ok (encode (isLeapYear year)) := by
  translation_call isLeapYear__ast [isLeapYear__ast, isLeapYear]

theorem isLeapYear__correct (year : Int) :
    Returns table "isLeapYear" [encode year] (encode (isLeapYear year)) :=
  limit_ok.mp (isLeapYear__limit year)

theorem daysInMonth__limit (year : Int) (month : Int) :
    limit table "daysInMonth" [encode year, encode month] = .ok (encode (daysInMonth year month)) := by
  translation_call daysInMonth__ast [daysInMonth__ast, daysInMonth, isLeapYear__limit]

theorem daysInMonth__correct (year : Int) (month : Int) :
    Returns table "daysInMonth" [encode year, encode month] (encode (daysInMonth year month)) :=
  limit_ok.mp (daysInMonth__limit year month)

theorem calendarDay__limit (date : CalendarDate) :
    limit table "calendarDay" [encode date] = .ok (encode (calendarDay date)) := by
  translation_call calendarDay__ast [calendarDay__ast, calendarDay]

theorem calendarDay__correct (date : CalendarDate) :
    Returns table "calendarDay" [encode date] (encode (calendarDay date)) :=
  limit_ok.mp (calendarDay__limit date)

theorem dayOf__limit (year : Int) (month : Int) (day : Int) :
    limit table "dayOf" [encode year, encode month, encode day] = .ok (encode (dayOf year month day)) := by
  translation_call dayOf__ast [dayOf__ast, dayOf, daysInMonth__limit, calendarDay__limit]

theorem dayOf__correct (year : Int) (month : Int) (day : Int) :
    Returns table "dayOf" [encode year, encode month, encode day] (encode (dayOf year month day)) :=
  limit_ok.mp (dayOf__limit year month day)

theorem dateOf__limit (day : Day) :
    limit table "dateOf" [encode day] = .ok (encode (dateOf day)) := by
  translation_call dateOf__ast [dateOf__ast, dateOf]

theorem dateOf__correct (day : Day) :
    Returns table "dateOf" [encode day] (encode (dateOf day)) :=
  limit_ok.mp (dateOf__limit day)

theorem weekdayOf__limit (day : Day) :
    limit table "weekdayOf" [encode day] = .ok (encode (weekdayOf day)) := by
  translation_call weekdayOf__ast [weekdayOf__ast, weekdayOf]

theorem weekdayOf__correct (day : Day) :
    Returns table "weekdayOf" [encode day] (encode (weekdayOf day)) :=
  limit_ok.mp (weekdayOf__limit day)

theorem addDays__limit (day : Day) (days : Int) :
    limit table "addDays" [encode day, encode days] = .ok (encode (addDays day days)) := by
  translation_call addDays__ast [addDays__ast, addDays]

theorem addDays__correct (day : Day) (days : Int) :
    Returns table "addDays" [encode day, encode days] (encode (addDays day days)) :=
  limit_ok.mp (addDays__limit day days)

theorem startOfMonth__limit (day : Day) :
    limit table "startOfMonth" [encode day] = .ok (encode (startOfMonth day)) := by
  translation_call startOfMonth__ast [startOfMonth__ast, startOfMonth, dateOf__limit]

theorem startOfMonth__correct (day : Day) :
    Returns table "startOfMonth" [encode day] (encode (startOfMonth day)) :=
  limit_ok.mp (startOfMonth__limit day)

theorem endOfMonth__limit (day : Day) :
    limit table "endOfMonth" [encode day] = .ok (encode (endOfMonth day)) := by
  translation_call endOfMonth__ast [endOfMonth__ast, endOfMonth, dateOf__limit, daysInMonth__limit]

theorem endOfMonth__correct (day : Day) :
    Returns table "endOfMonth" [encode day] (encode (endOfMonth day)) :=
  limit_ok.mp (endOfMonth__limit day)

theorem addMonths__limit (day : Day) (months : Int) :
    limit table "addMonths" [encode day, encode months] = .ok (encode (addMonths day months)) := by
  translation_call addMonths__ast [addMonths__ast, addMonths, dateOf__limit, daysInMonth__limit, calendarDay__limit]

theorem addMonths__correct (day : Day) (months : Int) :
    Returns table "addMonths" [encode day, encode months] (encode (addMonths day months)) :=
  limit_ok.mp (addMonths__limit day months)

theorem monthsBetween__limit (first : Day) (last : Day) :
    limit table "monthsBetween" [encode first, encode last] = .ok (encode (monthsBetween first last)) := by
  translation_call monthsBetween__ast [monthsBetween__ast, monthsBetween, dateOf__limit]

theorem monthsBetween__correct (first : Day) (last : Day) :
    Returns table "monthsBetween" [encode first, encode last] (encode (monthsBetween first last)) :=
  limit_ok.mp (monthsBetween__limit first last)

theorem dayInMonth__limit (day : Day) (n : Int) :
    limit table "dayInMonth" [encode day, encode n] = .ok (encode (dayInMonth day n)) := by
  translation_call dayInMonth__ast [dayInMonth__ast, dayInMonth, dateOf__limit, daysInMonth__limit]

theorem dayInMonth__correct (day : Day) (n : Int) :
    Returns table "dayInMonth" [encode day, encode n] (encode (dayInMonth day n)) :=
  limit_ok.mp (dayInMonth__limit day n)

theorem addYears__limit (day : Day) (years : Int) :
    limit table "addYears" [encode day, encode years] = .ok (encode (addYears day years)) := by
  translation_call addYears__ast [addYears__ast, addYears, addMonths__limit]

theorem addYears__correct (day : Day) (years : Int) :
    Returns table "addYears" [encode day, encode years] (encode (addYears day years)) :=
  limit_ok.mp (addYears__limit day years)

end Zodac.Calendar
