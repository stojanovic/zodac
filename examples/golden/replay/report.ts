import { writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Totals } from '../src/purchase.theorem.ts'
import { fromCents } from './convert.ts'
import type { LegacyTotals } from './legacy.ts'
import { type Approval, type Difference, isApproved, loadApproved, loadRecorded, PORT, type RecordedCase, replay, unapproved } from './replay.ts'

export type ReportInput = {
  readonly cases: readonly RecordedCase[]
  readonly differences: readonly Difference[]
  readonly approved: ReadonlyMap<string, Approval>
}

function dollarTotals(totals: LegacyTotals): string {
  return `approved ${totals.approved}, escalated ${totals.escalated}, rejected ${totals.rejected}`
}

function centTotals(totals: Totals): string {
  return dollarTotals({
    approved: fromCents(totals.approved),
    escalated: fromCents(totals.escalated),
    rejected: fromCents(totals.rejected),
  })
}

function inputs(recorded: RecordedCase): string {
  const requests = recorded.requests.map((request) => `#${request.id} ${request.amount}`).join(', ')
  return `limits ${recorded.limits.autoApprove}/${recorded.limits.hard}; start ${dollarTotals(recorded.start)}; requests ${requests}`
}

function approvalCell(difference: Difference, approved: ReadonlyMap<string, Approval>): string {
  const approval = approved.get(difference.id)
  if (approval === undefined) return 'not approved'
  if (!isApproved(difference, approved)) return `not approved: the approval was for port output ${centTotals(approval.port)}`
  return approval.reason
}

export function renderReport(input: ReportInput): string {
  const byId = new Map(input.cases.map((recorded) => [recorded.id, recorded]))
  const rows = input.differences.map((difference) => {
    const recorded = byId.get(difference.id)
    const cells = [
      difference.id,
      recorded === undefined ? 'unknown case' : inputs(recorded),
      centTotals(difference.expected),
      centTotals(difference.actual),
      approvalCell(difference, input.approved),
    ]
    return `| ${cells.join(' | ')} |`
  })
  return [
    '# Replay differences',
    '',
    'Amounts in dollars. Recorded is the old floating-point implementation; port is the cents implementation.',
    '',
    '| id | inputs | recorded | port | approval |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n')
}

function main(args: readonly string[]): number {
  const outAt = args.indexOf('--out')
  const out = outAt === -1 ? fileURLToPath(new URL('report.md', import.meta.url)) : args[outAt + 1]
  if (out === undefined) throw new Error('--out needs a file path')
  const cases = loadRecorded()
  const differences = replay(cases, PORT)
  const approved = loadApproved()
  writeFileSync(out, renderReport({ cases, differences, approved }))
  const pending = unapproved(differences, approved).length
  process.stdout.write(`${differences.length} differences, ${pending} not approved\n`)
  return pending === 0 ? 0 : 1
}

const script = process.argv[1]
if (script !== undefined && import.meta.url === pathToFileURL(script).href) {
  process.exitCode = main(process.argv.slice(2))
}
