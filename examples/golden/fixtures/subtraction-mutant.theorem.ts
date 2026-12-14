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

export function decideRequest(limits: Limits, totals: Totals, request: Request): Totals {
  const committed = totals.approved + totals.escalated
  const autoRoom = limits.autoApprove + committed
  const hardRoom = limits.hard - committed
  if (request.amount <= autoRoom) {
    return { approved: totals.approved + request.amount, escalated: totals.escalated, rejected: totals.rejected }
  }
  if (request.amount <= hardRoom) {
    return { approved: totals.approved, escalated: totals.escalated + request.amount, rejected: totals.rejected }
  }
  return { approved: totals.approved, escalated: totals.escalated, rejected: totals.rejected + request.amount }
}

export function decideMonth(limits: Limits, start: Totals, requests: readonly Request[]): Totals {
  return requests.reduce((totals, request) => decideRequest(limits, totals, request), start)
}
