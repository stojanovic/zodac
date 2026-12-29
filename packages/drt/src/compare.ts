import { decode, encode } from '@zodacjs/codec'
import type { Call, Outcome } from './protocol.ts'

export type Disagreement = {
  readonly call: Call
  readonly function: string
  readonly args: string
  readonly outcomes: Readonly<Record<string, Outcome>>
}

// An error is never agreement: a subset function does not fail on a well-typed input. A call with `then` agrees only on
// a list with one result per argument list, so sides that skipped the applications cannot agree on what was not run.
function agree(call: Call, outcomes: readonly Outcome[]): boolean {
  const [first] = outcomes
  if (first?.kind !== 'ok' || !outcomes.every((outcome) => outcome.kind === 'ok' && outcome.value === first.value)) return false
  if (call.then === undefined) return true
  const applied = decode(first.value)
  return Array.isArray(applied) && applied.length === call.then.length
}

export function compare(calls: readonly Call[], sides: Readonly<Record<string, readonly Outcome[]>>): readonly Disagreement[] {
  const entries = Object.entries(sides)
  if (entries.length < 2) throw new Error(`compare needs at least two sides, got ${entries.length}`)
  for (const [name, outcomes] of entries) {
    if (outcomes.length !== calls.length) throw new Error(`side ${name} has ${outcomes.length} outcomes for ${calls.length} calls`)
  }
  return calls.flatMap((call, index) => {
    const at = entries.map(([name, outcomes]): [string, Outcome] => [name, outcomes[index] as Outcome])
    const outcomes = at.map(([, outcome]) => outcome)
    if (agree(call, outcomes)) return []
    return [{ call, function: call.function, args: encode(call.args), outcomes: Object.fromEntries(at) }]
  })
}
