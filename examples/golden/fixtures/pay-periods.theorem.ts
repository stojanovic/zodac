import { addDays, addMonths, addYears, dateOf, type Day, dayOf, endOfMonth, length, min, range, startOfMonth, weekdayOf } from '@zodacjs/stdlib'
import { type Contract, firstPayment, type Frequency, LEAST_PAYMENT, perPeriod } from './pay-rules.theorem.ts'

/** Both days belong to the period. */
export type Period = { readonly first: Day; readonly last: Day }
export type Payment = { readonly period: Period; readonly amount: bigint }

const SUNDAY = 0n
const SATURDAY = 6n
const MOST_PERIODS = 60n

export function periodEnd(first: Day, frequency: Frequency): Day {
  switch (frequency) {
    case 'weekly':
      return addDays(first, 6n)
    case 'bi-weekly':
      return addDays(first, 13n)
    case 'half-monthly':
      return dateOf(first).day < 16n ? addDays(startOfMonth(first), 14n) : endOfMonth(first)
    case 'monthly':
      return addDays(addMonths(first, 1n), -1n)
  }
}

export function periods(start: Day, frequency: Frequency, count: bigint): readonly Period[] {
  let next = start
  let found: readonly Period[] = []
  for (const n of range(0n, min(count, MOST_PERIODS))) {
    const last = periodEnd(next, frequency)
    found = n < count ? [...found, { first: next, last }] : found
    next = addDays(last, 1n)
  }
  return found
}

export function isWorkday(day: Day, holidays: readonly Day[]): boolean {
  const weekday = weekdayOf(day)
  return weekday !== SATURDAY && weekday !== SUNDAY && !holidays.includes(day)
}

export function workdays({ first, last }: Period, holidays: readonly Day[]): bigint {
  const days = min(last - first + 1n, 366n)
  return length(range(0n, days).filter((n) => isWorkday(addDays(first, n), holidays)))
}

export function payment(contract: Contract, start: Day, period: Period): Payment {
  return { period, amount: period.first === start ? firstPayment(contract) : perPeriod(contract) }
}

export function payments(contract: Contract, start: Day, count: bigint): readonly Payment[] {
  return periods(start, contract.frequency, count)
    .map((period) => payment(contract, start, period))
    .filter(({ amount }) => amount >= LEAST_PAYMENT)
}

/** The whole years someone has worked on a day. */
export function yearsWorked(hired: Day, today: Day): bigint {
  const years = dateOf(today).year - dateOf(hired).year
  return addYears(hired, years) > today ? years - 1n : years
}

export function firstOfYear(year: bigint): Day | null {
  return dayOf(year, 1n, 1n)
}
