export function toCents(dollars: number): bigint {
  const cents = Math.round(dollars * 100)
  // Exact round trip: a dollar amount is accepted only when it is the nearest double to a whole number of cents.
  if (!Number.isFinite(dollars) || cents / 100 !== dollars) throw new Error(`${dollars} has more than 2 decimals`)
  return BigInt(cents)
}

export function fromCents(cents: bigint): number {
  return Number(cents) / 100
}

// A recorded output carries the old implementation's floating-point error, so it is rounded rather than checked.
export function recordedCents(dollars: number): bigint {
  return BigInt(Math.round(dollars * 100))
}
