import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AstModule } from '@zodacjs/frontend'
import { CALENDAR, isShipped } from '@zodacjs/frontend/calendar'
import { sampleCalls } from './arbitrary.ts'
import type { Disagreement } from './compare.ts'
import { createPool, type Pool, writePoolFiles } from './pool.ts'
import type { Call, NodeName } from './protocol.ts'
import { loadRegressions, renameFunctions, type SavedCall, saveRegressions } from './regressions.ts'
import { runSides } from './run-sides.ts'

export type E2eOptions = {
  readonly source: string
  readonly astFile: string
  readonly leanProject: string
  // Where an import's AST is read, at `<astRoot>/<Module/Path>.ast.json`; the CLI writes them in the Lean project.
  readonly astRoot?: string
  readonly runs: number
  readonly seed: number
  readonly nodes: readonly NodeName[]
  readonly regressions?: string
}

export type E2eResult = {
  readonly seed: number
  readonly cases: number
  readonly perFunction: Readonly<Record<string, number>>
  readonly disagreements: readonly Disagreement[]
}

const MODULE_NAME = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/

function readModule(file: string): AstModule {
  const found: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (typeof found !== 'object' || found === null || !('types' in found) || !('functions' in found)) {
    throw new Error(`${file} is not an AST module with types and functions`)
  }
  if (!Array.isArray(found.types) || !Array.isArray(found.functions)) throw new Error(`${file} needs types and functions arrays`)
  if ('imports' in found && !Array.isArray(found.imports)) throw new Error(`${file} has imports that are not an array`)
  // drt-eval parses the same file and exits non-zero on a malformed one; this guards only what sampling reads first.
  return found as AstModule
}

// A module name is spliced into a path, so only the dotted shape of a Lean module name is accepted.
function importFile(root: string, module: string): string {
  if (!MODULE_NAME.test(module)) throw new Error(`${JSON.stringify(module)} is not a module name`)
  const file = join(root, `${module.split('.').join('/')}.ast.json`)
  if (!existsSync(file)) throw new Error(`no AST for the imported module ${module} at ${file}: compile it first`)
  readModule(file)
  return file
}

// A saved case names its pool functions as that run's pool did; they join this run's pool under new names.
function replayable(call: SavedCall, pool: Pool): Call {
  if (call.functions === undefined) return call
  const renamed = new Map(call.functions.map((fn) => [fn.name, pool.adopt(fn)]))
  const rename = (name: string): string => renamed.get(name) ?? name
  const args = renameFunctions(call.args, rename)
  return call.then === undefined
    ? { function: call.function, args }
    : { function: call.function, args, then: call.then.map((list) => renameFunctions(list, rename)) }
}

// Functions start at zero so a function the run never called shows up instead of vanishing. Lifted lambdas are not
// called on their own, so they are not listed.
function countPerFunction(module: AstModule, calls: readonly Call[]): Record<string, number> {
  const counts = new Map(module.functions.filter((fn) => fn.lifted === undefined).map((fn) => [fn.name, 0]))
  for (const call of calls) counts.set(call.function, (counts.get(call.function) ?? 0) + 1)
  return Object.fromEntries(counts)
}

export async function runEndToEnd(options: E2eOptions): Promise<E2eResult> {
  const module = readModule(options.astFile)
  const pool = createPool()
  const saved = (options.regressions === undefined ? [] : loadRegressions(options.regressions)).map((call) => replayable(call, pool))
  const calls = [...saved, ...sampleCalls(module, { runs: options.runs, seed: options.seed, pool })]
  const dir = mkdtempSync(join(tmpdir(), 'zodac-drt-'))
  try {
    // The calendar's AST is in Zodac's own Lean project, wherever that is installed.
    const calendar = join(dir, 'calendar.ast.json')
    writeFileSync(calendar, JSON.stringify(CALENDAR.ast))
    const imports = (module.imports ?? []).map((entry) =>
      isShipped(entry.module) ? calendar : importFile(options.astRoot ?? options.leanProject, entry.module),
    )
    const files = writePoolFiles(dir, module, pool)
    const disagreements = await runSides({
      leanProject: options.leanProject,
      ast: files.ast,
      imports,
      source: options.source,
      pool: files.pool,
      nodes: options.nodes,
      calls,
    })
    if (options.regressions !== undefined && disagreements.length > 0) {
      saveRegressions(
        options.regressions,
        disagreements.map((found) => found.call),
        pool.functions(),
      )
    }
    return { seed: options.seed, cases: calls.length, perFunction: countPerFunction(module, calls), disagreements }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
