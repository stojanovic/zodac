#!/usr/bin/env node
// What DRT covers in CI: every module of zodac.config.json, then the semantics run. Both workflows run this script.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const CLI = ['node', 'packages/cli/src/main.ts']

// The commands run from the repo root, where zodac.config.json lives, so the relative paths below resolve there.
const ROOT = fileURLToPath(new URL('..', import.meta.url))

export const CONFIG = 'zodac.config.json'

// The project form, not one single-file drt per module: only it hands the frontend the config's module map, without
// which a module that imports another is rejected before any comparison runs.
export function commands({ runs, programs, semanticsRuns }) {
  return [
    [...CLI, 'drt', '--config', CONFIG, '--runs', String(runs)],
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
    const { status, error } = spawnSync(command, args, { stdio: 'inherit', cwd: ROOT })
    if (error) console.error(error.message)
    if (status !== 0) failed = true
  }
  if (failed) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
