import { type Checked, elementAt, length, min, uncons } from '@zodacjs/stdlib'

export type Cents = Checked<bigint, 'Cents'>
export type Fees = { readonly fixed: bigint; readonly extra: bigint | null; readonly waived: boolean }
export type Rule = { readonly kind: 'days'; readonly days: bigint } | { readonly kind: 'manual' }
export type Order = {
  readonly fees: Fees | null
  readonly bonus: bigint | null
  readonly rule: Rule | null
  readonly cents: Cents | null
  readonly gift: boolean | null
  readonly amounts: readonly bigint[] | null
  readonly placed: bigint
}
export type Wait = { readonly waitsUntil: bigint; readonly rule: Rule }

export function toCents(n: bigint): Cents | null {
  return n >= 0n ? (n as Cents) : null
}

export function fixedOf(fees: Fees): bigint {
  return fees.fixed
}

export function extraOf(fees: Fees): bigint | null {
  return fees.extra
}

export function daysOf(rule: Rule): bigint | null {
  switch (rule.kind) {
    case 'days':
      return rule.days
    case 'manual':
      return null
  }
}

export function worth(cents: Cents): bigint {
  return cents * 2n
}

export function worthOr(cents: Cents | null, other: bigint): bigint {
  if (cents === null) return other
  return cents + other
}

export function either(first: bigint, second: bigint, isFirst: boolean): bigint {
  return isFirst ? first : second
}

export function firstOf<T>(first: T, second: T, n: bigint): T {
  return n > 0n ? first : second
}

export function sumOf<T>(items: readonly T[], amount: (item: T) => bigint): bigint {
  return items.reduce((sum, item) => sum + amount(item), 0n)
}

export function soonerOrFirst(first: Wait | null, next: Wait): Wait {
  if (first === null) return next
  return next.waitsUntil < first.waitsUntil ? next : first
}

export function earliest(a: bigint | null, b: bigint | null): bigint | null {
  if (a === null) return b
  if (b === null) return a
  return min(a, b)
}

export function resultUsed(order: Order): bigint | null {
  const fees = order.fees
  if (fees === null) return null
  return fixedOf(fees) + 1n
}

export function resultInConst(order: Order): bigint | null {
  const fees = order.fees
  if (fees === null) return null
  const fixed = fixedOf(fees)
  return fixed + 1n
}

export function resultNullable(order: Order): bigint {
  const fees = order.fees
  if (fees === null) return 0n
  const extra = extraOf(fees)
  if (extra === null) return fixedOf(fees)
  return extra + either(extra, 1n, fees.waived)
}

export function ofParameter(fees: Fees | null): bigint {
  if (fees === null) return 0n
  return fixedOf(fees) + 1n
}

export function ofNumber(order: Order): bigint {
  const bonus = order.bonus
  if (bonus === null) return 0n
  return either(bonus, 1n, bonus > 7n && bonus < 10n) + 1n
}

export function ofChecked(order: Order): bigint {
  const cents = order.cents
  if (cents === null) return worthOr(null, 1n)
  return worth(cents) + worthOr(cents, 2n)
}

export function twoChecks(order: Order): Wait | null {
  const fees = order.fees
  const rule = order.rule
  if (fees === null) return null
  if (rule === null) return { waitsUntil: fixedOf(fees) + 1n, rule: { kind: 'manual' } }
  const days = daysOf(rule)
  if (days === null) return null
  return { waitsUntil: order.placed + days, rule }
}

export function inLoop(orders: readonly Order[]): Wait | null {
  let first: Wait | null = null
  for (const order of orders) {
    const wait = twoChecks(order)
    if (wait !== null) {
      if (wait.waitsUntil > order.placed) first = soonerOrFirst(first, { waitsUntil: wait.waitsUntil, rule: wait.rule })
    }
  }
  return first
}

