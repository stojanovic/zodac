import { type Brand, type Result } from '@zodacjs/stdlib'

export type RoomId = Brand<string, 'RoomId'>
export type Access = 'full' | 'day-only' | 'none'
export type Place =
  | { readonly kind: 'house' }
  | { readonly kind: 'room'; readonly room: RoomId; readonly beds: bigint }
  | { readonly kind: 'garden'; readonly plots: bigint; readonly beds: bigint }
export type Spot = { readonly kind: 'anywhere' } | { readonly kind: 'room'; readonly room: RoomId }
export type Price = { readonly kind: 'fixed'; readonly amount: bigint } | { readonly kind: 'nightly'; readonly amount: bigint }
/** Fields that are words of Lean's own. */
export type Stay = { readonly from: bigint; readonly until: bigint | null; readonly access: Access | null; readonly room: RoomId | null; readonly price: Price }
export type Notice = { readonly kind: 'open' } | { readonly kind: 'closed'; readonly until: bigint; readonly at: bigint }
export type Chain = { readonly kind: 'end' } | { readonly kind: 'link'; readonly next: Chain; readonly size1: bigint }

export function allows(spot: Spot, room: RoomId): boolean {
  if (spot.kind === 'anywhere') return true
  return spot.room === room
}

export function allowsEither(spot: Spot, room: RoomId): boolean {
  return spot.kind === 'anywhere' || spot.room === room
}

export function allowsMaybe(spot: Spot | null, room: RoomId): boolean {
  return spot !== null && spot.kind !== 'anywhere' && spot.room === room
}

export function bedsLeft(place: Place, taken: bigint): bigint {
  if (place.kind === 'house') return 0n
  const beds = place.beds
  return beds - taken
}

export function plotsLeft(place: Place): bigint {
  if (place.kind === 'house' || place.kind === 'room') return 0n
  return place.plots
}

export function isRoomy(place: Place, room: RoomId, least: bigint): boolean {
  if (place.kind === 'house') return true
  switch (place.kind) {
    case 'room':
      return place.room === room
    case 'garden':
      return place.plots > least
  }
}

export function accessRank(access: Access): bigint {
  if (access === 'full') return 2n
  switch (access) {
    case 'day-only':
      return 1n
    case 'none':
      return 0n
  }
}

export function chainLength(chain: Chain): bigint {
  if (chain.kind === 'end') return 0n
  return chainLength(chain.next) + 1n
}

/** A callback parameter with the name of a field. */
export function scaledBeds(place: Place, factors: readonly bigint[]): readonly bigint[] {
  if (place.kind === 'house') return factors
  return factors.map((beds) => beds * place.beds)
}

export function failure(result: Result<bigint, bigint>): bigint {
  if (!result.ok) {
    const error = result.error + 1n
    return error * result.error
  }
  return result.value
}

export function isFull(access: Access | null): boolean {
  return access === 'full'
}

export function rankOrZero(access: Access | null): bigint {
  if (access === 'full') return accessRank(access)
  if (access === 'day-only' || access === 'none') return 1n
  return 0n
}

export function sameRoom(first: RoomId | null, second: RoomId | null): boolean {
  return first === second
}

export function nextNight(night: bigint | null, wanted: bigint): bigint {
  return night === wanted ? night + 1n : wanted
}

export function isHere(stay: Stay, room: RoomId, isOpen: boolean | null): bigint {
  if (stay.room !== room || isOpen === false) return 0n
  return stay.access === 'full' && isOpen !== null ? 2n : 1n
}

/** A second condition on a value an earlier one has tested. */
export function dayPrice(access: Access | null, nights: bigint | null, amount: bigint): bigint {
  if (access === 'full') return amount
  if (access === 'day-only' && nights !== null) return amount / 2n
  return 0n
}

export function hasFull(accesses: readonly (Access | null)[]): boolean {
  return accesses.includes('full')
}

export function countUnknown(accesses: readonly (Access | null)[], access: Access | null): bigint {
  if (accesses.includes(null)) return 1n
  return accesses.includes(access) ? 2n : 3n
}

export function isMissing(nights: readonly (bigint | null)[], night: bigint | null, last: bigint): boolean {
  return !nights.includes(night) && nights.includes(last + 1n)
}

export function untilOrNull(stay: Stay): bigint | null {
  return stay.until ?? null
}

export function total(stay: Stay, nights: bigint): bigint {
  return stay.price.amount * nights
}

export function share(amount: bigint, basisPoints: bigint): bigint {
  return (amount * basisPoints + 5000n) / 10000n
}

export function minutes(seconds: bigint): bigint {
  return seconds % 60n
}

export function extended(stay: Stay, nights: bigint): Stay {
  return { ...stay, from: stay.from, until: stay.from + nights }
}

export function closedFor(notice: Notice, now: bigint): bigint {
  return notice.kind === 'open' ? 0n : notice.until - notice.at - now
}

export function closing(start: bigint, days: bigint): Notice {
  return { kind: 'closed', until: start + days, at: start }
}
