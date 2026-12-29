import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { runEndToEnd } from '@zodacjs/drt'
import { runSemantics } from '@zodacjs/drt/semantics'
import { loadApproved, loadRecorded, PORT, replay, unapproved } from '../replay/replay.ts'

const LEAN = fileURLToPath(new URL('../../../lean/', import.meta.url))
const SOURCE = fileURLToPath(new URL('../src/purchase.theorem.ts', import.meta.url))
const PROOFS = ['Golden/Purchase/Equiv.lean', 'Golden/Purchase/Properties.lean', 'Acceptance/Refactored/Equiv.lean']
const TIMED = ['Golden/Purchase/Equiv.lean', 'Golden/Purchase/Properties.lean']
const NODES = ['node', 'node22'] as const

export function countTheorems(text: string): number {
  return text.split('\n').filter((line) => /^(?:@\[[^\]]*\]\s*)*theorem\s/.test(line)).length
}

export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error('median needs at least one value')
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2
}

function proofSize(file: string): { lines: number; bytes: number; theorems: number } {
  const bytes = readFileSync(join(LEAN, file))
  const text = bytes.toString('utf8')
  return { lines: text.split('\n').length - (text.endsWith('\n') ? 1 : 0), bytes: bytes.length, theorems: countTheorems(text) }
}

function timeLean(file: string): number {
  const start = performance.now()
  const run = spawnSync('lake', ['env', 'lean', file], { cwd: LEAN, encoding: 'utf8' })
  const elapsed = performance.now() - start
  if (run.status !== 0) throw new Error(`lake env lean ${file} exited ${run.status}: ${run.stderr}${run.stdout}`)
  return elapsed
}

async function timed<T>(work: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now()
  const result = await work()
  return { result, ms: performance.now() - start }
}

async function main(): Promise<void> {
  const drt = await timed(() =>
    runEndToEnd({ source: SOURCE, astFile: join(LEAN, 'Golden/Purchase.ast.json'), leanProject: LEAN, runs: 1000, seed: 1, nodes: NODES }),
  )
  const semantics = await timed(() => runSemantics({ leanProject: LEAN, programs: 200, runs: 20, seed: 1, nodes: NODES }))
  const cases = loadRecorded()
  const differences = replay(cases, PORT)
  const report = {
    proofSize: Object.fromEntries(PROOFS.map((file) => [file, proofSize(file)])),
    proofTime: Object.fromEntries(TIMED.map((file) => [file, median([timeLean(file), timeLean(file), timeLean(file)])])),
    drt: {
      cases: drt.result.cases,
      ms: drt.ms,
      casesPerSecond: drt.result.cases / (drt.ms / 1000),
      disagreements: drt.result.disagreements.length,
    },
    semantics: {
      cases: semantics.result.cases,
      ms: semantics.ms,
      disagreements: semantics.result.disagreements.length,
      coverage: semantics.result.coverage,
    },
    replay: {
      cases: cases.length,
      differences: differences.length,
      notApproved: unapproved(differences, loadApproved()).length,
    },
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
}

const script = process.argv[1]
if (script !== undefined && import.meta.url === pathToFileURL(script).href) {
  await main()
}
