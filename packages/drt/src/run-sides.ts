import { compare, type Disagreement } from './compare.ts'
import type { Call, NodeName } from './protocol.ts'
import { runLean } from './run-lean.ts'
import { runNode } from './run-node.ts'

export type Sides = {
  readonly leanProject: string
  readonly ast: string
  /** The AST files of the module's imports, in dependency order. */
  readonly imports?: readonly string[]
  readonly source: string
  /** The printed pool module a function-valued argument is looked up in. */
  readonly pool?: string
  readonly nodes: readonly NodeName[]
  readonly calls: readonly Call[]
}

/** Runs the calls once in Lean and once per Node binary, all at the same time, and compares the outcomes. */
export async function runSides(options: Sides): Promise<readonly Disagreement[]> {
  const { calls } = options
  const sides = Object.fromEntries(
    await Promise.all([
      runLean({ leanProject: options.leanProject, ast: options.ast, imports: options.imports, calls }).then((outcomes) => ['lean', outcomes] as const),
      ...options.nodes.map((node) => runNode({ node, module: options.source, pool: options.pool, calls }).then((outcomes) => [node, outcomes] as const)),
    ]),
  )
  return compare(calls, sides)
}
