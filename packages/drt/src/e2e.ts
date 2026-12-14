import { readFileSync } from 'node:fs'
import type { AstModule } from '@zodac/frontend'
import { sampleCalls } from './arbitrary.ts'
import type { Disagreement } from './compare.ts'
import type { Call, NodeName } from './protocol.ts'
import { loadRegressions, saveRegressions } from './regressions.ts'
import { runSides } from './run-sides.ts'

export type E2eOptions = {
  readonly source: string
  readonly astFile: string
  readonly leanProject: string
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

function readModule(file: string): AstModule {
  const found: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (typeof found !== 'object' || found === null || !('types' in found) || !('functions' in found)) {
    throw new Error(`${file} is not an AST module with types and functions`)
  }
  if (!Array.isArray(found.types) || !Array.isArray(found.functions)) throw new Error(`${file} needs types and functions arrays`)
  // drt-eval parses the same file and exits non-zero on a malformed one; this guards only what sampling reads first.
  return found as AstModule
}

// Functions start at zero so a function the run never called shows up instead of vanishing.
function countPerFunction(module: AstModule, calls: readonly Call[]): Record<string, number> {
  const counts = new Map(module.functions.map((fn) => [fn.name, 0]))
  for (const call of calls) counts.set(call.function, (counts.get(call.function) ?? 0) + 1)
  return Object.fromEntries(counts)
}

export async function runEndToEnd(options: E2eOptions): Promise<E2eResult> {
  const module = readModule(options.astFile)
  const saved = options.regressions === undefined ? [] : loadRegressions(options.regressions)
  const calls = [...saved, ...sampleCalls(module, { runs: options.runs, seed: options.seed })]
  const disagreements = await runSides({ leanProject: options.leanProject, ast: options.astFile, source: options.source, nodes: options.nodes, calls })
  if (options.regressions !== undefined && disagreements.length > 0) {
    saveRegressions(
      options.regressions,
      disagreements.map((found) => found.call),
    )
  }
  return { seed: options.seed, cases: calls.length, perFunction: countPerFunction(module, calls), disagreements }
}
