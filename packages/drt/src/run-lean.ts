import { resolve } from 'node:path'
import { exchange, type Call, type Outcome } from './protocol.ts'

/** `imports` are the AST files of the module's imports, in dependency order; drt-eval reads the module last. */
export type LeanRun = { readonly leanProject: string; readonly ast: string; readonly imports?: readonly string[]; readonly calls: readonly Call[] }

export function runLean(options: LeanRun): Promise<readonly Outcome[]> {
  const files = [...(options.imports ?? []), options.ast].map((file) => resolve(file))
  return exchange({
    label: 'drt-eval',
    command: 'lake',
    args: ['exe', '@zodac/zodac-lean', 'drt-eval', ...files],
    cwd: options.leanProject,
    calls: options.calls,
  })
}
