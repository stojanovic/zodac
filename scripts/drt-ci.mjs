#!/usr/bin/env node
// The deep run in CI: DRT on every module of zodac.config.json, the semantics run, the random programs
// (packages/cli/src/programs/main.ts: `check` on a push, `sample` on a new seed in the weekly run), then the property
// tests, the mutation run and the report. Both workflows run this script.
import { spawnSync } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const CLI = ['node', 'packages/cli/src/main.ts']
const PROGRAMS = ['node', 'packages/cli/src/programs/main.ts']

// The commands run from the repo root, where zodac.config.json lives, so the relative paths below resolve there.
const ROOT = fileURLToPath(new URL('..', import.meta.url))

export const CONFIG = 'zodac.config.json'

// The project form, not one single-file drt per module: only it hands the frontend the config's module map, without
// which a module that imports another is rejected before any comparison runs.
// verify comes last, so the log ends with one report that holds every result saved before it.
export function commands({ runs, programs, semanticsRuns, base, weeklySeed }) {
  const against = base === undefined ? [] : ['--base', base]
  const seed = weeklySeed === undefined ? [] : ['--seed', String(weeklySeed)]
  const mutateRuns = weeklySeed === undefined ? [] : ['--runs', '1000']
  const randomPrograms = weeklySeed === undefined ? ['check'] : ['sample', '--programs', '2000', ...seed]
  return [
    [...CLI, 'drt', '--config', CONFIG, '--runs', String(runs)],
    [...CLI, 'semantics', '--programs', String(programs), '--runs', String(semanticsRuns)],
    [...PROGRAMS, ...randomPrograms],
    [...CLI, 'test', '--config', CONFIG, ...seed],
    [...CLI, 'mutate', '--config', CONFIG, ...against, ...mutateRuns, ...seed],
    [...CLI, 'verify', '--config', CONFIG, ...against],
  ]
}

export function runAll(list, run) {
  return list.map((command) => run(command)).every(Boolean)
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
      base: { type: 'string' },
      weekly: { type: 'boolean', default: false },
    },
  })
  return {
    runs: positiveInteger(values, 'runs'),
    programs: positiveInteger(values, 'programs'),
    semanticsRuns: positiveInteger(values, 'semantics-runs'),
    // GitHub sends all zeros as the commit before the first push of a branch.
    base: /[^0]/.test(values.base ?? '') ? values.base : undefined,
    weekly: values.weekly,
  }
}

function runCommand([command, ...args]) {
  console.log(`\n$ ${[command, ...args].join(' ')}`)
  const { status, error } = spawnSync(command, args, { stdio: 'inherit', cwd: ROOT })
  if (error) console.error(error.message)
  return status === 0
}

function main(argv) {
  const { weekly, ...options } = parseOptions(argv)
  const weeklySeed = weekly ? randomInt(2 ** 31) : undefined
  if (!runAll(commands({ ...options, weeklySeed }), runCommand)) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
