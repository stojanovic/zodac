import { fileURLToPath } from 'node:url'
import { exchange, type Call, type NodeName, type Outcome } from './protocol.ts'

const RUNNER = fileURLToPath(new URL('node-runner.ts', import.meta.url))

export type NodeRun = { readonly node: NodeName; readonly module: string; readonly calls: readonly Call[] }

export function runNode(options: NodeRun): Promise<readonly Outcome[]> {
  return exchange({ label: options.node, command: options.node, args: [RUNNER, options.module], calls: options.calls })
}
