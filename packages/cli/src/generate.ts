import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { AstModule, Diagnostic } from '@zodacjs/frontend'
import { type Config, type ConfigModule, checkImportOrder, compileOptions } from './config.ts'
import { astPath, LEAN_PROGRAM, modulePath, runLake } from './lake.ts'

export type FunctionText = { readonly name: string; readonly definition: string; readonly statement: string }

export type GeneratedFile = { readonly path: string; readonly text: string }

export type CompiledModule = { readonly entry: ConfigModule; readonly ast: AstModule }

/** Everything the current source of one module generates, held in memory. */
export type GeneratedModule = CompiledModule & { readonly files: readonly GeneratedFile[]; readonly functions: readonly FunctionText[] }

export type Compiled = { readonly modules: readonly CompiledModule[]; readonly diagnostics: readonly Diagnostic[] }

/** Compiles every configured module. A module that was rejected, or imports one that was, is left out of `modules`. */
export async function compileModules(config: Config): Promise<Compiled> {
  // Loaded here, not at the top: the frontend pulls in the TypeScript compiler, which help never needs.
  const { compileFiles } = await import('@zodacjs/frontend')
  const { modules: asts, diagnostics } = compileFiles(
    config.modules.map((m) => m.file),
    compileOptions(config),
  )
  const modules = config.modules.flatMap((entry, i) => {
    const ast = asts[i]
    if (ast === undefined) return []
    checkImportOrder(config, entry.module, ast)
    return [{ entry, ast }]
  })
  return { modules, diagnostics }
}

type Rendered = { readonly module: string; readonly definitions: string; readonly equivalence: string; readonly functions: readonly FunctionText[] }

/** Renders the Lean of every module in one `translate` process. Writes only to a temporary directory. */
export async function renderModules(config: Config, modules: readonly CompiledModule[]): Promise<readonly GeneratedModule[]> {
  if (modules.length === 0) return []
  const dir = await mkdtemp(join(tmpdir(), 'zodac-generate-'))
  try {
    const targets: string[] = []
    const asts = modules.map(({ ast }) => JSON.stringify(ast, null, 2) + '\n')
    for (const [i, { entry }] of modules.entries()) {
      const file = join(dir, astPath(entry.module))
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, asts[i] ?? '')
      targets.push(file, entry.module)
    }
    const run = await runLake(config.lean, ['exe', LEAN_PROGRAM, 'translate', '--json', ...targets])
    if (run.code !== 0) throw new Error(`translate failed (exit ${run.code}): ${run.stderr.trimEnd()}`)
    const rendered = run.stdout
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line) as Rendered)
    return modules.map((compiled, i) => {
      const { module } = compiled.entry
      const text = rendered[i]
      if (text?.module !== module) throw new Error(`translate printed ${text?.module ?? 'nothing'} where ${module} was expected`)
      const files = [
        { path: astPath(module), text: asts[i] ?? '' },
        { path: `${modulePath(module)}.lean`, text: text.definitions },
        { path: `${modulePath(module)}/Equiv.lean`, text: text.equivalence },
      ]
      return { ...compiled, files, functions: text.functions }
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function readIfExists(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/** Writes a file only when its text differs, so an unchanged file keeps its time and Lake rebuilds nothing. */
export async function writeChanged(file: string, text: string): Promise<boolean> {
  const committed = await readIfExists(file)
  if (committed === text) return false
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, text)
  return true
}

/** The generated files of `modules` that are missing or differ in the Lean project, as paths relative to it. */
export async function staleFiles(config: Config, modules: readonly GeneratedModule[]): Promise<ReadonlyMap<string, readonly string[]>> {
  const stale = new Map<string, readonly string[]>()
  for (const { entry, files } of modules) {
    const differing: string[] = []
    for (const { path, text } of files) {
      const committed = await readIfExists(join(config.lean, path))
      if (committed !== text) differing.push(path)
    }
    if (differing.length > 0) stale.set(entry.module, differing)
  }
  return stale
}

/** Writes what changed and returns its paths, relative to the Lean project. */
export async function writeModules(config: Config, modules: readonly GeneratedModule[]): Promise<readonly string[]> {
  const written: string[] = []
  for (const { files } of modules) {
    for (const { path, text } of files) {
      const changed = await writeChanged(join(config.lean, path), text)
      if (changed) written.push(path)
    }
  }
  return written
}
