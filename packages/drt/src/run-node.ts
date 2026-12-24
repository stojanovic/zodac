import { fileURLToPath } from 'node:url'
import { exchange, type Call, type NodeName, type Outcome } from './protocol.ts'

// The build renames the helper together with this file.
const RUNNER = fileURLToPath(new URL(import.meta.url.endsWith('.ts') ? 'node-runner.ts' : 'node-runner.js', import.meta.url))

/** `pool` is the printed pool module a function-valued argument is looked up in. */
export type NodeRun = { readonly node: NodeName; readonly module: string; readonly pool?: string; readonly calls: readonly Call[] }

export function runNode(options: NodeRun): Promise<readonly Outcome[]> {
  const pool = options.pool === undefined ? [] : [options.pool]
  return exchange({ label: options.node, command: options.node, args: [RUNNER, options.module, ...pool], calls: options.calls })
}
