// For the code around a theorem file. Nothing here is proven, and a theorem file cannot import it.
import { type Day, dateOf, dayOf } from './index.ts'

const MS_PER_DAY = 86_400_000

/** The day `2026-12-28` stands for. Null for text of another form, and for a date that does not exist. */
export function dayFromText(text: string): Day | null {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text) ?? []
  return year === undefined || month === undefined || day === undefined ? null : dayOf(BigInt(year), BigInt(month), BigInt(day))
}

/** `2026-12-28`. A year outside 0 to 9999 does not fit that form, and is a RangeError. */
export function textFromDay(day: Day): string {
  const { year, month, day: dayOfMonth } = dateOf(day)
  if (year < 0n || year > 9999n) throw new RangeError(`the year ${year} has no form of four digits`)
  return [String(year).padStart(4, '0'), String(month).padStart(2, '0'), String(dayOfMonth).padStart(2, '0')].join('-')
}

/** The day it is at that moment in a time zone, such as `Europe/Belgrade`. The same moment can be two different days in two zones. */
export function dayFromDate(date: Date, timeZone: string): Day {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    era: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find((each) => each.type === type)?.value ?? ''
  const year = part('era').startsWith('B') ? 1n - BigInt(part('year')) : BigInt(part('year'))
  const day = dayOf(year, BigInt(part('month')), BigInt(part('day')))
  if (day === null) throw new RangeError(`${date.toISOString()} has no date in ${timeZone}`)
  return day
}

/** Midnight in UTC at the start of the day. */
export function dateFromDay(day: Day): Date {
  const date = new Date(Number(day) * MS_PER_DAY)
  if (Number.isNaN(date.getTime())) throw new RangeError(`the day ${day} is outside what a Date can hold`)
  return date
}
