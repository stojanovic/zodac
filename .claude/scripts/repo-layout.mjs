// Where a file belongs, shared by step-check, resolve-step-test and lint-changed.
// TypeScript lives in pnpm packages under packages/, Lean in the Lake project
// under lean/, and the repo tooling (scripts/, .claude/) at the root.
import { existsSync } from 'node:fs'
import path from 'node:path'

export const ROOT = path.resolve(import.meta.dirname, '..', '..')
export const LEAN_DIR = 'lean'
export const SCRIPT_EXT_RE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i
export const TEST_FILE_RE = /\.(?:test|spec)\.[cm]?[tj]sx?$/
export const LEAN_EXT_RE = /\.lean$/

// Repo-relative path, or null when the input is outside the repo.
export function repoRelative(input) {
  const rel = path.relative(ROOT, path.resolve(ROOT, input))
  return rel.startsWith('..') || path.isAbsolute(rel) ? null : rel
}

// The nearest directory at or above the file's own that holds `marker`, never above the root.
export function nearestWith(relFile, marker) {
  let dir = path.dirname(relFile)
  while (true) {
    if (existsSync(path.join(ROOT, dir, marker))) return dir
    if (dir === '.' || dir === '') return null
    dir = path.dirname(dir)
  }
}

// lean/Foo/Bar.lean -> Foo.Bar, the name `lake build` takes for one module.
export function leanModule(relFile) {
  const inLean = path.relative(LEAN_DIR, relFile)
  if (inLean.startsWith('..') || !LEAN_EXT_RE.test(inLean)) return null
  return inLean.replace(LEAN_EXT_RE, '').split(path.sep).join('.')
}

export function binary(name) {
  const bin = path.join(ROOT, 'node_modules', '.bin', name)
  return existsSync(bin) ? bin : null
}
