import { max, min, uncons } from '@zodacjs/stdlib'

export type State = 'open' | 'in-progress' | 'closed'
export type Stock = { readonly unit: 'grams'; readonly value: bigint } | { readonly unit: 'pieces'; readonly value: bigint; readonly each: bigint }
export type Crate = { readonly id: bigint; readonly stock: Stock; readonly full: boolean | null; readonly state: State }
export type Packed = { readonly room: bigint; readonly used: bigint; readonly crates: readonly Crate[] }

const MOST = 12n
const LEAST: bigint = -3n
export const SCALE = 10000n
const START: State = 'open'
const STRICT = true

export function withValue(stock: Stock, value: bigint): Stock {
  switch (stock.unit) {
    case 'grams':
      return { unit: 'grams', value }
    case 'pieces':
      return { unit: 'pieces', value, each: stock.each }
  }
}

/** Reads two unions, so the proof is repeated for each variant of `order`, and all of it is over Lean's limit of work for one. */
export function pack(packed: Packed, crate: Crate, order: Stock): Packed {
  const { room } = packed
  const amount = crate.stock.value
  if (packed.used + amount <= room) {
    return { ...packed, used: packed.used + amount, crates: [...packed.crates, { ...crate, full: false }] }
  }
  const left = max(0n, room - packed.used)
  const value = room === 0n ? left : min(amount, left + order.value)
  return {
    room,
    used: packed.used + value,
    crates: [...packed.crates, { ...crate, stock: withValue(crate.stock, value), full: room === 0n || value < amount }],
  }
}

export function weight({ stock, id }: Crate): bigint {
  const { value } = stock
  if (stock.unit === 'grams') return value
  const { each: one, value: count } = stock
  return id === MOST ? 0n : one * count
}

export function openWeights(crates: readonly Crate[]): readonly bigint[] {
  return crates.filter(({ state }) => state !== 'closed').map(({ id, full }) => (full === null ? id : id * SCALE))
}

export function counted(crates: readonly Crate[]): bigint {
  let started = 0n
  let ids = 0n
  for (const { id, state } of crates) {
    if (state === START) started += 1n
    ids += id
  }
  return started * ids
}

export function largest(ns: readonly bigint[]): bigint {
  const next = uncons(ns)
  if (next === null) return LEAST
  const { head, tail } = next
  return tail.reduce((most, n) => max(most, n), head)
}

export function scaled(n: bigint): bigint {
  return STRICT && n > MOST ? n / SCALE : min(n, LEAST)
}

export function reopened(crate: Crate, states: readonly State[]): Crate {
  return states.includes(START) || crate.state === START ? { ...crate, state: START } : crate
}
