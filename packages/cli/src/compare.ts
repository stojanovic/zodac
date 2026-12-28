import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { inspect } from 'node:util'
import type { Example, PortReport } from '@zodac/drt/port'
import type { Command } from './args.ts'

const shown = (value: unknown): string => inspect(value, { depth: null, breakLength: Number.POSITIVE_INFINITY, compact: true, maxArrayLength: null })

const sideText = (outcome: Example['original']): string =>
  'value' in outcome ? shown(outcome.value) : `threw ${outcome.error instanceof Error ? String(outcome.error) : shown(outcome.error)}`

const exampleText = ({ input, original, port, expected, at }: Example): readonly string[] => [
  `    input     ${shown(input)}`,
  ...(expected === undefined ? [] : [`    expected  ${sideText(expected)}`]),
  `    original  ${sideText(original)}`,
  `    port      ${sideText(port)}`,
  ...(at === undefined ? [] : [`    first at  ${at.path}: ${at.other} ${shown(at.values[0])}, port ${shown(at.values[1])}`]),
]

type Row = { readonly name: string; readonly count: number; readonly because?: string; readonly smallest?: Example; readonly note?: string }

/** The report as text. It never says "the same": no difference found is evidence and no proof. */
export function compareText({ seed, inputs, equal, refused, named, unexplained, judged, cases }: PortReport): string {
  const lines: string[] = []
  const different = cases.filter(({ verdict }) => verdict !== 'equal')
  if (cases.length > 0) lines.push(`${cases.length - different.length} of ${cases.length} fixed cases are equal`)
  for (const each of different) lines.push(`  ${each.name}: ${each.verdict}`, ...exampleText(each))
  const isUnseen = ({ name, count }: { readonly name: string; readonly count: number }) => count === 0 && !cases.some(({ verdict }) => verdict === name)
  const rows: readonly Row[] = [
    { name: 'equal', count: equal },
    ...(refused === undefined ? [] : [{ name: 'both threw', ...refused }]),
    ...named.map((each) => (isUnseen(each) ? { ...each, note: 'no input got this name: remove it, or draw inputs that fit it and no earlier name' } : each)),
    ...(judged?.wrong === undefined ? [] : [{ name: 'wrong', ...judged.wrong }]),
    ...(unexplained === undefined ? [] : [{ name: 'unexplained', ...unexplained }]),
  ]
  const width = Math.max(...rows.map(({ name }) => name.length))
  lines.push(`${inputs} random inputs, seed ${seed}`)
  for (const row of rows) {
    lines.push(`  ${row.name.padEnd(width)}  ${String(row.count).padStart(String(inputs).length)}`)
    for (const text of [row.because, row.note]) if (text !== undefined) lines.push(`    ${text}`)
    if (row.smallest !== undefined) lines.push(...exampleText(row.smallest))
  }
  if (judged !== undefined) lines.push(`'expected' knew the right result of ${judged.count} of ${inputs} random inputs`)
  return `${lines.join('\n')}\n`
}

/** Why a report is no pass, or undefined when it is one. */
export function compareFailure({ inputs, equal, refused, named, unexplained, judged, cases }: PortReport): string | undefined {
  const has = (wanted: string): boolean => cases.some(({ verdict }) => verdict === wanted)
  if (has('wrong') || judged?.wrong !== undefined) return "The port gives a result that 'expected' says is wrong. Correct the port, or 'expected'."
  if (judged?.count === 0) return `'expected' knew no result of any of the ${inputs} random inputs, so it checked nothing. Draw inputs it knows, or remove it.`
  if (has('unexplained') || unexplained !== undefined) {
    return "The two sides differ. Correct the port, or give the difference a name under 'differences' when it is expected."
  }
  if (equal === 0 && named.every(({ count }) => count === 0) && refused !== undefined) {
    return `Both sides threw on all ${inputs} random inputs, so nothing was compared. Draw inputs they accept.`
  }
  return undefined
}

export async function compareFiles({ file, runs, seed }: Extract<Command, { command: 'compare' }>): Promise<number> {
  const path = resolve(file)
  if (!existsSync(path)) throw new Error(`there is no file ${file}`)
  // Loaded here, not at the top: it pulls in fast-check, which help never needs.
  const { comparePort, comparisonOf } = await import('@zodac/drt/port')
  const { comparison } = (await import(pathToFileURL(path).href)) as { readonly comparison?: unknown }
  const progress = (done: number) => void process.stderr.write(`${done} of ${runs} random inputs compared\n`)
  const report = comparePort(comparisonOf(comparison), { runs, seed: seed ?? Math.floor(Math.random() * 2 ** 31), progress })
  process.stdout.write(compareText(report))
  const failure = compareFailure(report)
  if (failure !== undefined) process.stdout.write(`${failure}\n`)
  return failure === undefined ? 0 : 1
}
