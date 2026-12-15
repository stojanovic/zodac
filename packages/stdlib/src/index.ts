// Candidate @zodac/stdlib: the whole package, as small as it must stay (it runs in production).
declare const brand: unique symbol

export type Brand<T, Name extends string> = T & { readonly [brand]: Name }
export type Checked<T, Name extends string> = Brand<T, Name>

export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E }

export function ok<T>(value: T): { readonly ok: true; readonly value: T } {
  return { ok: true, value }
}

export function err<E>(error: E): { readonly ok: false; readonly error: E } {
  return { ok: false, error }
}

export type NonZero = Checked<bigint, 'NonZero'>

export function nonZero(n: bigint): NonZero | null {
  return n !== 0n ? (n as NonZero) : null
}

export type DivisionByZero = { readonly kind: 'divisionByZero' }

export function divide(a: bigint, b: bigint): Result<bigint, DivisionByZero> {
  return b === 0n ? err({ kind: 'divisionByZero' }) : ok(a / b)
}

export function remainder(a: bigint, b: bigint): Result<bigint, DivisionByZero> {
  return b === 0n ? err({ kind: 'divisionByZero' }) : ok(a % b)
}
