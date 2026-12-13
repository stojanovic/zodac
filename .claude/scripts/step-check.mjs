#!/usr/bin/env node
// Formats, lints and type-checks exactly the files an implementer touched. Backs
// `make step-check FILES="..."`, the companion to step-test: step-test only
// receives a step's test files, so the checks here run on the full
// created/modified list. Nothing outside FILES is fixed or reported:
// parallel implementers share one working tree.
//
//   node .claude/scripts/step-check.mjs <path1> <path2> ...
//
// Per kind of file:
//   JS/TS  oxfmt writes it in place, oxlint runs from the root (nested oxlint
//          configs apply per directory, the same as the gate), then tsc
//          type-checks the owning package and reports only errors in FILES.
//          Warnings are printed and never fail the step.
//   Lean   `lake build <Module>` elaborates the module and what it imports. An
//          error, or a `sorry` in a listed file, fails the step: the gate and the
//          statement checker reject `sorry`, so it is never a finished state.
//   Every  file goes through the word blocklist, which the gate also runs.

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { binary, LEAN_DIR, LEAN_EXT_RE, leanModule, nearestWith, repoRelative, ROOT, SCRIPT_EXT_RE } from './repo-layout.mjs'

const inputs = process.argv.slice(2)
if (inputs.length === 0) {
  console.error('Usage: node .claude/scripts/step-check.mjs <path1> <path2> ...')
  process.exit(2)
}

// Fail closed on spawn errors and signals: a tool that never reached a verdict is not a pass.
function run(bin, args, cwd) {
  const result = spawnSync(bin, args, { cwd, stdio: 'inherit' })
  if (result.error) console.error(`step-check: failed to run ${path.basename(bin)}: ${result.error.message}`)
  return result.error || result.status === null ? 1 : result.status
}

const scripts = []
const leanFiles = []
const existing = []
for (const input of inputs) {
  const rel = repoRelative(input)
  if (rel === null) console.info(`step-check: skipping ${input} (outside the repo)`)
  else if (!existsSync(path.join(ROOT, rel))) console.info(`step-check: skipping ${rel} (does not exist)`)
  else {
    existing.push(rel)
    if (SCRIPT_EXT_RE.test(rel)) scripts.push(rel)
    else if (LEAN_EXT_RE.test(rel)) leanFiles.push(rel)
  }
}
if (existing.length === 0) {
  console.info('step-check: nothing to check - none of the inputs exists.')
  process.exit(0)
}

const results = []

if (scripts.length > 0) {
  const oxfmt = binary('oxfmt'),
    oxlint = binary('oxlint')
  if (!oxfmt || !oxlint) {
    console.error('step-check: oxfmt or oxlint is not installed; ask the user to run pnpm install.')
    process.exit(1)
  }
  const changed = spawnSync(oxfmt, ['--list-different', ...scripts], { cwd: ROOT, encoding: 'utf8' })
  const reformatted = (changed.stdout ?? '').split('\n').filter(Boolean)
  results.push({
    label: 'format',
    status: run(oxfmt, scripts, ROOT),
    detail: reformatted.length ? `reformatted ${reformatted.join(', ')}` : 'already formatted',
  })

  console.info(`\nstep-check: oxlint ${scripts.join(' ')}`)
  results.push({ label: 'lint', status: run(oxlint, scripts, ROOT), detail: `${scripts.length} file(s)` })

  // tsc checks the whole package (vitest never type-checks), but only errors in FILES are reported:
  // other parallel implementers' half-finished files are not this step's to fix.
  const byProject = new Map()
  for (const file of scripts) {
    const dir = nearestWith(file, 'tsconfig.json')
    if (dir === null) continue
    byProject.set(dir, [...(byProject.get(dir) ?? []), file])
  }
  const tsc = binary('tsc')
  for (const [dir, files] of byProject) {
    if (!tsc) {
      results.push({ label: `types ${dir}`, status: 1, detail: 'tsc is not installed; ask the user to run pnpm install' })
      continue
    }
    const typecheck = spawnSync(tsc, ['--noEmit', '--pretty', 'false', '-p', path.join(dir, 'tsconfig.json')], { cwd: ROOT, encoding: 'utf8' })
    if (typecheck.error || typecheck.status === null) {
      results.push({ label: `types ${dir}`, status: 1, detail: `tsc did not finish${typecheck.error ? `: ${typecheck.error.message}` : ''}` })
      continue
    }
    const wanted = new Set(files)
    const ownErrors = (typecheck.stdout ?? '')
      .split('\n')
      .filter((line) => / error TS\d+:/.test(line) && wanted.has(path.normalize(line.slice(0, line.indexOf('(')))))
    console.info(`\nstep-check: tsc --noEmit -p ${dir}/tsconfig.json (errors in the listed files only)`)
    for (const line of ownErrors) console.info(line)
    results.push({
      label: `types ${dir}`,
      status: ownErrors.length ? 1 : 0,
      detail: ownErrors.length ? `${ownErrors.length} error(s) in listed files` : `${files.length} file(s) clean`,
    })
  }
}

if (leanFiles.length > 0) {
  const modules = leanFiles.map(leanModule).filter(Boolean)
  console.info(`\nstep-check: (cd ${LEAN_DIR} && lake build ${modules.join(' ')})`)
  const build = spawnSync('lake', ['build', ...modules], { cwd: path.join(ROOT, LEAN_DIR), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const output = `${build.stdout ?? ''}${build.stderr ?? ''}`
  const status = build.error || build.status === null ? 1 : build.status
  // Lean has quoted the word with both backticks and single quotes across releases.
  const ownSorry = output
    .split('\n')
    .filter((line) => /declaration uses [`']sorry[`']/.test(line) && leanFiles.some((f) => line.includes(path.relative(LEAN_DIR, f))))
  console.info(
    status === 0
      ? output
          .split('\n')
          .filter((l) => /^(warning|error)/.test(l))
          .join('\n')
      : output.trim(),
  )
  results.push({ label: 'lean build', status, detail: `${modules.length} module(s)` })
  results.push({
    label: 'lean sorry',
    status: ownSorry.length ? 1 : 0,
    detail: ownSorry.length ? `${ownSorry.length} sorry in listed files` : 'none in listed files',
  })
}

console.info('\nstep-check: word blocklist')
results.push({ label: 'words', status: run('node', ['scripts/word-blocklist.mjs', ...existing], ROOT), detail: `${existing.length} file(s)` })

console.info('\nstep-check summary:')
for (const r of results) console.info(`  ${r.status === 0 ? 'PASS' : `FAIL (exit ${r.status})`}  ${r.label}  [${r.detail}]`)
process.exit(results.some((r) => r.status !== 0) ? 1 : 0)