export function inFilter(orders: readonly Order[]): bigint {
  return length(
    orders.filter((order) => {
      const gift = order.gift
      if (gift === null) return false
      return gift && either(order.placed, 1n, gift) > 3n
    }),
  )
}

export function toGeneric(order: Order): bigint {
  const fees = order.fees
  if (fees === null) return 0n
  return firstOf(fees, fees, 2n).fixed + 1n
}

export function toFunction(order: Order): bigint {
  const amounts = order.amounts
  if (amounts === null) return 0n
  return sumOf(amounts, (amount) => amount * 2n) + 1n
}

export function closedOver(order: Order, waits: readonly Wait[]): bigint {
  const bonus = order.bonus
  if (bonus === null) return 0n
  return sumOf(waits, (wait) => wait.waitsUntil * bonus)
}

export function plainPassed(next: Wait, first: Wait): Wait {
  return soonerOrFirst(first, next)
}

export function plainAndNullPassed(n: bigint, order: Order): bigint {
  const first = earliest(n, null)
  const second = earliest(null, order.bonus)
  return (first ?? 0n) + (second ?? 1n)
}

export function plainInReduce(waits: readonly Wait[], first: Wait): Wait {
  return waits.reduce((best, wait) => soonerOrFirst(best, wait), first)
}

export function widerStart(waits: readonly Wait[], start: bigint): bigint | null {
  return waits.reduce<bigint | null>((best, wait) => earliest(best, wait.waitsUntil), start)
}

export function plainInRecursion(ns: readonly bigint[], best: bigint | null): bigint {
  const next = uncons(ns)
  if (next === null) return best ?? 0n
  if (next.head < 0n) return plainInRecursion(next.tail, null)
  return plainInRecursion(next.tail, next.head)
}

export function booleansPassed(n: bigint, fees: Fees): bigint {
  return either(n, 1n, true) + either(n, 2n, fees.waived) - either(n, 3n, n > 3n)
}

export function booleanInCallback(ns: readonly bigint[], flags: readonly boolean[]): bigint {
  const waived = elementAt(flags, 0n)
  if (waived === null) return 0n
  return ns.reduce((sum, n) => sum + either(n, 1n, waived), 0n)
}

export function eitherNull(order: Order): bigint | null {
  const fees = order.fees
  const bonus = order.bonus
  if (fees === null || bonus === null) return null
  return fixedOf(fees) + bonus
}

export function bothPresent(a: bigint | null, b: bigint | null): bigint {
  if (a !== null && b !== null && a < b) return b - a
  if (a !== null) return a
  return b ?? 0n
}

export function sharedReads(a: bigint | null, b: bigint | null): bigint {
  if (!(a !== null && b !== null)) return min(a ?? 1n, b ?? 2n)
  return a + b
}

export function closedOverBoth(order: Order, ns: readonly bigint[]): bigint {
  const bonus = order.bonus
  const fees = order.fees
  if (bonus === null || fees === null) return sumOf(ns, (n) => n + (bonus ?? 1n))
  return sumOf(ns, (n) => n * bonus + fees.fixed)
}

export function readsChecked(order: Order, n: bigint): boolean {
  const fees = order.fees
  return fees === null || fixedOf(fees) > n
}

export function lowest(ns: readonly bigint[]): bigint | null {
  let best: bigint | null = null
  for (const n of ns) {
    if (best === null || n < best) best = n
  }
  return best
}

export function lowestAndCount(ns: readonly bigint[]): bigint {
  let best: bigint | null = null
  let count = 0n
  for (const n of ns) {
    if (best === null || n < best) best = n
    count += 1n
  }
  return (best ?? 0n) + count
}

export function lowestFrom(ns: readonly bigint[], best: bigint | null): bigint {
  const next = uncons(ns)
  if (next === null) return best ?? 0n
  if (best === null || next.head < best) return lowestFrom(next.tail, next.head)
  return lowestFrom(next.tail, best)
}
