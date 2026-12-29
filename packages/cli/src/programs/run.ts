import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { type Disagreement, type NodeName, runEndToEnd } from '@zodacjs/drt'
import { type AstModule, compileFiles, formatDiagnostic } from '@zodacjs/frontend'
import type { Config } from '../config.ts'
import { type CompiledModule, compileModules, type GeneratedModule, renderModules } from '../generate.ts'
import { type Built, buildPrograms, inParallel, type JudgedFunction, type Source } from './build.ts'
import { LEAN_WORDS } from './words.ts'

export type Runnable = {
  /** A capital letter, then letters and digits: the last part of the Lean module's name. */
  readonly id: string
  readonly source: string
  /** The shape of each function that counts, by name. Empty for a saved failure. */
  readonly shapes: Readonly<Record<string, string>>
}

export type FunctionOutcome = {
  readonly name: string
  readonly shape: string
  readonly status: 'proven' | 'unproven' | 'blocked'
  readonly reason?: string
}

export type Outcome = { readonly id: string } & (
  | { readonly kind: 'rejected' | 'unbuilt' | 'refused' | 'disagrees'; readonly detail: string }
  | { readonly kind: 'timeout'; readonly detail: string; readonly shapes: readonly string[]; readonly isCompared: boolean }
  | { readonly kind: 'judged'; readonly functions: readonly FunctionOutcome[] }
)

export type RunOptions = {
  readonly lean: string
  readonly workers: number
  readonly timeLimitMs: number
  readonly runs: number
  readonly seed: number
  readonly nodes: readonly NodeName[]
  /** Gets a line now and then: a large run takes an hour on a CI runner, and without one it looks stuck. */
  readonly progress?: (text: string) => void
}

const PROGRESS_EVERY = 100

const STDLIB = resolve(import.meta.dirname, '../../../stdlib')

const moduleOf = (id: string): string => `Programs.${id}`

