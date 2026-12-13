#!/usr/bin/env node
// Resolves a list of touched files into one scoped test run. Backs the
// `make step-test FILES="..."` target, the only verification gate available to
// implementer agents. Repo-wide gates (lint, typecheck, the full suites) are NOT
// run here; they belong to the gate agent at wave boundaries.
//
//   node .claude/scripts/resolve-step-test.mjs [--dry-run] <path1> <path2> ...
//
// Resolution per file:
//   1. A JS/TS test file is its own filter.
//   2. A JS/TS source file matches any test whose basename starts with its own
//      stem (`src/codec.ts` -> `codec.test.ts`, `codec.roundtrip.test.ts`),
//      searched within the file's feature directory and never above its package.
//   3. No match: the feature directory itself becomes the filter, logged loudly.
//      vitest exits non-zero when a filter matches no test file, so this never
//      reports success after running nothing.
//   4. A Lean file is checked by elaborating it: `lake build <Module>`. Its
//      theorems are its tests.
// All JS/TS filters go to one `vitest run` from the root, which owns the projects.

import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { binary, LEAN_DIR, LEAN_EXT_RE, leanModule, nearestWith, repoRelative, ROOT, SCRIPT_EXT_RE, TEST_FILE_RE } from './repo-layout.mjs'

const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', '.lake', '.cache'])
// Directories that name the layout, not the feature, so the walk goes past them.
const STRUCTURAL_DIRS = new Set(['lib', 'test', 'tests', '__tests__', 'src', 'unit'])

function collectTestFiles(relDir) {
  if (!existsSync(path.join(ROOT, relDir))) return []
  const out = []
  for (const entry of readdirSync(path.join(ROOT, relDir), { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...collectTestFiles(path.join(relDir, entry.name)))
    } else if (TEST_FILE_RE.test(entry.name)) {
      out.push(path.join(relDir, entry.name))
    }
  }
  return out
}

function featureDir(relFile, boundary) {
  let dir = path.dirname(relFile)
  while (dir !== boundary && dir !== '.' && STRUCTURAL_DIRS.has(path.basename(dir))) dir = path.dirname(dir)
  return dir
}

const argv = process.argv.slice(2)
const dryRun = argv.includes('--dry-run')
const inputs = argv.filter((a) => a !== '--dry-run')
if (inputs.length === 0) {
  console.error('Usage: node .claude/scripts/resolve-step-test.mjs [--dry-run] <path1> <path2> ...')
  process.exit(2)
}

const filters = new Set()
const modules = new Set()
const skipped = []
let untestable = 0

for (const input of inputs) {
  const rel = repoRelative(input)
  if (rel === null) {
    skipped.push(`${input} (outside the repo)`)
    continue
  }
  if (LEAN_EXT_RE.test(rel)) {
    const mod = leanModule(rel)
    if (mod) modules.add(mod)
    else skipped.push(`${rel} (a Lean file outside ${LEAN_DIR}/)`)
    continue
  }
  if (!SCRIPT_EXT_RE.test(rel)) {
    skipped.push(`${rel} (not a JS/TS or Lean file - no test target)`)
    untestable += 1
    continue
  }
  if (TEST_FILE_RE.test(rel)) {
    filters.add(rel)
    continue
  }
  const boundary = nearestWith(rel, 'package.json') ?? '.'
  const stem = path.basename(rel).replace(SCRIPT_EXT_RE, '')
  const feature = featureDir(rel, boundary)
  const siblings = collectTestFiles(feature).filter((t) => path.basename(t).split('.')[0] === stem)
  if (siblings.length > 0) {
    for (const t of siblings) filters.add(t)
  } else {
    console.info(`step-test: no test file matching '${stem}.*test*' under ${feature} - falling back to the whole directory '${feature}/' for ${rel}`)
    filters.add(`${feature}/`)
  }
}

for (const line of skipped) console.info(`step-test: skipping ${line}`)
// A step that only touches docs or config has no test target by design and
// relies on the gate; an unresolved JS/TS or Lean input still fails.
if (filters.size === 0 && modules.size === 0 && untestable === inputs.length) {
  console.info('step-test: no scoped tests - no input is a JS/TS or Lean file; the gate verifies this step.')
  process.exit(0)
}
if (filters.size === 0 && modules.size === 0) {
  console.error('step-test: nothing to run - no input resolved to a test.')
  process.exit(1)
}

// Console noise used to push the real failure past the agent's output cut-off,
// so only the failures plus the summary are printed, within a budget, summary last.
const OUTPUT_BUDGET = 8 * 1024
const SUMMARY_RE = /^\s*(Test Files|Tests|Errors|Duration)\s/
const FAILURE_START_RE = /(Failed Tests|Failed Suites|Unhandled Errors| FAIL )/
function condense(output, passed) {
  const lines = output.split('\n')
  const summary = lines.filter((l) => SUMMARY_RE.test(l)).join('\n')
  if (passed) return summary
  const budget = OUTPUT_BUDGET - summary.length
  const start = lines.findIndex((l) => FAILURE_START_RE.test(l))
  // No failure block means the runner itself broke (config, a filter matching nothing); the cause is at the end.
  const body = (
    start === -1
      ? output
      : lines
          .slice(start)
          .filter((l) => !SUMMARY_RE.test(l))
          .join('\n')
  ).trim()
  const shown = body.length > budget ? `${body.slice(0, budget)}\n[… ${body.length - budget} bytes cut]` : body
  return `${shown}\n\n${summary}`
}

const results = []
const NO_COLOR_ENV = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' }

if (filters.size > 0) {
  const vitest = binary('vitest')
  const args = ['run', ...filters]
  console.info(`\nstep-test: vitest ${args.join(' ')}`)
  if (dryRun) results.push({ label: 'vitest', detail: [...filters].join(', '), status: 0 })
  else if (!vitest) results.push({ label: 'vitest', detail: 'not installed; ask the user to run pnpm install', status: 1 })
  else {
    const run = spawnSync(vitest, args, { cwd: ROOT, encoding: 'utf8', env: NO_COLOR_ENV, maxBuffer: 256 * 1024 * 1024 })
    const status = run.error || run.status === null ? 1 : run.status
    if (run.error) console.error(`step-test: failed to run vitest: ${run.error.message}`)
    console.info(condense(`${run.stdout ?? ''}\n${run.stderr ?? ''}`, status === 0))
    results.push({ label: 'vitest', detail: [...filters].join(', '), status })
  }
}

if (modules.size > 0) {
  const args = ['build', ...modules]
  console.info(`\nstep-test: (cd ${LEAN_DIR} && lake ${args.join(' ')})`)
  if (dryRun) results.push({ label: 'lean', detail: [...modules].join(', '), status: 0 })
  else {
    const run = spawnSync('lake', args, { cwd: path.join(ROOT, LEAN_DIR), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    const status = run.error || run.status === null ? 1 : run.status
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim()
    console.info(
      status === 0
        ? output
            .split('\n')
            .filter((l) => /^(warning|error)/.test(l))
            .join('\n')
        : output.slice(-OUTPUT_BUDGET),
    )
    results.push({ label: 'lean', detail: [...modules].join(', '), status })
  }
}

console.info(`\nstep-test summary${dryRun ? ' (dry run - nothing executed)' : ''}:`)
for (const r of results) console.info(`  ${r.status === 0 ? 'PASS' : `FAIL (exit ${r.status})`}  ${r.label}  [${r.detail}]`)
process.exit(results.some((r) => r.status !== 0) ? 1 : 0)
