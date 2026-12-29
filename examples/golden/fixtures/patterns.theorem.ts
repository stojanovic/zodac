import { uncons } from '@zodacjs/stdlib'

export type Stage = { readonly kind: 'queued' } | { readonly kind: 'done' }
export type Box = { readonly kind: 'small' } | { readonly kind: 'large' }
export type Route = { readonly kind: 'pickup' } | { readonly kind: 'post'; readonly miles: bigint; readonly box: Box }
export type Due = { readonly kind: 'unplanned' } | { readonly kind: 'planned'; readonly day: bigint }
export type Order = { readonly stage: Stage; readonly route: Route; readonly due: Due; readonly rank: bigint }

export function isDone(stage: Stage): boolean {
  switch (stage.kind) {
    case 'done':
      return true
    default:
      return false
  }
}

export function weigh(box: Box): bigint {
  switch (box.kind) {
    case 'small':
      return 2n
    case 'large':
      return 1n
  }
}

export function dayOf(due: Due): bigint {
  switch (due.kind) {
    case 'unplanned':
      return 0n
    case 'planned':
      return due.day
  }
}

export function unionPassedWhole(box: Box, factor: bigint): bigint {
  return weigh(box) * factor
}

export function unionPassedTwice(box: Box, factor: bigint): bigint {
  return weigh(box) > factor ? weigh(box) : factor
}

export function unionWithFieldPassed(due: Due, box: Box): bigint {
  return dayOf(due) + weigh(box)
}

export function unionPassedAndSwitched(due: Due): bigint {
  switch (due.kind) {
    case 'unplanned':
      return dayOf(due)
    case 'planned':
      return dayOf(due) + due.day
  }
}

export function passedToPassed(box: Box): bigint {
  return unionPassedWhole(box, 3n)
}

export function boolThenSwitch(order: Order): bigint | null {
  if (isDone(order.stage)) return null
  const route = order.route
  switch (route.kind) {
    case 'pickup':
      return 0n
    case 'post':
      return route.miles
  }
}

export function boolThenCompare(order: Order, most: bigint): Box | null {
  if (isDone(order.stage)) return null
  const route = order.route
  switch (route.kind) {
    case 'pickup':
      return null
    case 'post':
      return route.miles > most ? { kind: 'small' } : route.box
  }
}

export function choiceOnPayload(order: Order, most: bigint): bigint {
  const route = order.route
  switch (route.kind) {
    case 'pickup':
      return 0n
    case 'post':
      return route.miles === most ? 1n : 2n
  }
}

export function tagThenTag(order: Order): bigint | null {
  const stage = order.stage
  if (stage.kind === 'done') return null
  const due = order.due
  if (due.kind === 'planned') return due.day
  return order.rank
}

export function tagThenSwitch(order: Order, most: bigint): bigint | null {
  const stage = order.stage
  if (stage.kind === 'done') return null
  const route = order.route
  switch (route.kind) {
    case 'pickup':
      return order.rank
    case 'post':
      return route.miles > most ? most : route.miles
  }
}

export function payloadInTag(order: Order, now: bigint): bigint | null {
  const due = order.due
  if (due.kind === 'planned') return due.day > now ? due.day : null
  return order.rank
}

export function findOrder(order: Order, least: bigint): Order | null {
  return order.rank > least ? order : null
}

export function noOrder(order: Order, least: bigint): boolean {
  const found = findOrder(order, least)
  return found === null
}

export function hasOrder(order: Order, least: bigint): boolean {
  return findOrder(order, least) !== null
}

export function noOrderAnd(order: Order, least: bigint, other: boolean): boolean {
  const found = findOrder(order, least)
  return found === null && other
}

export function addRank(ranks: readonly bigint[], order: Order): readonly bigint[] {
  return order.rank > 0n ? [...ranks, order.rank] : ranks
}

export function loopFromEmpty(orders: readonly Order[]): readonly bigint[] {
  let ranks: readonly bigint[] = []
  for (const order of orders) ranks = addRank(ranks, order)
  return ranks
}

export function higher(best: bigint | null, order: Order): bigint | null {
  if (best === null) return order.rank
  return order.rank > best ? order.rank : best
}

export function loopFromNull(orders: readonly Order[]): bigint | null {
  let best: bigint | null = null
  for (const order of orders) best = higher(best, order)
  return best
}

export function addOrder(kept: readonly Order[], order: Order): readonly Order[] {
  return order.rank > 0n ? [...kept, order] : kept
}

export function loopThenLength(orders: readonly Order[]): readonly Order[] {
  let kept: readonly Order[] = []
  for (const order of orders) kept = addOrder(kept, order)
  return kept.filter((order) => order.rank > 1n)
}

export function reduceFromEmpty(orders: readonly Order[]): readonly bigint[] {
  return orders.reduce<readonly bigint[]>((ranks, order) => addRank(ranks, order), [])
}

export function twoLoops(orders: readonly Order[]): bigint | null {
  let ranks: readonly bigint[] = []
  let best: bigint | null = null
  for (const order of orders) {
    ranks = addRank(ranks, order)
    best = higher(best, order)
  }
  return best
}

export function countFrom(first: Order, others: readonly Order[]): bigint {
  return others.reduce((sum, order) => sum + order.rank, first.rank)
}

export function headAndTail(orders: readonly Order[]): bigint {
  const next = uncons(orders)
  if (next === null) return 0n
  return countFrom(next.head, next.tail)
}

export function headAndTailPlus(orders: readonly Order[], extra: bigint): bigint {
  const next = uncons(orders)
  if (next === null) return extra
  return countFrom(next.head, next.tail) + extra
}
