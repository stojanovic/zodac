import type { Outcome } from './run.ts'
import type { Tally } from './shares.ts'

type Counts = Tally[string]

const HEADER = ['shape', 'written', 'proven', 'unproven', 'blocked', 'over time', 'share']

export function tallyOf(outcomes: readonly Outcome[]): Tally {
  const tally = new Map<string, Counts>()
  const add = (shape: string, column: keyof Counts) => {
    const counts = tally.get(shape) ?? { proven: 0, unproven: 0, blocked: 0, timeout: 0 }
    tally.set(shape, { ...counts, [column]: counts[column] + 1 })
  }
  for (const outcome of outcomes) {
    if (outcome.kind === 'judged') for (const { shape, status } of outcome.functions) add(shape, status)
    if (outcome.kind === 'timeout') for (const shape of outcome.shapes) add(shape, 'timeout')
  }
  return Object.fromEntries(tally)
}

/** Rounded down, so that 100 means every judged function is proven. Undefined when none was judged. */
function percentage({ proven, unproven, timeout }: Counts): number | undefined {
  const judged = proven + unproven + timeout
  return judged === 0 ? undefined : Math.floor((proven * 100) / judged)
}

export function programReport(run: { seed: number; programs: number; seconds: number; tally: Tally }): string {
  const rows = Object.entries(run.tally)
    .map(([shape, counts]) => ({ shape, counts, share: percentage(counts) }))
    .toSorted((a, b) => (a.share ?? 101) - (b.share ?? 101) || (a.shape < b.shape ? -1 : 1))
    .map(({ shape, counts: { proven, unproven, blocked, timeout }, share }) => [
      shape,
      ...[proven + unproven + blocked + timeout, proven, unproven, blocked, timeout].map(String),
      share === undefined ? '-' : `${share}%`,
    ])
  const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`
  return [`seed ${run.seed}, ${counted(run.programs, 'program')}`, '', ...aligned([HEADER, ...rows]), '', counted(run.seconds, 'second'), ''].join('\n')
}

function aligned(rows: readonly (readonly string[])[]): readonly string[] {
  const widths = HEADER.map((_, column) => Math.max(...rows.map((row) => row[column]?.length ?? 0)))
  return rows.map((row) => row.map((cell, i) => (i === 0 ? cell.padEnd(widths[i] ?? 0) : cell.padStart(widths[i] ?? 0))).join('  '))
}
