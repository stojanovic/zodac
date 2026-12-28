import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { delimiter, join, resolve } from 'node:path'
import type { AstModule } from '@zodac/frontend'
import { toolProject } from '@zodac/properties/lean-project'
import { astPath, lakeBuild, type LakeRun, lastLines, modulePath, runProgram } from '../lake.ts'
import { blame, compileCopy, type Options, SORRY, startLean } from '../placeholder.ts'
import { brokenProofs, checkedVerdicts, CheckError, type Target } from '../statements.ts'

export type Source = { readonly module: string; readonly ast: AstModule; readonly definitions: string; readonly equivalence: string }

export type JudgedFunction = {
  readonly name: string
  readonly status: 'proven' | 'unproven'
  /** Lean's message, when this function's own proof was rejected. */
  readonly rejected?: string
  /** What the checker holds against the theorem itself. That is a fault of Zodac, never a proof limit. */
  readonly refused?: string
  /** The unproven functions it depends on, when its own proof was not rejected. */
  readonly blockedBy: readonly string[]
}

export type Built =
  | { readonly kind: 'unbuilt'; readonly error: string }
  | { readonly kind: 'timeout'; readonly stage: 'definitions' | 'proofs' | 'check' }
  | { readonly kind: 'judged'; readonly functions: readonly JudgedFunction[] }

export type BuildOptions = {
  /** A Lean project whose Semantics, translate and check-statements are used. It may be another checkout's. */
  readonly lean: string
  /** An empty directory of the caller's. */
  readonly dir: string
  readonly workers: number
  readonly timeLimitMs: number
  readonly onBuilt?: () => void
}

type Place = { readonly source: string; readonly built: string; readonly checker: string; readonly run: Options & { readonly timeout: number } }

/** One result per source, in order. One source never changes the result of another. */
export async function buildPrograms(sources: readonly Source[], options: BuildOptions): Promise<readonly Built[]> {
  const { workers, timeLimitMs } = options
  // No worker would build nothing, and spawn takes a timeout of 0 for no limit.
  for (const [name, value] of Object.entries({ workers, timeLimitMs })) {
    if (!Number.isInteger(value) || value < 1) throw new Error(`${name} is ${value}: use a whole number above 0`)
  }
  rejectSharedFiles(sources)
  const lean = resolve(options.lean)
  const { dir, leanPath } = toolProject(lean)
  const build = await lakeBuild(lean, ['@zodac/check-statements'])
  if (!build.ok) throw new CheckError(`check-statements did not build:\n${lastLines(build.log)}`)
  const source = join(resolve(options.dir), 'source')
  const built = join(resolve(options.dir), 'built')
  await mkdir(source)
  await mkdir(built)
  // `lean` is elan's proxy, which picks the version from its working directory.
  await symlink(join(lean, 'lean-toolchain'), join(source, 'lean-toolchain'))
  const env = { ...process.env, LEAN_PATH: [built, leanPath].join(delimiter) }
  const place = { source, built, checker: join(dir, '.lake/build/bin/check-statements'), run: { cwd: source, env, timeout: timeLimitMs } }
  return inParallel(sources, workers, async (each) => {
    const result = await buildProgram(place, each)
    options.onBuilt?.()
    return result
  })
}

function rejectSharedFiles(sources: readonly Source[]): void {
  const seen = new Set<string>()
  for (const { module } of sources) {
    for (const name of [module, `${module}.Equiv`]) {
      if (seen.has(name)) throw new Error(`two programs write ${name}: give each a module name of its own`)
      seen.add(name)
    }
  }
}

/** After a failure nothing new starts, and it throws once nothing runs any more, so the caller can remove the directory. */
export async function inParallel<T, R>(items: readonly T[], workers: number, run: (item: T) => Promise<R>): Promise<readonly R[]> {
  const results: R[] = []
  const queue = [...items.entries()].toReversed()
  const work = async () => {
    try {
      for (let next = queue.pop(); next !== undefined; next = queue.pop()) results[next[0]] = await run(next[1])
    } catch (error) {
      queue.length = 0
      throw error
    }
  }
  const finished = await Promise.allSettled(Array.from({ length: Math.min(workers, items.length) }, work))
  for (const each of finished) if (each.status === 'rejected') throw each.reason
  return results
}

