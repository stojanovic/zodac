// A prepaid credit wallet that closes one billing cycle.
// Days are integer offsets inside the cycle (0 = first day).
import { length, max, min, nonZero, uncons } from '@zodacjs/stdlib'
import { isAmount, maxAmount, sumBy } from './money.lean.ts'
import { type PlanRules, isValidLastDay, spendFloor } from './rules.lean.ts'

export type Spend = {
  readonly day: bigint
  readonly amount: bigint
}

export type CycleInput = {
  readonly rules: PlanRules
  readonly previousBalance: bigint
  readonly cycleLength: bigint
  // First day the account was active in this cycle; the grant is prorated from here.
  readonly activeFrom: bigint
  readonly spends: readonly Spend[]
  readonly today: bigint
}

export type CycleResult = {
  readonly carried: bigint
  readonly grant: bigint
  readonly spent: bigint
  readonly expired: bigint
  readonly balance: bigint
}

export function maxCycleLength(): bigint {
  return 400n
}

export function maxSpends(): bigint {
  return 1000n
}

export function isValidSpend(cycleLength: bigint, s: Spend): boolean {
  return 0n < s.amount && s.amount <= maxAmount() && 0n <= s.day && s.day < cycleLength
}

export function isValid(i: CycleInput): boolean {
  return (
    isAmount(i.rules.cycleGrant) &&
    isAmount(i.rules.carryOverCap) &&
    isAmount(i.rules.overdraftLimit) &&
    -maxAmount() <= i.previousBalance &&
    i.previousBalance <= maxAmount() &&
    0n < i.cycleLength &&
    i.cycleLength <= maxCycleLength() &&
    0n <= i.activeFrom &&
    i.activeFrom < i.cycleLength &&
    0n <= i.today &&
    i.today < i.cycleLength &&
    isValidLastDay(i.cycleLength, i.rules.carryOverLastDay) &&
    length(i.spends) <= maxSpends() &&
    i.spends.every((s) => isValidSpend(i.cycleLength, s))
  )
}

// bigint division truncates toward zero; the numerator is never negative on a valid input, so it rounds down.
export function proratedGrant(grant: bigint, cycleLength: bigint, activeFrom: bigint): bigint {
  const days = nonZero(cycleLength)
  if (days === null) return 0n
  return (grant * (cycleLength - activeFrom)) / days
}

// The cap limits carried credit, never carried debt.
export function carriedOver(previousBalance: bigint, cap: bigint): bigint {
  if (previousBalance <= 0n) return previousBalance
  return min(previousBalance, cap)
}

export function spendAmount(s: Spend): bigint {
  return s.amount
}

export function sumAmounts(spends: readonly Spend[]): bigint {
  return sumBy(spends, spendAmount)
}

// The last day is inclusive.
export function countsAgainstCarry(s: Spend, lastDay: bigint): boolean {
  return s.day <= lastDay
}

export function onOrBefore(lastDay: bigint): (s: Spend) => boolean {
  return (s) => countsAgainstCarry(s, lastDay)
}

export function spentThrough(spends: readonly Spend[], lastDay: bigint): bigint {
  return sumAmounts(spends.filter(onOrBefore(lastDay)))
}

// Spends consume carried credit first, in the order they arrive; returns what carried credit is left.
export function unspentCarry(carry: bigint, spends: readonly Spend[], lastDay: bigint): bigint {
  const next = uncons(spends)
  if (next === null) return carry
  const left = countsAgainstCarry(next.head, lastDay) ? max(0n, carry - next.head.amount) : carry
  return unspentCarry(left, next.tail, lastDay)
}

// Carried credit still unspent after the last day expires.
export function expiredAmount(i: CycleInput, carried: bigint): bigint {
  const lastDay = i.rules.carryOverLastDay
  if (lastDay === null) return 0n
  if (i.today <= lastDay) return 0n
  if (carried <= 0n) return 0n
  return unspentCarry(carried, i.spends, lastDay)
}

export function closeCycle(i: CycleInput): CycleResult {
  const carried = carriedOver(i.previousBalance, i.rules.carryOverCap)
  const grant = proratedGrant(i.rules.cycleGrant, i.cycleLength, i.activeFrom)
  const spent = sumAmounts(i.spends)
  const expired = expiredAmount(i, carried)
  return { carried, grant, spent, expired, balance: carried + grant - spent - expired }
}

export function withSpend(i: CycleInput, s: Spend): CycleInput {
  return { ...i, spends: [...i.spends, s] }
}

export function canSpend(i: CycleInput, amount: bigint): boolean {
  return 0n < amount && closeCycle(withSpend(i, { day: i.today, amount })).balance >= spendFloor(i.rules)
}
