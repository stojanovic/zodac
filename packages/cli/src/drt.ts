import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { Command } from './args.ts'
import { type Config, checkImportOrder, compileOptions } from './config.ts'
import { astPath, modulePath } from './lake.ts'

/** Without `project`, the single-file form: the source root is the working directory and nothing can be imported. */
export async function drt(command: Extract<Command, { command: 'drt' }>, project?: Config): Promise<number> {
  // Loaded here, not at the top: the frontend pulls in the TypeScript compiler, which verify and help never need.
  const { compileFile, formatDiagnostic } = await import('@zodac/frontend')
  const { runEndToEnd } = await import('@zodac/drt')
  const result = compileFile(command.file, compileOptions(project))
  if (!result.ok) {
    for (const d of result.diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
    return 1
  }
  if (project !== undefined) checkImportOrder(project, command.module, result.module)
  if (result.module.functions.length === 0) {
    // In a project, a module of types only is imported by others and is compared through them.
    if (project !== undefined) {
      process.stdout.write(`${command.module} declares no functions, so there is nothing to compare\n`)
      return 0
    }
    process.stderr.write(`zodac drt: ${command.file} declares no functions, so there is nothing to compare\n`)
    return 2
  }
  const seed = command.seed ?? Math.floor(Math.random() * 2 ** 31)
  process.stdout.write(`seed ${seed}\n`)
  const leanProject = resolve(command.leanProject)
  const regressions = join(leanProject, `${modulePath(command.module)}.regressions.json`)
  const dir = await mkdtemp(join(tmpdir(), 'zodac-drt-'))
  const astFile = join(dir, 'module.ast.json')
  // Each import's body comes from its current source, compiled here, never from an AST a past compile left behind.
  const astRoot = join(dir, 'imports')
  let run
  try {
    for (const entry of result.module.imports ?? []) {
      const imported = compileFile(resolve(project?.sourceRoot ?? process.cwd(), entry.source), compileOptions(project))
      if (!imported.ok) {
        for (const d of imported.diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
        return 1
      }
      const file = join(astRoot, astPath(entry.module))
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify(imported.module))
    }
    await writeFile(astFile, JSON.stringify(result.module, null, 2) + '\n')
    run = await runEndToEnd({
      source: resolve(command.file),
      astFile,
      leanProject,
      astRoot,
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

/** Runs every module, even after one disagrees, and returns the worst exit code. */
export async function drtProject(config: Config, options: { readonly runs: number; readonly seed: number | undefined }): Promise<number> {
  let worst = 0
  for (const entry of config.modules) {
    process.stdout.write(`module ${entry.module}\n`)
    const target = { command: 'drt' as const, file: entry.file, module: entry.module, leanProject: config.lean, runs: options.runs, seed: options.seed }
    worst = Math.max(worst, await drt(target, config))
  }
  return worst
}
