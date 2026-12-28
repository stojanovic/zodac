import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { parseArgs as parseNodeArgs } from 'node:util'
import { UsageError } from '../args.ts'
import { announcedNodes } from '../nodes.ts'
import { generateProgram } from './generate.ts'
import { type Program, printProgram } from './program.ts'
import { loadPrograms, saveProgram } from './regressions.ts'
import { programReport, tallyOf } from './report.ts'
import { acceptedLeanWords, type Outcome, type Runnable, type RunOptions, runPrograms } from './run.ts'
import { fallen, parseShares, renderShares, type Shares, sharesOf, updated } from './shares.ts'
import { shrink } from './shrink.ts'

const USAGE = `usage:
  pnpm programs check [--lean-project <dir>]
  pnpm programs sample --programs <n> --seed <n> [--lean-project <dir>]
  pnpm programs update [--programs <n>] [--seed <n>] [--decision <id>]`

const DIR = resolve(process.env['ZODAC_PROGRAMS_DIR'] ?? join(import.meta.dirname, '../../programs'))
const SHARES = join(DIR, 'shares.json')
const REGRESSIONS = join(DIR, 'regressions')
const LEAN = resolve(import.meta.dirname, '../../../../lean')

const RUNS = 50
const TIME_LIMIT_MS = 120_000
const MAX_WORKERS = 8
const MAX_SHRUNK = 3

const OPTIONS = {
  check: ['lean-project'],
  sample: ['programs', 'seed', 'lean-project'],
  update: ['programs', 'seed', 'decision'],
} as const

type Request = {
  readonly command: keyof typeof OPTIONS
  readonly lean: string
  readonly programs: number | undefined
  readonly seed: number | undefined
  readonly decision: string | undefined
}
type Failure = Extract<Outcome, { readonly detail: string }>

const print = (text: string): void => void process.stdout.write(`${text}\n`)

function parseOptions(argv: readonly string[]) {
  try {
    return parseNodeArgs({
      args: [...argv],
      allowPositionals: true,
      options: { programs: { type: 'string' }, seed: { type: 'string' }, decision: { type: 'string' }, 'lean-project': { type: 'string' } },
    })
  } catch (error) {
    // node:util parseArgs throws only TypeError.
    throw new UsageError((error as Error).message)
  }
}

function integerOption(option: string, value: string | undefined, min: number): number | undefined {
  if (value === undefined) return undefined
  const parsed = /^\d+$/.test(value) ? Number(value) : Number.NaN
  if (!Number.isSafeInteger(parsed) || parsed < min) throw new UsageError(`invalid --${option} '${value}': use a whole number from ${min} up`)
  return parsed
}

function parseRequest(argv: readonly string[]): Request {
  const { values, positionals } = parseOptions(argv)
  const [given, ...rest] = positionals
  if (given === undefined) throw new UsageError(`missing command\n${USAGE}`)
  const command = (['check', 'sample', 'update'] as const).find((each) => each === given)
  if (command === undefined) throw new UsageError(`unknown command '${given}'\n${USAGE}`)
  if (rest.length > 0) throw new UsageError(`unexpected argument '${rest[0]}'`)
  const allowed: readonly string[] = OPTIONS[command]
  const other = Object.keys(values).find((option) => !allowed.includes(option))
  if (other !== undefined) throw new UsageError(`--${other} does not apply to ${command}`)
  if (values.decision?.trim() === '') throw new UsageError('missing the id of the decision after --decision')
  return {
    command,
    lean: resolve(values['lean-project'] ?? LEAN),
    programs: integerOption('programs', values.programs, 1),
    seed: integerOption('seed', values.seed, 0),
    decision: values.decision,
  }
}

function committedShares({ command }: Request): Shares | undefined {
  if (command === 'sample') return undefined
  if (existsSync(SHARES)) return parseShares(readFileSync(SHARES, 'utf8'))
  if (command === 'update') return undefined
  throw new Error(`there is no ${SHARES}: write it with pnpm programs update --programs <n> --seed <n>`)
}

/** Proofs that take too long only count in the report. Without a comparison with Node nothing is known of the program. */
const isFailure = (outcome: Outcome): outcome is Failure => (outcome.kind === 'timeout' ? !outcome.isCompared : outcome.kind !== 'judged')

