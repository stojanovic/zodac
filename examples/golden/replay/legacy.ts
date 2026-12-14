// The approval rule as it ran before the port, in floating-point dollars. Replay compares the port against the
// outputs it recorded in recorded.json; it is not a theorem file and never compiles to Lean.

export type LegacyLimits = { readonly autoApprove: number; readonly hard: number }

export type LegacyTotals = { readonly approved: number; readonly escalated: number; readonly rejected: number }

export type LegacyRequest = { readonly id: number; readonly amount: number }

export function decideMonthLegacy(limits: LegacyLimits, start: LegacyTotals, requests: readonly LegacyRequest[]): LegacyTotals {
  const totals = { ...start }
  for (const request of requests) {
    const after = totals.approved + totals.escalated + request.amount
    if (after <= limits.autoApprove) totals.approved += request.amount
    else if (after <= limits.hard) totals.escalated += request.amount
    else totals.rejected += request.amount
  }
  return totals
}
