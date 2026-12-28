import { expect, test } from 'vitest'
import { dateFromDay, dayFromDate, dayFromText, textFromDay } from '../src/edge.ts'
import { type Day, dayOf } from '../src/index.ts'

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

test('what no Date can hold, a zone that does not exist and an invalid Date are errors', () => {
  expect(() => dateFromDay(200_000_000n as Day)).toThrow(RangeError)
  expect(() => dayFromDate(new Date(), 'Europe/Nowhere')).toThrow(RangeError)
  expect(() => dayFromDate(new Date(Number.NaN), 'UTC')).toThrow(RangeError)
})
