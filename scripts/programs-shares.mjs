#!/usr/bin/env node
// Checks that packages/cli/programs/shares.json lowers no share compared with an earlier commit, unless a decision of
// the developer is named for it.
//
//   node scripts/programs-shares.mjs --base <commit>
//
// Exits 0 when nothing is wrong, 1 when a share fell, and 2 when the two files could not be compared.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { fallen, parseShares, undecided } from '../packages/cli/src/programs/shares.ts'
import { LOG_PATH, readRows } from './decision-log.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

export const SHARES_PATH = 'packages/cli/programs/shares.json'

export function parseBase(argv) {
  const { base } = parseArgs({ args: argv, options: { base: { type: 'string' } } }).values
  if (base === undefined) throw new Error('missing --base <commit>')
  // GitHub sends all zeros as the commit before the first push of a branch.
  return /[^0]/.test(base) ? base : undefined
}

// The order of the rows is not used: the log is merged with union, which can put a reversal above the row it reverses.
// Reversing a reclassified row reverses the decision it reclassified.
export function developerDecisions(rows) {
  const reversed = new Set(rows.filter((row) => row.event === 'reversed').map((row) => row.supersedes))
  // A Set also visits what is added to it during the loop.
  for (const id of reversed) {
    for (const row of rows) if (row.id === id && row.event === 'reclassified') reversed.add(row.supersedes)
  }
  return new Set(rows.filter((row) => row.event === 'closed' && row.decided_by === 'developer' && !reversed.has(row.id)).map((row) => row.id))
}

function git(root, args) {
  const { status, stdout, stderr, error } = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
  if (error) throw error
  if (status !== 0) throw new Error(stderr.trim() || `git ${args.join(' ')} failed with exit code ${status}`)
  return stdout
}

function rowsAt(base, root) {
  const has = git(root, ['ls-tree', '--full-tree', '--name-only', base, '--', LOG_PATH]) !== ''
  return has ? readRows(git(root, ['show', `${base}:${LOG_PATH}`])) : []
}

function compare(base, root) {
  if (base === undefined) return { status: 0, lines: ['no base commit: nothing to compare'] }
  git(root, ['cat-file', '-e', `${base}^{commit}`])
  // `git show` fails in the same way for a path the commit does not have and for content git has lost.
  if (git(root, ['ls-tree', '--full-tree', '--name-only', base, '--', SHARES_PATH]) === '') {
    return { status: 0, lines: [`${base} has no ${SHARES_PATH}: nothing to compare`] }
  }
  const before = parseShares(git(root, ['show', `${base}:${SHARES_PATH}`]))
  const path = join(root, SHARES_PATH)
  if (!existsSync(path)) return { status: 1, lines: [`${SHARES_PATH} is gone, and ${base} has it: restore it`] }
  const current = parseShares(readFileSync(path, 'utf8'))
  const log = join(root, LOG_PATH)
  const decisions = existsSync(log) ? developerDecisions(readRows(readFileSync(log, 'utf8'))) : new Set()
  // A decision the base already has was made about something else, so it cannot be the one for this change.
  for (const { id } of rowsAt(base, root)) decisions.delete(id)
  const problems = undecided(before, current, decisions)
  if (problems.length > 0) return { status: 1, lines: problems }
  const decided = fallen(before.shapes, current.shapes).length > 0 || current.sample !== before.sample
  return { status: 0, lines: [`no share is lower than at ${base}${decided ? " without a developer's decision" : ''}`] }
}

export function check(base, root) {
  try {
    return compare(base, root)
  } catch (error) {
    return { status: 2, lines: [error.message] }
  }
}

function main(argv) {
  const { status, lines } = check(parseBase(argv), ROOT)
  const print = status === 0 ? console.log : console.error
  for (const line of lines) print(line)
  process.exitCode = status
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
