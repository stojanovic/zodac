import { type OrderedMap, elementAt, emptyMap, entries, equals, get, length, range, remove, set, size, slice, sortBy } from '@zodacjs/stdlib'

export type Request = {
  readonly id: bigint
  readonly requester: bigint
  readonly amount: bigint
  readonly refund: boolean
}

export type KindTotals = {
  readonly purchases: bigint
  readonly refunds: bigint
}

export function purchaseTotal(requests: readonly Request[]): bigint {
  return requests
    .filter((request) => !request.refund)
    .map((request) => request.amount)
    .reduce((total, amount) => total + amount, 0n)
}

export function combinedPurchases(first: readonly Request[], second: readonly Request[]): bigint {
  return purchaseTotal(first.concat(second))
}

export function kindTotals(requests: readonly Request[]): KindTotals {
  let purchases = 0n
  let refunds = 0n
  for (const request of requests) {
    if (request.refund) {
      refunds = refunds + request.amount
    } else {
      purchases = purchases + request.amount
    }
  }
  return { purchases, refunds }
}

export function spendByRequester(requests: readonly Request[]): OrderedMap<bigint> {
  let spend: OrderedMap<bigint> = emptyMap()
  for (const request of requests) {
    const current = get(spend, request.requester)
    spend = set(spend, request.requester, current === null ? request.amount : current + request.amount)
  }
  return spend
}

export function largestOtherSpend(requests: readonly Request[], requester: bigint): bigint | null {
  const others = remove(spendByRequester(requests), requester)
  if (size(others) === 0n) {
    return null
  }
  return entries(others).reduce((largest, entry) => (entry.value > largest ? entry.value : largest), 0n)
}

export function byAmount(requests: readonly Request[]): readonly Request[] {
  return sortBy(requests, (request) => request.amount)
}

export function largestRequests(requests: readonly Request[], count: bigint): readonly Request[] {
  return slice(byAmount(requests), length(requests) - count, length(requests))
}

export function isSortedByAmount(requests: readonly Request[]): boolean {
  return equals(byAmount(requests), requests)
}

export function spendOfFirst(requests: readonly Request[], count: bigint): bigint {
  let spent = 0n
  for (const index of range(0n, length(requests))) {
    if (index < count) {
      const request = elementAt(requests, index)
      if (request !== null) {
        spent = spent + request.amount
      }
    }
  }
  return spent
}