const runnable = (program: Program, id: string): Runnable => ({
  id,
  source: printProgram(program),
  shapes: Object.fromEntries(program.functions.map(({ name, shape }) => [name, shape])),
})

/** Whether every word Lean keeps is refused as a name, and every saved failure is still repaired. */
async function knownFailuresPass(options: RunOptions): Promise<boolean> {
  const words = acceptedLeanWords()
  for (const word of words) print(`'${word}' is a word Lean keeps for itself, and the frontend accepts it as a name`)
  const saved = loadPrograms(REGRESSIONS)
  if (saved.length === 0) return words.length === 0
  const outcomes = await runPrograms(
    saved.map(({ source }, i) => ({ id: `Saved${i}`, source, shapes: {} })),
    options,
  )
  const failed = outcomes.flatMap((outcome, i) => (outcome.kind === 'judged' ? [] : [{ outcome, file: saved[i]?.file ?? '' }]))
  for (const { outcome, file } of failed) print(`${basename(file)}: ${outcome.kind}\n${outcome.detail}\n`)
  print(`${saved.length - failed.length} of ${saved.length} saved failures pass`)
  return words.length === 0 && failed.length === 0
}

async function shrinkAndSave(program: Program, failure: Failure, options: RunOptions): Promise<void> {
  let smallest = failure
  const small = await shrink(program, async (smaller) => {
    const [outcome] = await runPrograms([runnable(smaller, failure.id)], options)
    if (outcome === undefined || !isFailure(outcome) || outcome.kind !== failure.kind) return false
    smallest = outcome
    return true
  })
  const { kind, detail } = smallest
  const source = printProgram(small)
  print(`saved in ${saveProgram(REGRESSIONS, { source, kind, detail })}\n${kind}: ${detail}\n\n${source}`)
}

async function run(request: Request): Promise<number> {
  const before = committedShares(request)
  const programs = request.programs ?? before?.programs
  const seed = request.seed ?? before?.seed
  if (programs === undefined) throw new UsageError(`missing --programs <n> for ${request.command}`)
  if (seed === undefined) throw new UsageError(`missing --seed <n> for ${request.command}`)

  const start = performance.now()
  const nodes = announcedNodes().map(({ name }) => name)
  const options = {
    lean: request.lean,
    workers: Math.min(availableParallelism(), MAX_WORKERS),
    timeLimitMs: TIME_LIMIT_MS,
    runs: RUNS,
    seed,
    nodes,
    progress: print,
  }
  const knownPass = await knownFailuresPass(options)

  const generated = Array.from({ length: programs }, (_, index) => generateProgram(seed, index))
  const outcomes = await runPrograms(
    generated.map((program, index) => runnable(program, `Program${index}`)),
    options,
  )
  const failures = outcomes.flatMap((outcome, index) => (isFailure(outcome) ? [{ index, outcome }] : []))
  const shrinkable = failures.filter(({ outcome }) => outcome.kind !== 'timeout').slice(0, MAX_SHRUNK)
  for (const failure of failures) {
    const { index, outcome } = failure
    print(`program ${index} of seed ${seed}: ${outcome.kind}`)
    if (outcome.kind === 'timeout') print(outcome.detail)
    if (shrinkable.includes(failure)) await shrinkAndSave(generated[index] as Program, outcome, options)
  }

  const tally = tallyOf(outcomes)
  const shapes = sharesOf(tally)
  const passed = knownPass && failures.length === 0
  // A failed program is missing from the tally, so its shapes would seem to have fallen.
  const fell = request.command === 'check' && passed ? fallen(before?.shapes ?? {}, shapes) : []
  for (const { text } of fell) print(text)
  if (request.command === 'check' && !passed) print('the shares were not compared, because of the failures above')
  process.stdout.write(programReport({ seed, programs, seconds: Math.round((performance.now() - start) / 1000), tally }))

  if (!passed || fell.length > 0) return 1
  if (request.command === 'update') {
    const text = renderShares(updated(before, { seed, programs, shapes }, request.decision))
    mkdirSync(DIR, { recursive: true })
    writeFileSync(SHARES, text)
  }
  return 0
}

// Exit 1 means a program failed or a share fell. A usage error or a failure of the tooling exits 2.
try {
  process.exitCode = await run(parseRequest(process.argv.slice(2)))
} catch (error) {
  process.stderr.write(`programs: ${(error as Error).message}\n`)
  process.exitCode = 2
}
