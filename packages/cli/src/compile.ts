import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { type Command, moduleName } from './args.ts'
import { type Config, compileOptions } from './config.ts'
import { compileModules, renderModules, writeChanged, writeModules } from './generate.ts'
import { astPath, LEAN_PROGRAM, modulePath, runLake } from './lake.ts'
import { currentLock, lockPath, renderLock } from './lock.ts'
import { generatedProblems } from './verify.ts'

/** The single-file form: the source root is the working directory and nothing can be imported. */
export async function compile(command: Extract<Command, { command: 'compile' }>): Promise<number> {
  moduleName(command.module)
  // Loaded here, not at the top: the frontend pulls in the TypeScript compiler, which verify and help never need.
  const { compileFile, formatDiagnostic } = await import('@zodacjs/frontend')
  const result = compileFile(command.file, compileOptions(undefined))
  if (!result.ok) {
    for (const d of result.diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
    return 1
  }
  const out = resolve(command.out)
  const astFile = join(out, astPath(command.module))
  await mkdir(dirname(astFile), { recursive: true })
  await writeFile(astFile, JSON.stringify(result.module, null, 2) + '\n')
  const translate = await runLake(resolve(command.leanProject), ['exe', LEAN_PROGRAM, 'translate', astFile, command.module, out])
  if (translate.code !== 0) {
    process.stderr.write(translate.stderr)
    throw new Error(`translate failed (exit ${translate.code})`)
  }
  const base = modulePath(command.module)
  const generated = [`${base}.lean`, `${base}/Equiv.lean`].map((f) => join(out, f))
  const missing = generated.filter((f) => !existsSync(f))
  if (missing.length > 0) throw new Error(`translate exited 0 but did not write ${missing.join(', ')}`)
  return 0
}

/** Compiles every module or none: a lock written beside a module that failed would not describe the source. */
export async function compileProject(config: Config, { check }: { readonly check: boolean }): Promise<number> {
  const { formatDiagnostic } = await import('@zodacjs/frontend')
  const compiled = await compileModules(config)
  if (compiled.diagnostics.length > 0) {
    for (const d of compiled.diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
    return 1
  }
  const modules = await renderModules(config, compiled.modules)
  const lock = await currentLock(config, modules)
  if (check) {
    const problems = await generatedProblems(config, modules, lock)
    for (const p of problems) process.stderr.write(`error: ${p}\n`)
    return problems.length > 0 ? 1 : 0
  }
  for (const path of await writeModules(config, modules)) process.stdout.write(`wrote ${path}\n`)
  const locked = await writeChanged(lockPath(config), renderLock(lock))
  if (locked) process.stdout.write('wrote zodac.lock\n')
  return 0
}
