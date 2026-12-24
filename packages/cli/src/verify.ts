import { readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { AstModule } from '@zodac/frontend'
import type { Command } from './args.ts'
import type { Config } from './config.ts'
import { compileModules, type GeneratedModule, readIfExists, renderModules, staleFiles } from './generate.ts'
import { astPath, lakeBuild, lastLines, modulePath, runLake } from './lake.ts'
import { compareFingerprint, currentLock, type Lock, lockPath, lockProblems, parseLock, propertyFingerprint, renderLock } from './lock.ts'
import { type Gate, propertyGate } from './properties.ts'
import {
  moduleReport,
  type ModuleReport,
  moduleSource,
  mutationReport,
  propertyFails,
  propertyFileReport,
  type PropertyFileReport,
  type Report,
  summary,
  type Verdict,
} from './report.ts'
import { loadDrt, loadMutation, loadPropertyFacts, loadTests, type PropertyFacts } from './results.ts'

/** A failure of the tooling, not of a proof: reported with exit code 2, never as a verdict. */
class CheckError extends Error {}

type Target = { readonly module: string; readonly ast: AstModule }

function isVerdict(v: unknown): v is Verdict {
  if (typeof v !== 'object' || v === null) return false
  const { name, status, reasons } = v as Record<string, unknown>
  return typeof name === 'string' && typeof status === 'string' && Array.isArray(reasons) && reasons.every((r) => typeof r === 'string')
}

/** One line of check-statements output per module, in the order they were asked for. */
function parseVerdicts(stdout: string, targets: readonly Target[]): readonly (readonly Verdict[])[] {
  // Lake's build log may come first.
  const lines = stdout.trimEnd().split('\n').slice(-targets.length)
  return targets.map(({ module, ast }, i) => {
    const line = lines[i] ?? ''
    let functions: unknown
    try {
      const parsed = JSON.parse(line) as { module?: unknown; functions?: unknown }
      if (parsed.module === module) functions = parsed.functions
    } catch {
      // Falls through to the error below: lake's build log or nothing at all.
    }
    if (!Array.isArray(functions) || !functions.every(isVerdict)) {
      throw new CheckError(`check-statements printed no verdicts for ${module}; it printed: ${line || '(nothing)'}`)
    }
    // The verdicts must cover exactly the AST's functions.
    const found = functions.map((v) => v.name).join(', ')
    const declared = ast.functions.map((f) => f.name).join(', ')
    if (found !== declared) throw new CheckError(`check-statements reported ${found} for ${module}, but the AST declares ${declared}`)
    return functions
  })
}

/** The functions whose proofs Lean rejected, with its message, from the lines of its errors in the equivalence file. */
async function brokenProofs(leanProject: string, target: Target, log: string): Promise<ReadonlyMap<string, string>> {
  const file = `${modulePath(target.module)}/Equiv.lean`
  const text = (await readIfExists(join(leanProject, file)))?.split('\n') ?? []
  const names = new Set(target.ast.functions.map((f) => f.name))
  const broken = new Map<string, string>()
  for (const [, path, line, message] of log.matchAll(/^error: (.+?\.lean):(\d+):\d+: (.*)$/gm)) {
    if (path !== file) continue
    const theorem = text.slice(0, Number(line)).findLast((l) => l.startsWith('theorem '))
    const name = /^theorem (\w+)__(?:limit|within|correct|returns|applies|imported)\b/.exec(theorem ?? '')?.[1]
    if (name !== undefined && names.has(name) && !broken.has(name)) broken.set(name, `${message} (${file}:${line})`)
  }
  return broken
}

/** Verdicts for a module that did not build: Lean's error for each function it names, and what stopped the others. */
async function notBuilt(leanProject: string, target: Target, log: string): Promise<readonly Verdict[]> {
  const broken = await brokenProofs(leanProject, target, log)
  const elsewhere = [...log.matchAll(/^- (\S+)$/gm)].map((m) => m[1]).filter((m) => m !== `${target.module}.Equiv`)
  const cause =
    broken.size > 0 ? `: the proof of ${[...broken.keys()].join(', ')} failed` : elsewhere.length > 0 ? `: ${elsewhere.join(', ')} did not build` : ''
  return target.ast.functions.map(({ name }) => {
    const own = broken.get(name)
    return { name, status: 'unproven', reasons: [own === undefined ? `equivalence module did not build${cause}` : `Lean rejected the proof: ${own}`] }
  })
}

async function checkStatements(leanProject: string, targets: readonly Target[]): Promise<readonly (readonly Verdict[])[]> {
  if (targets.length === 0) return []
  const check = await runLake(leanProject, ['exe', '@zodac/check-statements', ...targets.flatMap((t) => [astPath(t.module), t.module])])
  if (check.code !== 0 && check.code !== 1) throw new CheckError(`check-statements failed (exit ${check.code}): ${check.stderr.trimEnd()}`)
  const found = parseVerdicts(check.stdout, targets)
  const allProven = found.flat().every((v) => v.status === 'proven')
  if (allProven !== (check.code === 0)) throw new CheckError(`check-statements exited ${check.code}, which disagrees with its verdicts`)
  return found
}

/** Each target's verdicts, from one build and one checker process. A module that does not build does not stop the others. */
async function verdicts(leanProject: string, targets: readonly Target[]): Promise<ReadonlyMap<string, readonly Verdict[]>> {
  const empty = targets.find(({ ast }) => ast.functions.length === 0)
  if (empty !== undefined) throw new CheckError(`${astPath(empty.module)} declares no functions, so there is nothing to verify`)
  const build = (modules: readonly Target[]) =>
    lakeBuild(
      leanProject,
      modules.map((t) => `${t.module}.Equiv`),
    )
  const found = new Map<string, readonly Verdict[]>()
  const all = await build(targets)
  if (!all.ok) {
    process.stderr.write(lastLines(all.log) + '\n')
    // The exit code covers the whole build, so each module is asked for on its own; what built is not built again.
    for (const target of targets) {
      const one = targets.length === 1 ? all : await build([target])
      if (!one.ok) found.set(target.module, await notBuilt(leanProject, target, one.log))
    }
  }
  const built = targets.filter((t) => !found.has(t.module))
  for (const [i, v] of (await checkStatements(leanProject, built)).entries()) found.set(built[i]?.module ?? '', v)
  return found
}

/** The single-module form has no TypeScript to compare with, so it reports the translation of the committed AST alone. */
export function toReport(module: string, found: readonly Verdict[]) {
  return {
    module,
    functions: found.map((v) => ({
      name: v.name,
      translation: { status: v.status === 'proven' ? ('proven' as const) : ('unproven' as const), reasons: v.reasons },
      nodeComparison: { status: 'not-run' as const },
      properties: { status: 'not-tracked' as const },
    })),
  }
}

export async function verify(command: Extract<Command, { command: 'verify' }>): Promise<number> {
  let found: readonly Verdict[]
  try {
    const ast = JSON.parse(await readFile(join(command.leanProject, astPath(command.module)), 'utf8')) as AstModule
    found = (await verdicts(command.leanProject, [{ module: command.module, ast }])).get(command.module) ?? []
  } catch (error) {
    process.stderr.write(`zodac verify: ${(error as Error).message}\n`)
    return 2
  }
  if (command.json) process.stdout.write(JSON.stringify(toReport(command.module, found)) + '\n')
  else
    for (const v of found) {
      const translation = v.status === 'proven' ? 'proven' : `unproven (${v.reasons.join('; ')})`
      process.stdout.write(`${v.name}: translation from AST ${translation} | Node comparison: not run | properties: not tracked\n`)
    }
  return found.length > 0 && found.every((v) => v.status === 'proven') ? 0 : 1
}

/** Every way the committed files differ from what the current source generates. Empty means they are the same program. */
export async function generatedProblems(config: Config, modules: readonly GeneratedModule[], current: Lock): Promise<readonly string[]> {
  const problems: string[] = []
  const text = await readIfExists(lockPath(config))
  let committed: Lock | undefined
  if (text === undefined) problems.push('zodac.lock is missing')
  else {
    try {
      committed = parseLock(text)
      problems.push(...lockProblems(committed, current).map((p) => `zodac.lock: ${p}`))
      // Reordered or repeated lines hold the same entries, and still are not the file compile writes.
      if (problems.length === 0 && renderLock(current) !== text) problems.push('zodac.lock is not in the form compile writes')
    } catch (error) {
      problems.push((error as Error).message)
    }
  }
  for (const [module, files] of await staleFiles(config, modules)) {
    // The lock says which side moved: with the module's entries unchanged, only an edit explains a different file.
    const known = committed?.zodac === current.zodac ? committed.entries : undefined
    const own = [...current.entries.keys(), ...(known?.keys() ?? [])].filter((key) => key.slice(0, key.lastIndexOf('.')) === module)
    const changed = known !== undefined && own.some((key) => known.get(key)?.ast !== current.entries.get(key)?.ast)
    const unchanged = 'though none of its functions changed: it was edited by hand, declarations moved, or a type none of them uses changed'
    for (const path of files) {
      const why = changed ? `is out of date: ${module} changed` : `is not what the source generates${known === undefined ? '' : `, ${unchanged}`}`
      problems.push(`${join(relative(config.dir, config.lean), path)} ${why}`)
    }
  }
  return problems
}

export type Committed = {
  readonly modules: readonly GeneratedModule[]
  readonly lock: Lock
  /** The `ast` hash of every function, by `<Module>.<function>`. */
  readonly hashes: ReadonlyMap<string, string>
}

/**
 * Compiles the project once and compares the committed files with what it generates. A result about an outdated file
 * would be about another program, so on a difference this prints every one and returns undefined.
 */
export async function committedModules(config: Config): Promise<Committed | undefined> {
  const { formatDiagnostic } = await import('@zodac/frontend')
  const compiled = await compileModules(config)
  if (compiled.diagnostics.length > 0) {
    for (const d of compiled.diagnostics) process.stderr.write(formatDiagnostic(d) + '\n')
    return undefined
  }
  const modules = await renderModules(config, compiled.modules)
  const lock = await currentLock(config, modules)
  const problems = await generatedProblems(config, modules, lock)
  if (problems.length > 0) {
    for (const p of problems) process.stderr.write(`error: ${p}\n`)
    process.stderr.write('The committed files are not what the TypeScript generates: run zodac compile --config and commit the result.\n')
    return undefined
  }
  return { modules, lock, hashes: new Map([...lock.entries].map(([key, entry]) => [key, entry.ast])) }
}

/** `config` is the config's path, `base` the commit its approvals are compared with instead of the configured branch. */
type VerifyOptions = { readonly json: boolean; readonly config: string; readonly base: string | undefined }

/** Compares the committed files with what the current source generates, then builds and checks every module and property. */
export async function verifyProject(config: Config, options: VerifyOptions): Promise<number> {
  let report: Report
  try {
    const current = await committedModules(config)
    if (current === undefined) return 1
    const { lean, zodac } = current.lock
    const files = await loadPropertyFacts(config, current.hashes)
    // Without a property file no saved result can be current, whatever the tool.
    const tool = files.length === 0 ? '' : await propertyFingerprint(config)
    const modules = await moduleReports(config, current, { files, tool })
    // `approvals` without `properties` is what is left when a change drops the property files, which needs the base to notice.
    const gated = files.length > 0 || config.approvals !== undefined || options.base !== undefined
    const input = { configFile: options.config, base: options.base, modules: current.modules, files, helpers: true }
    const gate = gated ? await propertyGate(config, input) : undefined
    const properties = await propertyReports(config, files, { tool, judged: gate?.judged })
    report = { version: 1, lean, zodac, modules, properties, ...(gate === undefined ? {} : { approvals: gate.approvals }) }
  } catch (error) {
    process.stderr.write(`zodac verify: ${(error as Error).message}\n`)
    return 2
  }
  for (const r of report.modules) {
    for (const f of r.functions.filter((g) => g.translation.status !== 'proven')) {
      process.stderr.write(`${r.mustProve ? 'error' : 'warning'}: ${r.module}.${f.name} is unproven (${f.translation.reasons.join('; ')})\n`)
    }
  }
  process.stdout.write(options.json ? JSON.stringify(report) + '\n' : summary(report, options.config))
  return fails(report) ? 1 : 0
}

function fails({ modules, properties, approvals }: Report): boolean {
  return (
    modules.some((r) => r.mustProve && r.proven < r.total) ||
    properties.some((file) => file.problems.length > 0 || file.properties.some(propertyFails)) ||
    (approvals !== undefined && approvals.problems.length > 0)
  )
}

type Judged = { readonly tool: string; readonly judged: Gate['judged'] | undefined }

/** One report per property file, in the order of `files`. */
export async function propertyReports(config: Config, files: readonly PropertyFacts[], { tool, judged }: Judged): Promise<readonly PropertyFileReport[]> {
  const reports: PropertyFileReport[] = []
  for (const facts of files) {
    const { module } = facts.entry
    const file = join(relative(config.dir, config.lean), `${modulePath(module)}.lean`)
    reports.push(propertyFileReport(facts, { file, saved: await loadTests(config, module), tool, judged: judged?.get(module) }))
  }
  return reports
}

type Judges = { readonly files: readonly PropertyFacts[]; readonly tool: string }

async function moduleReports(config: Config, { modules, hashes }: Committed, judges: Judges): Promise<readonly ModuleReport[]> {
  // A module of types only, which other modules import, has no statement to check: it reports 0/0.
  const targets = modules.filter((m) => m.ast.functions.length > 0).map((m) => ({ module: m.entry.module, ast: m.ast }))
  const found = targets.length === 0 ? new Map<string, readonly Verdict[]>() : await verdicts(config.lean, targets)
  const drtTool = await compareFingerprint(config)
  const reports: ModuleReport[] = []
  for (const { entry, ast } of modules) {
    const { module } = entry
    const mutation = mutationReport(await loadMutation(config, module), { module, source: moduleSource(module, ast, hashes), ...judges })
    const report = moduleReport({ entry, ast, verdicts: found.get(module) ?? [], hashes, drt: await loadDrt(config, module), drtTool, mutation })
    // Always written, so its time says when the module was last verified.
    await writeFile(join(config.lean, `${modulePath(entry.module)}.report.json`), JSON.stringify(report, null, 2) + '\n')
    reports.push(report)
  }
  return reports
}