export async function runPrograms(programs: readonly Runnable[], options: RunOptions): Promise<readonly Outcome[]> {
  rejectUnusable(programs, options)
  const dir = await mkdtemp(join(tmpdir(), 'zodac-programs-'))
  try {
    return await runIn(dir, programs, options)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function rejectUnusable(programs: readonly Runnable[], { runs, nodes }: RunOptions): void {
  // Either would compare nothing, and every program would seem to agree.
  if (!Number.isInteger(runs) || runs < 1) throw new Error(`runs is ${runs}: use a whole number above 0`)
  if (nodes.length === 0) throw new Error('there is no Node to compare with: name at least one')
  const seen = new Set<string>()
  for (const { id } of programs) {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(id)) throw new Error(`the id ${JSON.stringify(id)} is no module name: use a capital letter, then letters and digits`)
    if (seen.has(id)) throw new Error(`two programs have the id ${id}: give each its own`)
    seen.add(id)
  }
}

async function runIn(dir: string, programs: readonly Runnable[], options: RunOptions): Promise<readonly Outcome[]> {
  const config = await writeSources(dir, programs, resolve(options.lean))
  const { modules, diagnostics } = await compileModules(config)
  const compiled = new Map(modules.map((each) => [each.entry.module, each]))
  for (const program of programs) rejectUnknownShapes(program, compiled.get(moduleOf(program.id))?.ast)

  const rendered = await renderEach(config, modules)
  const generated = [...rendered.values()].flatMap((each) => (each instanceof Error ? [] : [each]))
  const buildDir = join(dir, 'build')
  await mkdir(buildDir)
  const built = await buildPrograms(generated.map(sourceOf), {
    lean: config.lean,
    dir: buildDir,
    workers: options.workers,
    timeLimitMs: options.timeLimitMs,
    onBuilt: counter(options, { what: 'built in Lean', total: generated.length }),
  })
  const results = new Map(generated.map((each, i) => [each.entry.module, built[i]]))
  const onJudged = counter(options, { what: 'compared with Node', total: programs.length })

  const judge = async (program: Runnable): Promise<Outcome> => {
    const { id } = program
    const module = moduleOf(id)
    const text = rendered.get(module)
    if (text === undefined) {
      const own = diagnostics.filter((each) => each.file === fileName(id)).map(formatDiagnostic)
      return { id, kind: 'rejected', detail: own.join('\n') || 'it was not compiled, and has no diagnostics of its own' }
    }
    if (text instanceof Error) return { id, kind: 'unbuilt', detail: text.message }
    const result = results.get(module)
    if (result === undefined) throw new Error(`${id} was rendered and has no build result`)
    if (result.kind === 'unbuilt') return { id, kind: 'unbuilt', detail: result.error }
    if (result.kind === 'judged' || result.stage !== 'definitions') {
      const disagreement = await firstDisagreement({ dir, id, generated: text }, options)
      if (disagreement !== undefined) return { id, kind: 'disagrees', detail: describe(disagreement) }
    }
    return withoutDisagreement(program, text.ast, { result, timeLimitMs: options.timeLimitMs })
  }
  return inParallel(programs, options.workers, async (program) => {
    const outcome = await judge(program)
    onJudged()
    return outcome
  })
}

function counter({ progress }: RunOptions, { what, total }: { readonly what: string; readonly total: number }): () => void {
  let done = 0
  return () => {
    done += 1
    if (done % PROGRESS_EVERY === 0) progress?.(`${done} of ${total} programs ${what}`)
  }
}

const fileName = (id: string): string => `${id}.theorem.ts`

async function writeSources(dir: string, programs: readonly Runnable[], lean: string): Promise<Config> {
  await mkdir(join(dir, 'node_modules/@zodacjs'), { recursive: true })
  await symlink(STDLIB, join(dir, 'node_modules/@zodacjs/stdlib'))
  for (const { id, source } of programs) await writeFile(join(dir, fileName(id)), source)
  const modules = programs.map(({ id }) => ({ file: join(dir, fileName(id)), module: moduleOf(id), mustProve: false }))
  return { dir, sourceRoot: dir, lean, modules, properties: [] }
}

/** A shape under a wrong name would drop out of the results without a word. */
function rejectUnknownShapes({ id, shapes }: Runnable, ast: AstModule | undefined): void {
  if (ast === undefined) return
  const names = new Set(ast.functions.map((fn) => fn.name))
  for (const name of Object.keys(shapes)) if (!names.has(name)) throw new Error(`${id} has no function ${name}, which its shapes name`)
}

/** Each module's Lean, or what the renderer said about it, by module name. */
async function renderEach(config: Config, modules: readonly CompiledModule[]): Promise<ReadonlyMap<string, GeneratedModule | Error>> {
  try {
    const all = await renderModules(config, modules)
    return new Map(all.map((each) => [each.entry.module, each]))
  } catch {
    // One module that cannot be rendered fails the call for all of them.
    const results = new Map<string, GeneratedModule | Error>()
    for (const each of modules) {
      const [result] = await renderModules(config, [each]).catch((error: unknown) => [error instanceof Error ? error : new Error(String(error))])
      results.set(each.entry.module, result ?? new Error('the renderer returned nothing'))
    }
    return results
  }
}

function sourceOf({ entry, ast, files }: GeneratedModule): Source {
  const [, definitions, equivalence] = files
  if (definitions === undefined || equivalence === undefined) throw new Error(`${entry.module} was rendered without its definitions or its proofs`)
  return { module: entry.module, ast, definitions: definitions.text, equivalence: equivalence.text }
}

type Comparable = { readonly dir: string; readonly id: string; readonly generated: GeneratedModule }

async function firstDisagreement({ dir, id, generated }: Comparable, options: RunOptions): Promise<Disagreement | undefined> {
  const astFile = join(dir, `${id}.ast.json`)
  await writeFile(astFile, JSON.stringify(generated.ast))
  const { runs, seed, nodes } = options
  try {
    const { disagreements } = await runEndToEnd({ source: join(dir, fileName(id)), astFile, leanProject: resolve(options.lean), runs, seed, nodes })
    return disagreements[0]
  } catch (error) {
    throw new Error(`${id} could not be compared: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
}

function describe({ function: name, args, outcomes }: Disagreement): string {
  return `${name} with the arguments ${args}: ${JSON.stringify(outcomes)}`
}

type Finished = { readonly result: Exclude<Built, { readonly kind: 'unbuilt' }>; readonly timeLimitMs: number }

function withoutDisagreement({ id, shapes }: Runnable, ast: AstModule, { result, timeLimitMs }: Finished): Outcome {
  if (result.kind === 'timeout') {
    return {
      id,
      kind: 'timeout',
      detail: `the ${result.stage} did not finish in ${timeLimitMs} ms`,
      shapes: Object.values(shapes),
      isCompared: result.stage !== 'definitions',
    }
  }
  // Every function counts here, listed or not: one refusal is often about the whole module.
  const refused = result.functions.find((each) => each.refused !== undefined)
  if (refused !== undefined) return { id, kind: 'refused', detail: `${refused.name}: the checker refuses its theorem: ${refused.refused}` }
  const owner = owners(ast)
  return {
    id,
    kind: 'judged',
    functions: Object.entries(shapes).map(([name, shape]) => {
      const own = result.functions.filter((each) => owner(each.name) === name)
      if (!own.some((each) => each.name === name)) throw new Error(`${id} has no verdict for ${name}`)
      return { name, shape, ...standing(name, own, owner) }
    }),
  }
}

/** The function the source has for a name: a lifted arrow function gives the one it was written in. */
function owners(ast: AstModule): (name: string) => string {
  const parents = new Map(ast.functions.flatMap((fn) => (fn.lifted === undefined ? [] : [[fn.name, fn.lifted.parent] as const])))
  const owner = (name: string): string => {
    const parent = parents.get(name)
    return parent === undefined ? name : owner(parent)
  }
  return owner
}

/** `own` holds the verdicts of the function and of the arrow functions lifted out of it. */
function standing(name: string, own: readonly JudgedFunction[], owner: (name: string) => string): Pick<FunctionOutcome, 'status' | 'reason'> {
  const open = own.filter((each) => each.status !== 'proven')
  if (open.length === 0) return { status: 'proven' }
  const failed = open.find((each) => each.rejected !== undefined) ?? open.find((each) => each.blockedBy.length === 0)
  if (failed !== undefined) return { status: 'unproven', reason: `${failed.name}: ${failed.rejected ?? 'it depends on a proof Lean rejected'}` }
  const others = [...new Set(open.flatMap((each) => each.blockedBy.map(owner)))].filter((each) => each !== name)
  if (others.length === 0) return { status: 'unproven', reason: 'it depends only on itself, and is not proven' }
  return { status: 'blocked', reason: `depends on unproven ${others.join(', ')}` }
}

/** The words of LEAN_WORDS the frontend accepts as a function's name. As a field's name each is quoted, so it may be one. */
export function acceptedLeanWords(): readonly string[] {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-words-'))
  try {
    const files = LEAN_WORDS.map((word, i) => {
      const name = fileName(`Word${i}`)
      writeFileSync(join(dir, name), `export function ${word}(a: bigint): bigint {\n  return a\n}\n`)
      return name
    })
    const { diagnostics } = compileFiles(
      files.map((name) => join(dir, name)),
      { sourceRoot: dir },
    )
    // TypeScript refuses its own keywords, such as `for`, before the subset is checked.
    const refused = new Set(diagnostics.map((each) => each.file))
    return LEAN_WORDS.filter((_, i) => !refused.has(files[i] ?? ''))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
