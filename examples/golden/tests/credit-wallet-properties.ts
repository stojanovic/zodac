import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { expect } from 'vitest'
import * as cyclesModule from '../src/credit-wallet/cycles.lean.ts'
import * as money from '../src/credit-wallet/money.lean.ts'
import * as rulesModule from '../src/credit-wallet/rules.lean.ts'
import type { GrantRule } from '../src/credit-wallet/rules.lean.ts'
import * as walletModule from '../src/credit-wallet/wallet.lean.ts'
import type { CycleInput, CycleResult, Spend } from '../src/credit-wallet/wallet.lean.ts'

/** The modules a property calls, so the same checks run on the port and on a copy with one bug. */
export type WalletPort = { rules: typeof rulesModule; w: typeof walletModule; cycles: typeof cyclesModule }

export const port: WalletPort = { rules: rulesModule, w: walletModule, cycles: cyclesModule }

const RUNS = 200
const SEED = 20261221

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const minOf = (a: bigint, b: bigint) => (a < b ? a : b)
const maxOf = (a: bigint, b: bigint) => (a > b ? a : b)

// Bounds and validity come from the unchanged port, so a bug under test cannot reshape the inputs it is tested on.
function gen(r: () => number) {
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))
  const amount = () => BigInt(r() < 0.8 ? int(0, 20) * 500 : int(0, Number(money.maxAmount())))
  const cycleLength = r() < 0.8 ? int(1, 31) : int(1, Number(walletModule.maxCycleLength()))
  const day = () => BigInt(int(0, cycleLength - 1))
  const spends: Spend[] = Array.from({ length: int(0, 6) }, () => ({ day: day(), amount: maxOf(1n, amount()) }))
  const input: CycleInput = {
    rules: {
      cycleGrant: amount(),
      carryOverCap: amount(),
      carryOverLastDay: r() < 0.2 ? null : day(),
      overdraftAllowed: r() < 0.5,
      overdraftLimit: amount(),
    },
    previousBalance: (r() < 0.3 ? -1n : 1n) * amount(),
    cycleLength: BigInt(cycleLength),
    activeFrom: r() < 0.5 ? 0n : day(),
    spends,
    today: day(),
  }
  const rule = (depth: number): GrantRule => {
    const k = depth <= 0 ? 0 : int(0, 2)
    if (k === 0) return { kind: 'flat', amount: amount() }
    if (k === 1) return { kind: 'plus', bonus: amount(), inner: rule(depth - 1) }
    return { kind: 'capped', cap: amount(), inner: rule(depth - 1) }
  }
  return { input, int, amount, day, rule }
}

type Sample = ReturnType<typeof gen>

function showBigints(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v))
}

