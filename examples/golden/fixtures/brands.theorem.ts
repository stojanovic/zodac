import { type Checked } from '@zodacjs/stdlib'

export type Percent = Checked<bigint, 'Percent'>
export type Outside = Checked<bigint, 'Outside'>
export type AtMost = Checked<bigint, 'AtMost'>
export type Slot = Checked<bigint, 'Slot'>
export type Booking = { readonly slot: Slot; readonly share: Percent }

export function percent(n: bigint): Percent | null {
  return 0n <= n && n <= 100n ? (n as Percent) : null
}

export function outside(n: bigint): Outside | null {
  return n < 0n || n > 100n ? (n as Outside) : null
}

export function atMost(n: bigint): AtMost | null {
  return !(n > 100n) ? (n as AtMost) : null
}

export function slot(n: bigint): Slot | null {
  return n === 0n || (n >= 10n && !(n > 40n) && n !== 13n) ? (n as Slot) : null
}

export function shareOf(total: bigint, share: Percent): bigint {
  return total * share
}

export function booking(n: bigint, share: Percent): Booking | null {
  const found = slot(n)
  if (found === null) return null
  return { slot: found, share }
}

export function bookedShare(total: bigint, booked: Booking): bigint {
  return total * booked.share + booked.slot
}
