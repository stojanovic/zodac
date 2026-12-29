import { type Brand, type Checked, type DivisionByZero, type NonZero, type Result, divide, err, ok } from '@zodacjs/stdlib'

export type Cents = Checked<bigint, 'Cents'>

export type RequestId = Brand<bigint, 'RequestId'>

export type Limits = {
  readonly autoApprove: bigint
  readonly hard: NonZero
}

export type Totals = {
  readonly approved: bigint
  readonly escalated: bigint
  readonly rejected: bigint
}

export type RawRequest = {
  readonly id: bigint
  readonly amount: bigint
  readonly waived: boolean
}

export type Request = {
  readonly id: RequestId
  readonly amount: Cents
  readonly waived: boolean
}

export type RequestError = { readonly kind: 'nonPositiveAmount'; readonly amount: bigint }

export type Decision =
  | { readonly kind: 'approved'; readonly amount: Cents }
  | { readonly kind: 'escalated'; readonly amount: Cents }
  | { readonly kind: 'rejected'; readonly amount: Cents; readonly excess: bigint }

export function cents(n: bigint): Cents | null {
  return n > 0n ? (n as Cents) : null
}

export function validate(raw: RawRequest): Result<Request, RequestError> {
  const amount = cents(raw.amount)
  if (amount === null) {
    return err({ kind: 'nonPositiveAmount', amount: raw.amount })
  }
  return ok({ id: raw.id as RequestId, amount, waived: raw.waived })
}

export function decide(limits: Limits, totals: Totals, request: Request): Decision {
  const after = totals.approved + totals.escalated + request.amount
  const overAutoApprove = after > limits.autoApprove && !request.waived
  if (!overAutoApprove) {
    return { kind: 'approved', amount: request.amount }
  }
  if (after <= limits.hard) {
    return { kind: 'escalated', amount: request.amount }
  }
  return { kind: 'rejected', amount: request.amount, excess: after - limits.hard }
}

export function apply(totals: Totals, decision: Decision): Totals {
  switch (decision.kind) {
    case 'approved':
      return { approved: totals.approved + decision.amount, escalated: totals.escalated, rejected: totals.rejected }
    case 'escalated':
      return { approved: totals.approved, escalated: totals.escalated + decision.amount, rejected: totals.rejected }
    default:
      return { approved: totals.approved, escalated: totals.escalated, rejected: totals.rejected + decision.amount }
  }
}

export function largestRejected(largest: Cents | null, decision: Decision): Cents | null {
  if (decision.kind !== 'rejected') {
    return largest
  }
  const current = largest ?? decision.amount
  return decision.amount > current ? decision.amount : current
}

export function budgetUsedBasisPoints(limits: Limits, totals: Totals): bigint {
  return ((totals.approved + totals.escalated) * 10000n) / limits.hard
}

// oxlint-disable-next-line repo/no-pass-through-wrapper -- the sample's proven example of truncating division through divide
export function averageAmount(total: bigint, count: bigint): Result<bigint, DivisionByZero> {
  return divide(total, count)
}

export function requestAmount(result: Result<Request, RequestError>): bigint {
  if (result.ok) {
    return result.value.amount
  }
  return 0n
}
