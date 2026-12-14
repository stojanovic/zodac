import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Command } from './args.ts'
import { modulePath } from './lake.ts'

export async function drt(command: Extract<Command, { command: 'drt' }>): Promise<number> {
  // Loaded here, not at the top: the frontend pulls in the TypeScript compiler, which verify and help never need.
  const { compileFile, formatDiagnostic } = await import('@zodac/frontend')
  const { runEndToEnd } = await import('@zodac/drt')
  const result = compileFile(command.file, { sourceRoot: process.cwd() })
  if (!result.ok) {
    for (const d of result.diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
    return 1
  }
  if (result.module.functions.length === 0) {
    process.stderr.write(`zodac drt: ${command.file} declares no functions, so there is nothing to compare\n`)
    return 2
  }
  const seed = command.seed ?? Math.floor(Math.random() * 2 ** 31)
  process.stdout.write(`seed ${seed}\n`)
  const leanProject = resolve(command.leanProject)
  const regressions = join(leanProject, `${modulePath(command.module)}.regressions.json`)
  const dir = await mkdtemp(join(tmpdir(), 'zodac-drt-'))
  const astFile = join(dir, 'module.ast.json')
  let run
  try {
    await writeFile(astFile, JSON.stringify(result.module, null, 2) + '\n')
    run = await runEndToEnd({
      source: resolve(command.file),
      astFile,
      leanProject,
      runs: command.runs,
      seed,
      nodes: ['node', 'node22'],
      regressions,
    })
  } catch (error) {
    process.stderr.write(`zodac drt: ${(error as Error).message}\n`)
    return 2
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  if (run.disagreements.length === 0) {
    for (const [name, cases] of Object.entries(run.perFunction)) process.stdout.write(`${name}: ${cases} cases agree\n`)
    return 0
  }
  for (const { function: name, args, outcomes: sides } of run.disagreements) {
    const outcomes = Object.entries(sides).map(([side, outcome]) => `${side} ${JSON.stringify(outcome)}`)
    process.stdout.write(`${name}(${args}): ${outcomes.join(', ')}\n`)
  }
  process.stdout.write(`saved ${run.disagreements.length} cases to ${regressions}\n`)
  return 1
}
