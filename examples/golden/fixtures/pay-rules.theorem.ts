/** Amounts are in cents. */
export type Frequency = 'weekly' | 'bi-weekly' | 'half-monthly' | 'monthly'
export type Contract = { readonly yearly: bigint; readonly frequency: Frequency; readonly bonus: bigint | null }

export const LEAST_PAYMENT = 100n

export function perPeriod({ yearly, frequency }: Contract): bigint {
  switch (frequency) {
    case 'weekly':
      return yearly / 52n
    case 'bi-weekly':
      return yearly / 26n
    case 'half-monthly':
      return yearly / 24n
    case 'monthly':
      return yearly / 12n
  }
}

export function firstPayment(contract: Contract): bigint {
  const { bonus } = contract
  return perPeriod(contract) + (bonus ?? 0n)
}
