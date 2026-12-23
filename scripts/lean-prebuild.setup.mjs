import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

// Test files run `lake exe` in parallel, and `lake exe` relinks a stale executable before running it, so two
// files can race on the same link. Building once first leaves every later `lake exe` only reading. A failed
// build is reported, not thrown: TypeScript-only tests must still run while the Lean side is red.
export default function setup() {
  const build = spawnSync('lake', ['build', 'drt-eval', 'check-statements', 'translate', 'check-properties', 'property-run'], {
    cwd: resolve(import.meta.dirname, '../lean'),
    encoding: 'utf8',
  })
  if (build.error !== undefined || build.status !== 0) {
    console.warn(`lean-prebuild: lake build failed, Lean-backed tests will report it\n${build.error ?? build.stdout.slice(-2000)}`)
  }
}
