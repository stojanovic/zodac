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

// Making a formatter takes far longer than using it.
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterOf(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone)
  if (known !== undefined) return known
  const made = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    era: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  })
  formatters.set(timeZone, made)
  return made
}

/** What the clocks of a time zone show at a moment: the day, and the seconds since its midnight. */
function clockAt(date: Date, timeZone: string): { readonly day: Day; readonly seconds: number } {
  const parts = formatterOf(timeZone).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find((each) => each.type === type)?.value ?? ''
  const year = part('era').startsWith('B') ? 1n - BigInt(part('year')) : BigInt(part('year'))
  const day = dayOf(year, BigInt(part('month')), BigInt(part('day')))
  if (day === null) throw new RangeError(`${date.toISOString()} has no date in ${timeZone}`)
  return { day, seconds: Number(part('hour')) * 3600 + Number(part('minute')) * 60 + Number(part('second')) }
}

/** The day it is at that moment in a time zone, such as `Europe/Belgrade`. The same moment can be two different days in two zones. */
export function dayFromDate(date: Date, timeZone: string): Day {
  return clockAt(date, timeZone).day
}

/**
 * The first moment of the day in a time zone. That is midnight, or where the clocks skip midnight, the first moment after it. The
 * last moment of a day is a millisecond before the start of the next one.
 */
export function startOfDay(day: Day, timeZone: string): Date {
  const midnightInUtc = dateFromDay(day).getTime()
  const aheadBy = (moment: number): number => {
    const clock = clockAt(new Date(moment), timeZone)
    return Number(clock.day) * MS_PER_DAY + clock.seconds * 1000 - moment
  }
  // Midnight by the clocks of the day before, and by those of the day after. They differ where the clocks change in between.
  const guesses = [midnightInUtc - MS_PER_DAY, midnightInUtc + MS_PER_DAY].map((near) => midnightInUtc - aheadBy(near))
  const [first, last] = [Math.min(...guesses), Math.max(...guesses)]
  for (const guess of [first, last]) {
    const clock = clockAt(new Date(guess), timeZone)
    if (clock.day === day && clock.seconds === 0) return new Date(guess)
  }
  let [before, after] = [first, last]
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2)
    if (clockAt(new Date(middle), timeZone).day < day) before = middle
    else after = middle
  }
  return new Date(after)
}

/** Midnight in UTC at the start of the day. */
export function dateFromDay(day: Day): Date {
  const date = new Date(Number(day) * MS_PER_DAY)
  if (Number.isNaN(date.getTime())) throw new RangeError(`the day ${day} is outside what a Date can hold`)
  return date
}
