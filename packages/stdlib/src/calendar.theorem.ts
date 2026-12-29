import type { Brand } from '@zodacjs/stdlib'

/** A date without a time or a time zone: the number of days since 1 January 1970. */
export type Day = Brand<bigint, 'Day'>

/** `month` is 1 for January to 12. */
export type CalendarDate = { readonly year: bigint; readonly month: bigint; readonly day: bigint }

export function isLeapYear(year: bigint): boolean {
  return (year % 4n === 0n && year % 100n !== 0n) || year % 400n === 0n
}

export function daysInMonth(year: bigint, month: bigint): bigint {
  if (month === 2n) return isLeapYear(year) ? 29n : 28n
  return month === 4n || month === 6n || month === 9n || month === 11n ? 30n : 31n
}

/** Counts from 1 March, so that a leap day ends its year, in eras of 400 years, which all have 146,097 days. */
export function calendarDay(date: CalendarDate): bigint {
  const year = date.month <= 2n ? date.year - 1n : date.year
  const era = (year >= 0n ? year : year - 399n) / 400n
  const yearOfEra = year - era * 400n
  const monthFromMarch = date.month > 2n ? date.month - 3n : date.month + 9n
  const dayOfYear = (153n * monthFromMarch + 2n) / 5n + date.day - 1n
  return era * 146097n + yearOfEra * 365n + yearOfEra / 4n - yearOfEra / 100n + dayOfYear - 719468n
}

/** The day with this date, or null when there is none, as for 30 February. */
export function dayOf(year: bigint, month: bigint, day: bigint): Day | null {
  if (month < 1n || month > 12n || day < 1n || day > daysInMonth(year, month)) return null
  return calendarDay({ year, month, day }) as Day
}

export function dateOf(day: Day): CalendarDate {
  const sinceMarch = day + 719468n
  const era = (sinceMarch >= 0n ? sinceMarch : sinceMarch - 146096n) / 146097n
  const dayOfEra = sinceMarch - era * 146097n
  const yearOfEra = (dayOfEra - dayOfEra / 1460n + dayOfEra / 36524n - dayOfEra / 146096n) / 365n
  const dayOfYear = dayOfEra - (365n * yearOfEra + yearOfEra / 4n - yearOfEra / 100n)
  const monthFromMarch = (5n * dayOfYear + 2n) / 153n
  const month = monthFromMarch < 10n ? monthFromMarch + 3n : monthFromMarch - 9n
  const year = yearOfEra + era * 400n
  return { year: month <= 2n ? year + 1n : year, month, day: dayOfYear - (153n * monthFromMarch + 2n) / 5n + 1n }
}

/** 0 for Sunday to 6 for Saturday, as `getUTCDay` has it. */
export function weekdayOf(day: Day): bigint {
  const rest = (day + 4n) % 7n
  return rest < 0n ? rest + 7n : rest
}

export function addDays(day: Day, days: bigint): Day {
  return (day + days) as Day
}

export function startOfMonth(day: Day): Day {
  return (day - dateOf(day).day + 1n) as Day
}

export function endOfMonth(day: Day): Day {
  const date = dateOf(day)
  return (day - date.day + daysInMonth(date.year, date.month)) as Day
}

/** The same day of a later month, or of an earlier one when `months` is negative. A shorter month gives its last day. */
export function addMonths(day: Day, months: bigint): Day {
  const date = dateOf(day)
  const total = date.year * 12n + date.month - 1n + months
  const year = (total >= 0n ? total : total - 11n) / 12n
  const month = total - year * 12n + 1n
  const last = daysInMonth(year, month)
  return calendarDay({ year, month, day: date.day < last ? date.day : last }) as Day
}

/** How many months later the month of `last` is, whatever the days: 1 from 31 January to 1 February, and 0 within a month. */
export function monthsBetween(first: Day, last: Day): bigint {
  const start = dateOf(first)
  const stop = dateOf(last)
  return stop.year * 12n + stop.month - (start.year * 12n + start.month)
}

/** The `n`th day of the month of `day`. The last day when the month is shorter, and the first when `n` is below 1. */
export function dayInMonth(day: Day, n: bigint): Day {
  const date = dateOf(day)
  const last = daysInMonth(date.year, date.month)
  return (day - date.day + (n < 1n ? 1n : n < last ? n : last)) as Day
}

/** The same date in another year. 29 February becomes 28 February in a year without one. */
export function addYears(day: Day, years: bigint): Day {
  return addMonths(day, years * 12n)
}