async function buildProgram(place: Place, { module, ast, definitions, equivalence }: Source): Promise<Built> {
  const { source, built, checker, run } = place
  const target: Target = { module, ast }
  const path = modulePath(module)
  await mkdir(join(source, path), { recursive: true })
  await mkdir(join(built, path), { recursive: true })
  await writeFile(join(source, `${path}.lean`), definitions)
  await writeFile(join(source, `${path}/Equiv.lean`), equivalence)
  await writeFile(join(source, astPath(module)), JSON.stringify(ast, null, 2) + '\n')

  const compiled = await limited(run.timeout, () => lean([`--root=${source}`, '-o', join(built, `${path}.olean`), join(source, `${path}.lean`)], run))
  if (compiled.timedOut) return { kind: 'timeout', stage: 'definitions' }
  if (compiled.code !== 0) return { kind: 'unbuilt', error: firstError(compiled, `${path}.lean`) }

  const started = performance.now()
  const errors = await compileCopy(built, { target, log: '' }, run)
  if (errors === undefined) {
    const slow = passed(run.timeout, started)
    // What compileCopy tried last: the original's lines, without the proofs that were only rejected.
    const last = await limited(run.timeout, () => lean([`--root=${built}`, join(built, `${path}/Equiv.lean`)], run))
    if (last.timedOut || (slow && last.code === 0)) return { kind: 'timeout', stage: 'proofs' }
    return { kind: 'unbuilt', error: firstError(last, `${path}/Equiv.lean`) }
  }

  const rejected = await brokenProofs(source, target, errors)
  const check = await limited(run.timeout, () => runProgram(checker, [join(source, astPath(module)), module], run))
  if (check.timedOut) return { kind: 'timeout', stage: 'check' }
  const checked = checkedVerdicts(check, [target])
  const refusals = new Map(checked.flat().map(({ name, status, reasons }) => [name, status === 'proven' ? '' : refusal(status, reasons)]))
  const verdicts = blame([{ target, rejected }], checked, new Map([[module, ast]])).get(module) ?? []
  return {
    kind: 'judged',
    functions: verdicts.map(({ name, status, reasons }): JudgedFunction => {
      const own = rejected.get(name)
      if (status === 'proven' && own === undefined) return { name, status, blockedBy: [] }
      const refused = refusals.get(name) ?? ''
      const found = own === undefined ? { blockedBy: reasons.flatMap(unprovenIn) } : { rejected: own, blockedBy: [] }
      return { name, status: 'unproven', ...found, ...(refused === '' ? {} : { refused }) }
    }),
  }
}

/** What the checker holds against a theorem besides the placeholder of a rejected proof, which is a proof limit. */
function refusal(status: string, reasons: readonly string[]): string {
  if (reasons.length === 0) return `the checker says ${status} and gives no reason`
  return reasons.filter((reason) => reason !== SORRY).join('; ')
}

const DEPENDS = 'depends on unproven '

const unprovenIn = (reason: string): readonly string[] => (reason.startsWith(DEPENDS) ? reason.slice(DEPENDS.length).split(', ') : [])

async function lean(args: readonly string[], options: Options): Promise<LakeRun> {
  const run = await startLean(['--json', ...args], options)
  if (run === undefined) throw new Error('there is no lean to start: install elan, and put lean on the PATH')
  return run
}

/** Node may count from a little before the start of the process. */
const passed = (limit: number, started: number): boolean => performance.now() - started >= limit * 0.9

/** A crash also leaves no exit code, so only the time tells whether the limit ended the process. */
async function limited(limit: number, start: () => Promise<LakeRun>): Promise<LakeRun & { readonly timedOut: boolean }> {
  const started = performance.now()
  const run = await start()
  return { ...run, timedOut: run.code === null && passed(limit, started) }
}

type Message = { readonly severity?: unknown; readonly pos?: { readonly line?: unknown } | null; readonly data?: unknown } | null

/** The first error `lean --json` printed, with its line. A run that failed without one gives what it wrote to stderr. */
function firstError(run: LakeRun, file: string): string {
  for (const text of run.stdout.split('\n')) {
    let message: Message
    try {
      message = JSON.parse(text) as Message
    } catch {
      continue
    }
    if (message?.severity === 'error') return `${file}:${String(message.pos?.line ?? 0)}: ${String(message.data)}`
  }
  return `${file}: lean ended with ${run.code === null ? 'a crash' : `exit code ${run.code}`} and no error message. ${lastLines(run.stderr)}`.trimEnd()
}
