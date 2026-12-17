#!/usr/bin/env node
// What DRT covers in CI. Both workflows run this script, so the list lives in one place.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const CLI = ['node', 'packages/cli/src/main.ts']

const DRT_TARGETS = [
  ['examples/golden/src/purchase.theorem.ts', 'Golden.Purchase'],
  ['examples/golden/src/decision.theorem.ts', 'Golden.Decision'],
  ['examples/golden/src/ledger.theorem.ts', 'Golden.Ledger'],
  ['examples/golden/fixtures/refactored.theorem.ts', 'Acceptance.Refactored'],
]

export function commands({ runs, programs, semanticsRuns }) {
  return [
    ...DRT_TARGETS.map(([file, module]) => [...CLI, 'drt', file, '--module', module, '--runs', String(runs)]),
    [...CLI, 'semantics', '--programs', String(programs), '--runs', String(semanticsRuns)],
  ]
}

function positiveInteger(values, option) {
  const value = values[option]
  if (value === undefined) throw new Error(`missing --${option} <n>`)
  if (!/^[1-9]\d*$/.test(value)) throw new Error(`invalid --${option} '${value}': use a positive integer`)
  return Number(value)
}

export function parseOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      runs: { type: 'string' },
      programs: { type: 'string' },
      'semantics-runs': { type: 'string' },
    },
  })
  return {
    runs: positiveInteger(values, 'runs'),
    programs: positiveInteger(values, 'programs'),
    semanticsRuns: positiveInteger(values, 'semantics-runs'),
  }
}

function main(argv) {
  let failed = false
  for (const [command, ...args] of commands(parseOptions(argv))) {
    console.log(`\n$ ${[command, ...args].join(' ')}`)
    const { status, error } = spawnSync(command, args, { stdio: 'inherit' })
    if (error) console.error(error.message)
    if (status !== 0) failed = true
  }
  if (failed) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
