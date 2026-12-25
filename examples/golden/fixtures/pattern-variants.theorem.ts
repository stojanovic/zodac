import { uncons, elementAt, length, err, ok, type Result } from '@zodac/stdlib'

export type Box = { readonly kind: 'small' } | { readonly kind: 'large'; readonly weight: bigint }
export type Route = { readonly kind: 'pickup' } | { readonly kind: 'post'; readonly miles: bigint; readonly box: Box }
export type Order = { readonly route: Route; readonly spare: Route | null; readonly rank: bigint }
export type Tagged = { readonly box: Box; readonly count: bigint }
export type Fault = { readonly kind: 'missing' } | { readonly kind: 'low'; readonly gap: bigint }

export function weightOf(box: Box): bigint {
  switch (box.kind) {
    case 'small':
      return 100n
    case 'large':
      return box.weight
  }
}

export function orZero(amount: bigint | null): bigint {
  if (amount === null) return 0n
  return amount
}

export function nullablePassedWhole(amount: bigint | null, extra: bigint): bigint {
  return orZero(amount) + extra
}

export function nullablePassedAndTested(amount: bigint | null): bigint {
  if (amount === null) return orZero(amount)
  return orZero(amount) + amount
}

export function checked(amount: bigint): Result<bigint, Fault> {
  if (amount < 0n) return err({ kind: 'low', gap: 0n - amount })
  return ok(amount)
}

export function valueOf(result: Result<bigint, Fault>): bigint {
  if (!result.ok) return 0n
  return result.value
}

export function resultPassedWhole(result: Result<bigint, Fault>, extra: bigint): bigint {
  return valueOf(result) + extra
}

export function resultComputed(amount: bigint): bigint {
  const result = checked(amount)
  if (!result.ok) return 0n - 1n
  return result.value > 10n ? result.value : 10n
}

export function faultOfComputed(amount: bigint): bigint {
  const result = checked(amount)
  if (result.ok) return result.value
  const fault = result.error
  switch (fault.kind) {
    case 'missing':
      return 0n
    case 'low':
      return fault.gap > 5n ? fault.gap : 5n
  }
}

export function boxFor(order: Order, most: bigint): Box {
  return order.rank > most ? { kind: 'small' } : { kind: 'large', weight: most }
}

export function switchOnComputed(order: Order, most: bigint): bigint {
  const box = boxFor(order, most)
  switch (box.kind) {
    case 'small':
      return order.rank
    case 'large':
      return box.weight > 3n ? box.weight : 3n
  }
}

export function nestedSwitch(order: Order, most: bigint): bigint {
  const route = order.route
  switch (route.kind) {
    case 'pickup':
      return 0n
    case 'post': {
      const inner = route.box
      if (inner.kind === 'small') return route.miles === most ? 1n : 2n
      if (inner.kind === 'large') return inner.weight > most ? inner.weight : most
      return 0n
    }
  }
}

export function spareRoute(order: Order, most: bigint): bigint {
  const spare = order.spare
  if (spare === null) return 0n
  switch (spare.kind) {
    case 'pickup':
      return 1n
    case 'post':
      return spare.miles === most ? 2n : 3n
  }
}

export function fieldPassedAndSwitched(order: Order): bigint {
  const route = order.route
  switch (route.kind) {
    case 'pickup':
      return 0n
    case 'post':
      return weightOf(route.box) > route.miles ? weightOf(route.box) : route.miles
  }
}

export function keepsUnion(box: Box, count: bigint): Tagged {
  return { box, count: count + weightOf(box) }
}

export function returnsUnion(box: Box, other: Box): Box {
  return weightOf(box) > weightOf(other) ? box : other
}

export function sumOver(orders: readonly Order[], box: Box): bigint {
  return orders.reduce((sum, order) => sum + order.rank * weightOf(box), 0n)
}

export function anyBoxed(orders: readonly Order[], box: Box, most: bigint): boolean {
  return orders.some((order) => switchOnComputed(order, most) > weightOf(box))
}

export function countWeights(orders: readonly Order[], box: Box): bigint {
  const next = uncons(orders)
  if (next === null) return 0n
  return weightOf(box) + countWeights(next.tail, box)
}

export function firstTwo(orders: readonly Order[]): bigint {
  const next = uncons(orders)
  if (next === null) return 0n
  const after = uncons(next.tail)
  if (after === null) return next.head.rank
  return next.head.rank > after.head.rank ? next.head.rank : after.head.rank
}

export function routeAt(orders: readonly Order[], i: bigint): bigint {
  const order = elementAt(orders, i)
  if (order === null) return 0n
  const route = order.route
  if (route.kind === 'post') return route.miles > 0n ? route.miles : 0n
  return order.rank
}

export function sameLength(orders: readonly Order[]): readonly Order[] {
  let kept: readonly Order[] = []
  let seen = 0n
  for (const order of orders) {
    kept = order.rank > seen ? [...kept, order] : kept
    seen = seen + 1n
  }
  return kept
}

export function onlyRanks(orders: readonly Order[]): readonly bigint[] {
  let ranks: readonly bigint[] = []
  for (const order of orders) ranks = [...ranks, order.rank]
  return ranks
}

export function countRanks(orders: readonly Order[]): bigint {
  let ranks: readonly bigint[] = []
  for (const order of orders) ranks = [...ranks, order.rank]
  return length(ranks) + 1n
}

export function allWeights(orders: readonly Order[]): readonly bigint[] {
  let weights: readonly bigint[] = []
  for (const order of orders) weights = weights.concat([order.rank, routeAt([order], 0n)])
  return weights
}

export function scaledSum<T>(items: readonly T[], amount: (item: T) => bigint, scale: bigint): bigint {
  return items.reduce((sum, item) => sum + amount(item) * scale, 0n)
}

export function sumWhere<T>(isKept: (item: T) => boolean, items: readonly T[], amount: (item: T) => bigint): bigint {
  return items.reduce((sum, item) => (isKept(item) ? sum + amount(item) : sum), 0n)
}

export function scaledRanks(orders: readonly Order[], scale: bigint): bigint {
  return scaledSum(orders, (order) => order.rank, scale)
}

export function bestAndCount(orders: readonly Order[]): bigint | null {
  let best: bigint | null = null
  let count = 0n
  for (const order of orders) {
    best = best === null ? order.rank : order.rank > best ? order.rank : best
    count = count + 1n
  }
  return best
}

export function emptyThenEmpty(orders: readonly Order[]): bigint {
  let ranks: readonly bigint[] = []
  for (const order of orders) ranks = [...ranks, order.rank]
  let kept: readonly Order[] = []
  for (const order of orders) kept = [...kept, order]
  return length(ranks) + length(kept)
}
