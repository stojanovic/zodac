import { type CycleInput, type CycleResult, closeCycle } from './wallet.lean.ts'

// The next cycle starts from this one's balance, active from its first day, with no spends yet.
export function nextCycle(i: CycleInput, r: CycleResult): CycleInput {
  return { ...i, previousBalance: r.balance, activeFrom: 0n, spends: [] }
}

// Closes `n` cycles in a row (at least one) and returns the last cycle's result.
export function closeCycles(i: CycleInput, n: bigint): CycleResult {
  const r = closeCycle(i)
  if (n <= 1n) return r
  return closeCycles(nextCycle(i, r), n - 1n)
}
