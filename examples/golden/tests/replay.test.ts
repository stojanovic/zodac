import { expect, test } from 'vitest'
import { toCents } from '../replay/convert.ts'
import { loadApproved, loadRecorded, PORT, replay, unapproved } from '../replay/replay.ts'
import { renderReport } from '../replay/report.ts'

const cases = loadRecorded()

test('the port differs from the recorded outputs only on c204', () => {
  expect(replay(cases, PORT).map((difference) => difference.id)).toEqual(['c204'])
})

test('a port that rounds to whole dollars differs', () => {
  const port = { ...PORT, toCents: (dollars: number) => BigInt(Math.round(dollars)) * 100n }
  expect(replay(cases, port).length).toBeGreaterThan(0)
})

const portC204 = { approved: 10010n, escalated: 89990n, rejected: 0n }

test('an approval covers its case only for the port output it was given for', () => {
  const differences = replay(cases, PORT)
  expect(unapproved(differences, new Map([['c204', { reason: 'float sum overshoots', port: portC204 }]]))).toEqual([])
  expect(unapproved(differences, new Map()).map((difference) => difference.id)).toEqual(['c204'])
  const otherOutput = { reason: 'float sum overshoots', port: { ...portC204, escalated: 89989n } }
  expect(unapproved(differences, new Map([['c204', otherOutput]])).map((difference) => difference.id)).toEqual(['c204'])
})

test('the committed approvals cover every difference', () => {
  expect(unapproved(replay(cases, PORT), loadApproved())).toEqual([])
})

test('toCents rejects excess precision and converts exact cents', () => {
  expect(() => toCents(1.005)).toThrow('1.005 has more than 2 decimals')
  expect(() => toCents(1.000000004)).toThrow('more than 2 decimals')
  expect(() => toCents(Number.POSITIVE_INFINITY)).toThrow('more than 2 decimals')
  expect(() => toCents(Number.NaN)).toThrow('more than 2 decimals')
  expect(toCents(55.13)).toBe(5513n)
  expect(toCents(0.1)).toBe(10n)
  expect(toCents(0.29)).toBe(29n)
})

test('the report has a row for c204 marked not approved', () => {
  const report = renderReport({ cases, differences: replay(cases, PORT), approved: new Map() })
  const row = report.split('\n').find((line) => line.startsWith('| c204 '))
  expect(row).toContain('not approved')
})

test('the report says when an approval was for a different port output', () => {
  const stale = new Map([['c204', { reason: 'ok', port: { ...portC204, rejected: 1n } }]])
  const report = renderReport({ cases, differences: replay(cases, PORT), approved: stale })
  expect(report).toContain('not approved: the approval was for port output')
})
