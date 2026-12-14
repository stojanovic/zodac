import { resolve } from 'node:path'
import { exchange, type Call, type Outcome } from './protocol.ts'

export type LeanRun = { readonly leanProject: string; readonly ast: string; readonly calls: readonly Call[] }

export function runLean(options: LeanRun): Promise<readonly Outcome[]> {
  return exchange({
    label: 'lake exe drt-eval',
    command: 'lake',
    args: ['exe', 'drt-eval', resolve(options.ast)],
    cwd: options.leanProject,
    calls: options.calls,
  })
}
