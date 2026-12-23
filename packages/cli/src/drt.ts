import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { Command } from './args.ts'
import type { AstModule } from '@zodac/frontend'
import { type Config, type ConfigModule, compileOptions } from './config.ts'
import { compileModules } from './generate.ts'
import { astPath, modulePath } from './lake.ts'
import { astHashes, compareFingerprint } from './lock.ts'
import { type DrtResult, saveDrt } from './results.ts'

type Comparison = {
  readonly file: string
  readonly module: string
  readonly leanProject: string
  readonly ast: AstModule
  /** Every imported module's AST, compiled from its current source, never read from an AST a past compile left behind. */
  readonly imports: ReadonlyMap<string, AstModule>
  readonly runs: number
  readonly seed: number | undefined
}

type Compared = {
  readonly code: number
  readonly seed: number
  readonly functions: Readonly<Record<string, { readonly cases: number; readonly disagreements: number }>>
}

async function compare(target: Comparison): Promise<Compared> {
  const { runEndToEnd } = await import('@zodac/drt')
  const seed = target.seed ?? Math.floor(Math.random() * 2 ** 31)
  process.stdout.write(`seed ${seed}\n`)
  const leanProject = resolve(target.leanProject)
  const regressions = join(leanProject, `${modulePath(target.module)}.regressions.json`)
  const dir = await mkdtemp(join(tmpdir(), 'zodac-drt-'))
  const astFile = join(dir, 'module.ast.json')
  const astRoot = join(dir, 'imports')
  let run
  try {
    for (const [module, ast] of target.imports) {
      const file = join(astRoot, astPath(module))
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify(ast))
    }
    await writeFile(astFile, JSON.stringify(target.ast, null, 2) + '\n')
    run = await runEndToEnd({ source: resolve(target.file), astFile, leanProject, astRoot, runs: target.runs, seed, nodes: ['node', 'node22'], regressions })
  } catch (error) {
    process.stderr.write(`zodac drt: ${(error as Error).message}\n`)
    return { code: 2, seed, functions: {} }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  const functions = Object.fromEntries(
    Object.entries(run.perFunction).map(([name, cases]) => [name, { cases, disagreements: run.disagreements.filter((d) => d.function === name).length }]),
  )
  if (run.disagreements.length === 0) {
    for (const [name, cases] of Object.entries(run.perFunction)) process.stdout.write(`${name}: ${cases} cases agree\n`)
    return { code: 0, seed, functions }
  }
  for (const { function: name, args, outcomes: sides } of run.disagreements) {
    const outcomes = Object.entries(sides).map(([side, outcome]) => `${side} ${JSON.stringify(outcome)}`)
    process.stdout.write(`${name}(${args}): ${outcomes.join(', ')}\n`)
  }
  process.stdout.write(`saved ${run.disagreements.length} cases to ${regressions}\n`)
  return { code: 1, seed, functions }
}

/** The single-file form: the source root is the working directory and nothing can be imported. */
export async function drt(command: Extract<Command, { command: 'drt' }>): Promise<number> {
  // Loaded here, not at the top: the frontend pulls in the TypeScript compiler, which help never needs.
  const { compileFile, formatDiagnostic } = await import('@zodac/frontend')
  const result = compileFile(command.file, compileOptions(undefined))
  if (!result.ok) {
    for (const d of result.diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
    return 1
  }
  if (result.module.functions.length === 0) {
    process.stderr.write(`zodac drt: ${command.file} declares no functions, so there is nothing to compare\n`)
    return 2
  }
  return (await compare({ ...command, ast: result.module, imports: new Map() })).code
}

function nodeVersion(binary: string): string {
  const { stdout, error } = spawnSync(binary, ['--version'], { encoding: 'utf8' })
  if (error !== undefined) throw error
  return stdout.trim()
}

/** Runs every module, even after one disagrees, saves the counts beside each source hash, and returns the worst exit code. */
export async function drtProject(config: Config, options: { readonly runs: number; readonly seed: number | undefined }): Promise<number> {
  const { formatDiagnostic } = await import('@zodac/frontend')
  // One compile of the whole project, so every hash and every case belongs to the same source.
  const { modules, diagnostics } = await compileModules(config)
  for (const d of diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
  if (diagnostics.length > 0) return 1
  const asts = new Map(modules.map(({ entry, ast }) => [entry.module, ast]))
  const hashes = astHashes(modules)
  const about = { tool: await compareFingerprint(config), runs: options.runs, nodes: [nodeVersion('node'), nodeVersion('node22')] }
  let worst = 0
  for (const { entry, ast } of modules) {
    process.stdout.write(`module ${entry.module}\n`)
    if (ast.functions.length === 0) {
      // A module of types only is imported by others and is compared through them.
      process.stdout.write(`${entry.module} declares no functions, so there is nothing to compare\n`)
      continue
    }
    const imports = new Map((ast.imports ?? []).flatMap((i) => (asts.has(i.module) ? [[i.module, asts.get(i.module)!] as const] : [])))
    const done = await compare({ file: entry.file, module: entry.module, leanProject: config.lean, ast, imports, ...options })
    worst = Math.max(worst, done.code)
    if (done.code !== 2) await saveDrt(config, result(entry, { ...about, seed: done.seed }, { hashes, functions: done.functions }))
  }
  return worst
}

function result(
  entry: ConfigModule,
  about: Pick<DrtResult, 'tool' | 'runs' | 'nodes' | 'seed'>,
  run: { readonly hashes: ReadonlyMap<string, string>; readonly functions: Compared['functions'] },
): DrtResult {
  const functions = Object.entries(run.functions).map(([name, counts]) => {
    const source = run.hashes.get(`${entry.module}.${name}`)
    if (source === undefined) throw new Error(`no source hash for ${entry.module}.${name}`)
    return [name, { source, ...counts }] as const
  })
  return { version: 1, module: entry.module, ...about, functions: Object.fromEntries(functions) }
}
