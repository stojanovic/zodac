export type Limits = {
  readonly autoApprove: bigint
  readonly hard: bigint
}

export type Totals = {
  readonly approved: bigint
  readonly escalated: bigint
  readonly rejected: bigint
}

export type Request = {
  readonly id: bigint
  readonly amount: bigint
}

export function committedSpend(totals: Totals): bigint {
  return totals.approved + totals.escalated
}

export function decideRequest(limits: Limits, totals: Totals, request: Request): Totals {
  const after = committedSpend(totals) + request.amount
  if (after <= limits.autoApprove) {
    return { approved: totals.approved + request.amount, escalated: totals.escalated, rejected: totals.rejected }
  }
  if (after <= limits.hard) {
    return { approved: totals.approved, escalated: totals.escalated + request.amount, rejected: totals.rejected }
  }
  return { approved: totals.approved, escalated: totals.escalated, rejected: totals.rejected + request.amount }
}

export function decideMonth(limits: Limits, start: Totals, requests: readonly Request[]): Totals {
  return requests.reduce((totals, request) => decideRequest(limits, totals, request), start)
}
