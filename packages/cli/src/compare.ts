import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, parse, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { inspect } from 'node:util'
import type { Example, PortReport } from '@zodacjs/drt/port'
import type { Command } from './args.ts'

/** How many items of a list the screen shows. A report file has them all. */
const SHORT = 5

type Length = { readonly items: number | null }

const shown = (value: unknown, { items }: Length): string =>
  inspect(value, { depth: null, breakLength: Number.POSITIVE_INFINITY, compact: true, maxArrayLength: items })

const sideText = (outcome: Example['original'], length: Length): string =>
  'value' in outcome ? shown(outcome.value, length) : `threw ${outcome.error instanceof Error ? String(outcome.error) : shown(outcome.error, length)}`

const exampleText = ({ input, original, port, expected, at }: Example, length: Length): readonly string[] => [
  `    input     ${shown(input, length)}`,
  ...(expected === undefined ? [] : [`    expected  ${sideText(expected, length)}`]),
  `    original  ${sideText(original, length)}`,
  `    port      ${sideText(port, length)}`,
  ...(at === undefined ? [] : [`    first at  ${at.path}: ${at.other} ${shown(at.values[0], length)}, port ${shown(at.values[1], length)}`]),
]

type Row = { readonly name: string; readonly count: number; readonly because?: string; readonly smallest?: Example; readonly note?: string }

/** The report as text. It never says "the same": no difference found is evidence and no proof. */
export function compareText(report: PortReport, length: Length = { items: null }): string {
  const { seed, inputs, equal, refused, named, unexplained, judged, cases } = report
  const lines: string[] = []
  const different = cases.filter(({ verdict }) => verdict !== 'equal')
  if (cases.length > 0) lines.push(`${cases.length - different.length} of ${cases.length} fixed cases are equal`)
  for (const each of different) lines.push(`  ${each.name}: ${each.verdict}`, ...exampleText(each, length))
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
    if (row.smallest !== undefined) lines.push(...exampleText(row.smallest, length))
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

type Compare = Extract<Command, { command: 'compare' }>

const newSeed = (): number => Math.floor(Math.random() * 2 ** 31)

/** `report.txt` with seed 7 is `report-7.txt`, so that several seeds do not write one file. */
function reportOf(report: string, seed: number): string {
  const { dir, name, ext } = parse(report)
  return join(dir, `${name}-${seed}${ext}`)
}

/** One process for each seed, as many at a time as the machine has cores. The outputs come in the order of the seeds. */
async function compareSeeds({ file, runs, seed = newSeed(), seeds, report }: Compare): Promise<number> {
  const [, main = ''] = process.argv
  const run = (each: number): Promise<{ readonly text: string; readonly code: number }> =>
    new Promise((done, failed) => {
      const reported = report === undefined ? [] : ['--report', reportOf(report, each)]
      const args = [...process.execArgv, main, 'compare', file, '--runs', `${runs}`, '--seed', `${each}`, ...reported]
      const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] })
      let text = ''
      child.stdout.setEncoding('utf8').on('data', (part: string) => (text += part))
      child.on('error', failed)
      child.on('close', (code) => done({ text, code: code ?? 2 }))
    })
  const results: { readonly text: string; readonly code: number }[] = []
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < seeds) {
      const i = next
      next += 1
      results[i] = await run(seed + i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(seeds, availableParallelism()) }, worker))
  process.stdout.write(results.map(({ text }) => text).join('\n'))
  const passed = results.filter(({ code }) => code === 0).length
  process.stdout.write(`\n${passed} of ${seeds} seeds passed\n`)
  return Math.max(...results.map(({ code }) => code))
}

export async function compareFiles(command: Compare): Promise<number> {
  const { file, runs, seed, seeds, report: reportFile } = command
  const path = resolve(file)
  if (!existsSync(path)) throw new Error(`there is no file ${file}`)
  if (seeds > 1) return compareSeeds(command)
  // Loaded here, not at the top: it pulls in fast-check, which help never needs.
  const { comparePort, comparisonOf } = await import('@zodacjs/drt/port')
  const { comparison } = (await import(pathToFileURL(path).href)) as { readonly comparison?: unknown }
  const progress = (done: number) => void process.stderr.write(`${done} of ${runs} random inputs compared\n`)
  const report = comparePort(comparisonOf(comparison), { runs, seed: seed ?? newSeed(), progress })
  const failure = compareFailure(report)
  const verdict = failure === undefined ? '' : `${failure}\n`
  const [short, full] = [compareText(report, { items: SHORT }), compareText(report)]
  process.stdout.write(short)
  if (reportFile !== undefined) {
    writeFileSync(reportFile, full + verdict)
    process.stdout.write(`The full report is in ${reportFile}\n`)
  } else if (short !== full) process.stdout.write('Long lists are shortened. --report <file> writes them in full.\n')
  process.stdout.write(verdict)
  return failure === undefined ? 0 : 1
}
