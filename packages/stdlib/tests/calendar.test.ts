import { expect, test } from 'vitest'
import {
  addDays,
  addMonths,
  addYears,
  dateOf,
  type Day,
  dayInMonth,
  dayOf,
  daysInMonth,
  endOfMonth,
  isLeapYear,
  monthsBetween,
  startOfMonth,
  weekdayOf,
} from '../src/index.ts'

const MS_PER_DAY = 86_400_000

/** The day number of a date by JavaScript's own calendar. A month or a day out of range moves on, as in `new Date`. */
function utc(year: number, month: number, day: number): number {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  return date.getTime() / MS_PER_DAY
}

const at = (year: number, month: number, day: number) => BigInt(utc(year, month, day)) as Day

test('every ninth day of the years 1 to 9999 has the date, the weekday and the month JavaScript gives it', () => {
  const wrong: string[] = []
  for (let n = utc(1, 1, 1); n <= utc(9999, 12, 31); n += 9) {
    const date = new Date(n * MS_PER_DAY)
    const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()]
    const found = dateOf(BigInt(n) as Day)
    const isRight =
      found.year === BigInt(year) &&
      found.month === BigInt(month) &&
      found.day === BigInt(day) &&
      dayOf(found.year, found.month, found.day) === BigInt(n) &&
      weekdayOf(BigInt(n) as Day) === BigInt(date.getUTCDay()) &&
      endOfMonth(BigInt(n) as Day) === at(year, month + 1, 0) &&
      startOfMonth(BigInt(n) as Day) === at(year, month, 1)
    if (!isRight) wrong.push(date.toISOString())
  }
  expect(wrong).toEqual([])
})

test('only a date that exists has a day', () => {
  const exists = (year: bigint, month: bigint, day: bigint) => dayOf(year, month, day) !== null
  expect([exists(2026n, 2n, 28n), exists(2028n, 2n, 29n), exists(2000n, 2n, 29n)]).toEqual([true, true, true])
  expect([exists(2026n, 2n, 29n), exists(1900n, 2n, 29n), exists(2026n, 4n, 31n)]).toEqual([false, false, false])
  expect([exists(2026n, 0n, 1n), exists(2026n, 13n, 1n), exists(2026n, 1n, 0n)]).toEqual([false, false, false])
})

test.each([
  [at(2026, 1, 31), 1n, at(2026, 2, 28)],
  [at(2028, 1, 31), 1n, at(2028, 2, 29)],
  [at(2026, 3, 31), -1n, at(2026, 2, 28)],
  [at(2026, 12, 15), 1n, at(2027, 1, 15)],
  [at(2026, 1, 15), -13n, at(2024, 12, 15)],
  [at(1, 1, 31), -11n, at(0, 2, 29)],
])('day %s plus %s months is day %s', (day, months, expected) => {
  expect(addMonths(day, months)).toBe(expected)
})

test('the nth day of a month stops at both ends of the month', () => {
  const day = at(2026, 2, 10)
  const found = [-5n, 1n, 15n, 28n, 31n].map((n) => dayInMonth(day, n))
  expect(found).toEqual([at(2026, 2, 1), at(2026, 2, 1), at(2026, 2, 15), at(2026, 2, 28), at(2026, 2, 28)])
})

test('months between two days count the months and not the days', () => {
  expect(monthsBetween(at(2026, 1, 31), at(2026, 2, 1))).toBe(1n)
  expect(monthsBetween(at(2026, 1, 1), at(2026, 1, 31))).toBe(0n)
  expect(monthsBetween(at(2026, 3, 1), at(2025, 12, 31))).toBe(-3n)
})

test('29 February plus a year is 28 February, and four years later it is itself again', () => {
  expect(addYears(at(2028, 2, 29), 1n)).toBe(at(2029, 2, 28))
  expect(addYears(at(2028, 2, 29), 4n)).toBe(at(2032, 2, 29))
})

test('the day count starts on Thursday, 1 January 1970', () => {
  expect(dayOf(1970n, 1n, 1n)).toBe(0n)
  expect(weekdayOf(0n as Day)).toBe(4n)
  expect(weekdayOf(addDays(0n as Day, -5n))).toBe(6n)
  expect(daysInMonth(2100n, 2n)).toBe(28n)
  expect([isLeapYear(2100n), isLeapYear(2400n), isLeapYear(-4n)]).toEqual([false, true, true])
})