/** Each property is named after the theorems in lean/Golden/CreditWallet/Properties.lean it mirrors. */
export const PROPERTIES: Record<string, (p: WalletPort, sample: Sample) => void> = {
  'proratedGrant_nonneg / proratedGrant_le_grant': ({ w }, { input: i }) => {
    const g = w.proratedGrant(i.rules.cycleGrant, i.cycleLength, i.activeFrom)
    expect(0n <= g && g <= i.rules.cycleGrant).toBe(true)
  },
  proratedGrant_never_exceeds_share: ({ w }, { input: i }) => {
    const g = w.proratedGrant(i.rules.cycleGrant, i.cycleLength, i.activeFrom)
    expect(g * i.cycleLength <= i.rules.cycleGrant * (i.cycleLength - i.activeFrom)).toBe(true)
  },
  proratedGrant_full_cycle: ({ w }, { input: i }) => {
    expect(w.proratedGrant(i.rules.cycleGrant, i.cycleLength, 0n)).toBe(i.rules.cycleGrant)
  },
  proratedGrant_antitone: ({ w }, { input: i, day }) => {
    const [a, b] = [i.activeFrom, day()].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)) as [bigint, bigint]
    expect(w.proratedGrant(i.rules.cycleGrant, i.cycleLength, b) <= w.proratedGrant(i.rules.cycleGrant, i.cycleLength, a)).toBe(true)
  },
  'carried_le_cap / carried_le_previous / debt_carries_in_full': ({ w }, { input: i }) => {
    const c = w.carriedOver(i.previousBalance, i.rules.carryOverCap)
    expect(c <= i.previousBalance).toBe(true)
    if (i.previousBalance > 0n) expect(c <= i.rules.carryOverCap).toBe(true)
    else expect(c).toBe(i.previousBalance)
  },
  'expired_nonneg / expired_le_carried': ({ w }, { input: i }) => {
    const r = w.closeCycle(i)
    expect(0n <= r.expired && r.expired <= maxOf(r.carried, 0n)).toBe(true)
  },
  'nothing_expires_without_last_day / nothing_expires_through_last_day': ({ w }, { input: i }) => {
    const last = i.rules.carryOverLastDay
    if (last === null || i.today <= last) expect(w.closeCycle(i).expired).toBe(0n)
  },
  only_spent_carry_survives: ({ w }, { input: i }) => {
    const last = i.rules.carryOverLastDay
    const r = w.closeCycle(i)
    if (last !== null && last < i.today && r.carried > 0n) {
      expect(r.carried - r.expired).toBe(minOf(r.carried, w.spentThrough(i.spends, last)))
    }
  },
  countsAgainstCarry_iff_on_or_before_last_day: ({ w }, { day, amount }) => {
    const spend = { day: day(), amount: amount() }
    const answers = [-1n, 0n, 1n].map((later) => w.countsAgainstCarry(spend, spend.day + later))
    expect(answers).toEqual([false, true, true])
  },
  balance_identity: ({ w }, { input: i }) => {
    const r = w.closeCycle(i)
    expect(r.balance).toBe(r.carried + r.grant - r.spent - r.expired)
  },
  more_spend_never_raises_balance: ({ w }, { input: i, day, amount }) => {
    expect(w.closeCycle(w.withSpend(i, { day: day(), amount: amount() })).balance <= w.closeCycle(i).balance).toBe(true)
  },
  earlier_spend_never_lowers_balance: ({ w }, { input: i, int, amount }) => {
    const last = i.rules.carryOverLastDay
    if (last === null || last + 1n >= i.cycleLength) return
    const amt = amount()
    const early = w.closeCycle(w.withSpend(i, { day: BigInt(int(0, Number(i.cycleLength) - 1)), amount: amt })).balance
    const late = w.closeCycle(w.withSpend(i, { day: BigInt(int(Number(last) + 1, Number(i.cycleLength) - 1)), amount: amt })).balance
    expect(late <= early).toBe(true)
  },
  order_independent: ({ w }, { input: i }) => {
    expect(w.closeCycle({ ...i, spends: [...i.spends].reverse() })).toStrictEqual(w.closeCycle(i))
  },
  'canSpend_positive / no_overdraft_without_permission / overdraft_is_bounded': ({ w }, { input: i, amount }) => {
    const a = amount()
    if (!w.canSpend(i, a)) return
    expect(a > 0n).toBe(true)
    const after = w.closeCycle(w.withSpend(i, { day: i.today, amount: a })).balance
    if (!i.rules.overdraftAllowed) expect(after >= 0n).toBe(true)
    else expect(after >= -i.rules.overdraftLimit).toBe(true)
  },
  unspentCarry_eq: ({ w }, { input: i, amount, day }) => {
    const c = amount()
    const d = day()
    expect(w.unspentCarry(c, i.spends, d)).toBe(maxOf(0n, c - w.spentThrough(i.spends, d)))
  },
  'ruleGrant_nonneg / ruleGrant_capped_le': ({ rules }, { rule }) => {
    const r = rule(4)
    expect(rules.isValidRule(r)).toBe(true)
    expect(rules.ruleGrant(r) >= 0n).toBe(true)
    if (r.kind === 'capped') expect(rules.ruleGrant(r) <= r.cap).toBe(true)
  },
  nextCycle_starts_fresh_from_closed_balance: ({ w, cycles }, { input: i }) => {
    const r = w.closeCycle(i)
    const { rules, cycleLength, today } = i
    expect(cycles.nextCycle(i, r)).toStrictEqual({ rules, previousBalance: r.balance, cycleLength, activeFrom: 0n, spends: [], today })
  },
  closeCycles_iterates: ({ w, cycles }, { input: i, int }) => {
    const k = int(0, 4)
    let j = i
    for (let n = 0; n < k; n++) j = cycles.nextCycle(j, w.closeCycle(j))
    expect(cycles.closeCycles(i, BigInt(k + 1))).toStrictEqual(w.closeCycle(j))
  },
}

/**
 * Runs the named property on the same seeded inputs every time and throws `<name> failed on run …` on the first
 * counterexample. Any other error, such as a TypeError from a broken copy, propagates as itself, so it is never
 * mistaken for the property failing.
 */
export function checkProperty(p: WalletPort, name: string): void {
  const property = PROPERTIES[name]
  if (property === undefined) throw new Error(`no property named ${name}`)
  const r = rng(SEED)
  for (let n = 0; n < RUNS; n++) {
    const sample = gen(r)
    expect(walletModule.isValid(sample.input), 'generator produced an invalid input').toBe(true)
    try {
      property(p, sample)
    } catch (error) {
      if ((error as Error).name !== 'AssertionError') throw error
      throw new Error(`${name} failed on run ${n}: ${showBigints(sample.input)}\n${(error as Error).message}`, { cause: error })
    }
  }
}

type GoldenCase = { name: string; input: CycleInput; spendAmount: bigint; expected: CycleResult; canSpend: boolean }

function numbersToBigints(value: unknown): unknown {
  if (typeof value === 'number') return BigInt(value)
  if (Array.isArray(value)) return value.map(numbersToBigints)
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, numbersToBigints(inner)]))
  return value
}

const goldenFile = path.join(import.meta.dirname, 'credit-wallet.golden.json')

export const goldenCases = (JSON.parse(fs.readFileSync(goldenFile, 'utf8')) as unknown[]).map((each) => numbersToBigints(each) as GoldenCase)

/** What a golden case checks, as the port computes it and as the case expects it. */
export function goldenOutcome(p: WalletPort, c: GoldenCase): { actual: unknown; expected: unknown } {
  return {
    actual: { valid: p.w.isValid(c.input), result: p.w.closeCycle(c.input), canSpend: p.w.canSpend(c.input, c.spendAmount) },
    expected: { valid: true, result: c.expected, canSpend: c.canSpend },
  }
}

export function goldenFailures(p: WalletPort): string[] {
  return goldenCases
    .filter((c) => {
      const { actual, expected } = goldenOutcome(p, c)
      return !isDeepStrictEqual(actual, expected)
    })
    .map((c) => c.name)
}
