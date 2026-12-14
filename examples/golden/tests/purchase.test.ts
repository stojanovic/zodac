import { expect, test } from 'vitest'
import { decideMonth, decideRequest } from '../src/purchase.theorem.ts'

const limits = { autoApprove: 25000n, hard: 100000n }
const none = { approved: 0n, escalated: 0n, rejected: 0n }

test('the saved example approves 4000 on top of 20000', () => {
  expect(decideRequest(limits, { approved: 20000n, escalated: 0n, rejected: 0n }, { id: 1n, amount: 4000n })).toEqual({
    approved: 24000n,
    escalated: 0n,
    rejected: 0n,
  })
})

test('the auto-approve boundary is inclusive', () => {
  const totals = { approved: 20000n, escalated: 0n, rejected: 0n }
  expect(decideRequest(limits, totals, { id: 1n, amount: 5000n })).toEqual({
    approved: 25000n,
    escalated: 0n,
    rejected: 0n,
  })
  expect(decideRequest(limits, totals, { id: 1n, amount: 5001n })).toEqual({
    approved: 20000n,
    escalated: 5001n,
    rejected: 0n,
  })
})

test('escalated spend counts as committed', () => {
  const totals = { approved: 0n, escalated: 30000n, rejected: 0n }
  expect(decideRequest(limits, totals, { id: 1n, amount: 1n })).toEqual({
    approved: 0n,
    escalated: 30001n,
    rejected: 0n,
  })
})

test('the hard limit is inclusive and a rejected amount commits nothing', () => {
  const totals = { approved: 90000n, escalated: 0n, rejected: 0n }
  expect(decideRequest(limits, totals, { id: 1n, amount: 10000n })).toEqual({
    approved: 90000n,
    escalated: 10000n,
    rejected: 0n,
  })
  const rejected = decideRequest(limits, totals, { id: 1n, amount: 10001n })
  expect(rejected).toEqual({ approved: 90000n, escalated: 0n, rejected: 10001n })
  expect(decideRequest(limits, rejected, { id: 2n, amount: 1n })).toEqual({
    approved: 90000n,
    escalated: 1n,
    rejected: 10001n,
  })
})

test('order matters in a month', () => {
  expect(
    decideMonth(limits, { approved: 20000n, escalated: 0n, rejected: 0n }, [
      { id: 1n, amount: 4000n },
      { id: 2n, amount: 4000n },
    ]),
  ).toEqual({ approved: 24000n, escalated: 4000n, rejected: 0n })
})

test('an empty month changes nothing', () => {
  expect(decideMonth(limits, none, [])).toEqual(none)
})

test('a mixed month conserves the total amount', () => {
  const requests = [
    { id: 1n, amount: 10000n },
    { id: 2n, amount: 12000n },
    { id: 3n, amount: 9000n },
    { id: 4n, amount: 60000n },
    { id: 5n, amount: 15000n },
    { id: 6n, amount: 500n },
  ]
  const result = decideMonth(limits, none, requests)
  expect(result.approved).toBeGreaterThan(0n)
  expect(result.escalated).toBeGreaterThan(0n)
  expect(result.rejected).toBeGreaterThan(0n)
  const sum = requests.reduce((total, request) => total + request.amount, 0n)
  expect(result.approved + result.escalated + result.rejected).toBe(sum)
})
