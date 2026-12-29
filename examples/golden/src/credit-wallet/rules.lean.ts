import { min } from '@zodacjs/stdlib'
import { isAmount } from './money.lean.ts'

export type PlanRules = {
  readonly cycleGrant: bigint
  readonly carryOverCap: bigint
  // Last day (inclusive) on which carried credits can still be spent; null = they never expire.
  readonly carryOverLastDay: bigint | null
  readonly overdraftAllowed: boolean
  readonly overdraftLimit: bigint
}

// A cycle grant built from tiers: a flat amount, a bonus on top of a tier, or a cap over a tier.
export type GrantRule =
  | { readonly kind: 'flat'; readonly amount: bigint }
  | { readonly kind: 'plus'; readonly bonus: bigint; readonly inner: GrantRule }
  | { readonly kind: 'capped'; readonly cap: bigint; readonly inner: GrantRule }

export function ruleGrant(rule: GrantRule): bigint {
  switch (rule.kind) {
    case 'flat':
      return rule.amount
    case 'plus':
      return rule.bonus + ruleGrant(rule.inner)
    case 'capped':
      return min(rule.cap, ruleGrant(rule.inner))
  }
}

export function isValidRule(rule: GrantRule): boolean {
  switch (rule.kind) {
    case 'flat':
      return isAmount(rule.amount)
    case 'plus':
      return isAmount(rule.bonus) && isValidRule(rule.inner)
    case 'capped':
      return isAmount(rule.cap) && isValidRule(rule.inner)
  }
}

export function withGrantRule(rules: PlanRules, rule: GrantRule): PlanRules {
  return { ...rules, cycleGrant: ruleGrant(rule) }
}

export function spendFloor(r: PlanRules): bigint {
  return r.overdraftAllowed ? -r.overdraftLimit : 0n
}

export function isValidLastDay(cycleLength: bigint, lastDay: bigint | null): boolean {
  if (lastDay === null) return true
  return 0n <= lastDay && lastDay < cycleLength
}
