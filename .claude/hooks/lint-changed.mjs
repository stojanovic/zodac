#!/usr/bin/env node
// Runs oxlint on the JS/TS file just edited. Wired as a Claude Code PostToolUse
// hook (Edit|Write|MultiEdit) so a violation shows up right after the edit that
// made it, not at the gate.
//
// Invocation modes:
//   1. argv:  `node .claude/hooks/lint-changed.mjs <path1> <path2> ...`
//   2. stdin: the Claude Code PostToolUse payload, from which `tool_input.file_path` is read.
//
// oxlint runs from the root: it applies the nearest oxlint.config.mts to each
// file, so a package's own config wins inside that package. No --type-aware: a
// single-file type-aware run builds the whole program; tsc and CI carry that.
//
// Exit 2 with the findings on stderr is how a PostToolUse hook reaches Claude;
// any other non-zero exit is shown to the user only.

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { binary, repoRelative, ROOT, SCRIPT_EXT_RE } from '../scripts/repo-layout.mjs'

async function readStdin() {
  if (process.stdin.isTTY) return ''
  let data = ''
  for await (const chunk of process.stdin) data += chunk
  return data
}

async function collectPaths() {
  if (process.argv.length > 2) return process.argv.slice(2)
  const stdin = await readStdin()
  if (!stdin.trim()) return []
  try {
    const filePath = JSON.parse(stdin)?.tool_input?.file_path
    return filePath ? [filePath] : []
  } catch {
    return []
  }
}

const files = (await collectPaths())
  .map(repoRelative)
  .filter((rel) => rel !== null && SCRIPT_EXT_RE.test(rel) && !rel.split(path.sep).includes('node_modules') && existsSync(path.join(ROOT, rel)))
if (files.length === 0) process.exit(0)

const oxlint = binary('oxlint')
// A missing binary is an un-installed checkout, not a lint violation. Failing here
// would block every edit until `pnpm install` finishes, which is how a hook gets
// deleted, so warn the user and let the edit through.
if (!oxlint) {
  console.error(`lint-changed: oxlint is not installed; ${files.join(', ')} unlinted. Run pnpm install.`)
  process.exit(1)
}

const result = spawnSync(oxlint, ['--quiet', ...files], { cwd: ROOT, encoding: 'utf8' })
// Fail closed once oxlint exists: a spawn error or a signal means it never reached a verdict.
if (result.error || result.status === null) {
  console.error(`lint-changed: oxlint did not finish${result.error ? `: ${result.error.message}` : result.signal ? ` (signal ${result.signal})` : ''}.`)
  process.exit(2)
}
if (result.status !== 0) {
  console.error(`lint-changed: oxlint found errors in ${files.join(', ')}. Fix them before moving on.\n${result.stdout}${result.stderr}`)
  process.exit(2)
}
process.exit(0)
