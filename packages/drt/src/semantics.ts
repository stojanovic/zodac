import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sampleCalls } from './arbitrary.ts'
import type { Disagreement } from './compare.ts'
import { coverage, sampleProgramModule } from './generate.ts'
import { printModule } from './print-js.ts'
import type { NodeName } from './protocol.ts'
import { runSides } from './run-sides.ts'

export { coverage, sampleProgramModule } from './generate.ts'
export { printModule } from './print-js.ts'

export type SemanticsOptions = {
  readonly leanProject: string
  readonly programs: number
  readonly runs: number
  readonly seed: number
  readonly nodes: readonly NodeName[]
}

export type SemanticsResult = {
  readonly seed: number
  readonly programs: number
  readonly cases: number
  readonly coverage: Readonly<Record<string, number>>
  readonly disagreements: readonly Disagreement[]
}

export async function runSemantics(options: SemanticsOptions): Promise<SemanticsResult> {
  const module = sampleProgramModule({ programs: options.programs, seed: options.seed })
  const calls = sampleCalls(module, { runs: options.runs, seed: options.seed })
  const dir = await mkdtemp(join(tmpdir(), 'zodac-semantics-'))
  try {
    const ast = join(dir, 'programs.ast.json')
    const source = join(dir, 'programs.mjs')
    await writeFile(ast, JSON.stringify(module))
    await writeFile(source, printModule(module))
    const disagreements = await runSides({ leanProject: options.leanProject, ast, source, nodes: options.nodes, calls })
    return { seed: options.seed, programs: options.programs, cases: calls.length, coverage: coverage(module), disagreements }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
