import fc from 'fast-check'
import type { Limits, Request, Totals } from '../src/purchase.theorem.ts'

type DecideRequest = (limits: Limits, totals: Totals, request: Request) => Totals
type DecideMonth = (limits: Limits, start: Totals, requests: readonly Request[]) => Totals

const amount = fc.bigInt({ min: 0n, max: 200000n })

export const limitsArbitrary: fc.Arbitrary<Limits> = fc.record({ autoApprove: amount, hard: amount })
export const totalsArbitrary: fc.Arbitrary<Totals> = fc.record({ approved: amount, escalated: amount, rejected: amount })
export const requestArbitrary: fc.Arbitrary<Request> = fc.record({ id: amount, amount })

function sameTotals(a: Totals, b: Totals): boolean {
  return a.approved === b.approved && a.escalated === b.escalated && a.rejected === b.rejected
}

export function exactTiersAt(decideRequest: DecideRequest): (limits: Limits, totals: Totals, request: Request) => boolean {
  return (limits, totals, request) => {
    const after = totals.approved + totals.escalated + request.amount
    const decided = decideRequest(limits, totals, request)
    if (after <= limits.autoApprove) return sameTotals(decided, { ...totals, approved: totals.approved + request.amount })
    if (after <= limits.hard) return sameTotals(decided, { ...totals, escalated: totals.escalated + request.amount })
    return sameTotals(decided, { ...totals, rejected: totals.rejected + request.amount })
  }
}

export function exactTiers(decideRequest: DecideRequest): fc.IPropertyWithHooks<[Limits, Totals, Request]> {
  return fc.property(limitsArbitrary, totalsArbitrary, requestArbitrary, exactTiersAt(decideRequest))
}

export function conservation(decideMonth: DecideMonth): fc.IPropertyWithHooks<[Limits, Totals, Request[]]> {
  return fc.property(limitsArbitrary, totalsArbitrary, fc.array(requestArbitrary, { maxLength: 20 }), (limits, start, requests) => {
    const end = decideMonth(limits, start, requests)
    const requested = requests.reduce((sum, request) => sum + request.amount, 0n)
    return end.approved + end.escalated + end.rejected === start.approved + start.escalated + start.rejected + requested
  })
}
