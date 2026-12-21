// Amounts are integers in millicredits (1 credit = 1000), held as bigint.

export function maxAmount(): bigint {
  return 1000000000n
}

export function isAmount(x: bigint): boolean {
  return 0n <= x && x <= maxAmount()
}

export function sumBy<T>(xs: readonly T[], f: (x: T) => bigint): bigint {
  return xs.reduce((total, x) => total + f(x), 0n)
}
