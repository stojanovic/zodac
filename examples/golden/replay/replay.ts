import { readFileSync } from 'node:fs'
import { decideMonth, type Totals } from '../src/purchase.theorem.ts'
import { recordedCents, toCents } from './convert.ts'
import type { LegacyLimits, LegacyRequest, LegacyTotals } from './legacy.ts'

export type Port = { readonly decideMonth: typeof decideMonth; readonly toCents: (dollars: number) => bigint }

export const PORT: Port = { decideMonth, toCents }

export type RecordedCase = {
  readonly id: string
  readonly limits: LegacyLimits
  readonly start: LegacyTotals
  readonly requests: readonly LegacyRequest[]
  readonly output: LegacyTotals
}

export type Difference = { readonly id: string; readonly expected: Totals; readonly actual: Totals }

function readBeside(name: string): unknown {
  return JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
}

export function loadRecorded(): readonly RecordedCase[] {
  return (readBeside('recorded.json') as { cases: RecordedCase[] }).cases
}

function totalsIn(totals: LegacyTotals, cents: (dollars: number) => bigint): Totals {
  return { approved: cents(totals.approved), escalated: cents(totals.escalated), rejected: cents(totals.rejected) }
}

function sameTotals(a: Totals, b: Totals): boolean {
  return a.approved === b.approved && a.escalated === b.escalated && a.rejected === b.rejected
}

export function replay(cases: readonly RecordedCase[], port: Port): readonly Difference[] {
  return cases.flatMap((recorded) => {
    const limits = { autoApprove: port.toCents(recorded.limits.autoApprove), hard: port.toCents(recorded.limits.hard) }
    const requests = recorded.requests.map((request) => ({ id: BigInt(request.id), amount: port.toCents(request.amount) }))
    const actual = port.decideMonth(limits, totalsIn(recorded.start, port.toCents), requests)
    const expected = totalsIn(recorded.output, recordedCents)
    return sameTotals(expected, actual) ? [] : [{ id: recorded.id, expected, actual }]
  })
}

/** An approval covers one case and the exact port output the policy owner saw, in cents. */
export type Approval = { readonly reason: string; readonly port: Totals }

type ApprovedEntry = { id: string; reason: string; port: { approved: string; escalated: string; rejected: string } }

// BigInt('') is 0n and BigInt('0x10') is 16n, so a hand-edited approval is checked before it is read.
function cents(id: string, text: string): bigint {
  if (!/^-?(0|[1-9][0-9]*)$/.test(text)) throw new Error(`approved.json: ${id} has port total "${text}", which is not a whole number of cents`)
  return BigInt(text)
}

export function loadApproved(): ReadonlyMap<string, Approval> {
  const { approved } = readBeside('approved.json') as { approved: ApprovedEntry[] }
  return new Map(
    approved.map(({ id, reason, port }) => [
      id,
      { reason, port: { approved: cents(id, port.approved), escalated: cents(id, port.escalated), rejected: cents(id, port.rejected) } },
    ]),
  )
}

export function isApproved(difference: Difference, approved: ReadonlyMap<string, Approval>): boolean {
  const approval = approved.get(difference.id)
  return approval !== undefined && sameTotals(approval.port, difference.actual)
}

export function unapproved(differences: readonly Difference[], approved: ReadonlyMap<string, Approval>): readonly Difference[] {
  return differences.filter((difference) => !isApproved(difference, approved))
}
