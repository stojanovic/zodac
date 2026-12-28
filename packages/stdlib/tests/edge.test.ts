import { expect, test } from 'vitest'
import { dateFromDay, dayFromDate, dayFromText, startOfDay, textFromDay } from '../src/edge.ts'
import { addDays, type Day, dayOf } from '../src/index.ts'

test('text and day lead to each other', () => {
  for (const text of ['1970-01-01', '2026-12-28', '2028-02-29', '0001-01-01', '9999-12-31', '0000-02-29']) {
    const day = dayFromText(text)
    expect(day === null ? null : textFromDay(day)).toBe(text)
  }
  expect(dayFromText('1970-01-02')).toBe(1n)
})

test.each(['2026-02-29', '2026-13-01', '2026-1-1', '28.12.2026', '2026-12-28T00:00:00Z', ' 2026-12-28', ''])('%j is no day', (text) => {
  expect(dayFromText(text)).toBeNull()
})

test('a year that does not fit four digits has no text', () => {
  expect(() => textFromDay(dayOf(10_000n, 1n, 1n) as Day)).toThrow('the year 10000')
  expect(() => textFromDay(dayOf(-1n, 1n, 1n) as Day)).toThrow(RangeError)
})

test.each([
  ['2026-02-01T04:30:00Z', 'America/New_York', '2026-01-31'],
  ['2026-02-01T04:30:00Z', 'UTC', '2026-02-01'],
  ['2026-01-31T23:30:00Z', 'Europe/Belgrade', '2026-02-01'],
  ['2026-12-31T10:00:00Z', 'Pacific/Kiritimati', '2027-01-01'],
  // The hour that a change of the clock skips or repeats does not change the day.
  ['2026-03-29T01:00:00Z', 'Europe/Belgrade', '2026-03-29'],
  ['0044-03-15T12:00:00Z', 'UTC', '0044-03-15'],
])('%s in %s is %s', (moment, timeZone, expected) => {
  expect(textFromDay(dayFromDate(new Date(moment), timeZone))).toBe(expected)
})

test('a day before the year 1 keeps its year, and midnight in UTC leads back to the day', () => {
  const day = dayOf(-43n, 3n, 15n) as Day
  expect(dayFromDate(dateFromDay(day), 'UTC')).toBe(day)
  expect(dateFromDay(dayOf(2026n, 12n, 28n) as Day).toISOString()).toBe('2026-12-28T00:00:00.000Z')
})

test.each([
  ['2026-02-01', 'America/New_York', '2026-02-01T05:00:00.000Z'],
  ['2026-03-29', 'Europe/Belgrade', '2026-03-28T23:00:00.000Z'],
  // The clocks go from 00:00 to 01:00, so the day starts at 01:00.
  ['2024-04-26', 'Africa/Cairo', '2024-04-25T22:00:00.000Z'],
  ['2024-09-08', 'America/Santiago', '2024-09-08T04:00:00.000Z'],
  // The clocks went back from 00:01 to 23:01, so the day started twice. The first time counts.
  ['2006-10-29', 'America/St_Johns', '2006-10-29T02:30:00.000Z'],
  // Samoa left this day out.
  ['2011-12-30', 'Pacific/Apia', '2011-12-30T10:00:00.000Z'],
])('%s in %s starts at %s', (text, timeZone, expected) => {
  expect(startOfDay(dayFromText(text) as Day, timeZone).toISOString()).toBe(expected)
})

test('a day starts in it, and a millisecond before is an earlier day, in zones that skip midnight too', () => {
  for (const timeZone of ['UTC', 'Africa/Cairo', 'America/Santiago', 'Asia/Beirut', 'Pacific/Kiritimati', 'Asia/Kathmandu']) {
    for (let day = dayFromText('2023-01-01') as Day; textFromDay(day) < '2026-01-01'; day = addDays(day, 1n)) {
      const start = startOfDay(day, timeZone)
      expect(dayFromDate(start, timeZone)).toBe(day)
      expect(dayFromDate(new Date(start.getTime() - 1), timeZone)).toBe(day - 1n)
    }
  }
})

test('what no Date can hold, a zone that does not exist and an invalid Date are errors', () => {
  expect(() => dateFromDay(200_000_000n as Day)).toThrow(RangeError)
  expect(() => dayFromDate(new Date(), 'Europe/Nowhere')).toThrow(RangeError)
  expect(() => dayFromDate(new Date(Number.NaN), 'UTC')).toThrow(RangeError)
})
