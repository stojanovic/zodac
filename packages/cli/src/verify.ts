import { readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { AstModule } from '@zodacjs/frontend'
import type { Command } from './args.ts'
import type { Config } from './config.ts'
import { compileModules, type GeneratedModule, readIfExists, renderModules, staleFiles } from './generate.ts'
import { astPath, blamed, errorsIn, lakeBuild, lastLines, LEAN_PROGRAM, modulePath, runLake } from './lake.ts'
import { compareFingerprint, currentLock, type Lock, lockPath, lockProblems, parseLock, propertyFingerprint, renderLock } from './lock.ts'
import { type Failed, recheck } from './placeholder.ts'
import { type Gate, propertyGate } from './properties.ts'
import {
  moduleReport,
  type ModuleReport,
  moduleSource,
  mutationReport,
  placeOf,
  propertyFails,
  propertyFileReport,
  type PropertyFileReport,
  type Report,
  summary,
  translationStatus,
  type Verdict,
} from './report.ts'
import { loadDrt, loadMutation, loadPropertyFacts, loadTests, type PropertyFacts } from './results.ts'
import { brokenProofs, CheckError, checkedVerdicts, type Target } from './statements.ts'

export type Found = {
  /** By module. A function of a module in `unbuilt` is `not-checked`. */
  readonly verdicts: ReadonlyMap<string, readonly Verdict[]>
  /** Why each module whose definitions do not build was not checked. */
  readonly unbuilt: ReadonlyMap<string, string>
  /** The first error of the definitions that do not build, with its detail lines. */
  readonly firstError: string | undefined
}

const LOG_ENTRY = /^(?:error: |warning: |info: |trace: |Some required |✖|⚠|✔|ℹ)/

function firstErrorOf(log: string): string | undefined {
  const lines = log.trimEnd().split('\n')
  const start = lines.findIndex((line) => line.startsWith('error: '))
  if (start === -1) return undefined
  const end = lines.findIndex((line, i) => i > start && LOG_ENTRY.test(line))
  return lines.slice(start, end === -1 ? lines.length : end).join('\n')
}

function unbuiltReason(log: string): string {
  const names = blamed(log)
  return names.length > 0 ? `${names.join(', ')} did not build` : (/^error: (.*)$/m.exec(log)?.[1] ?? 'lake gave no error')
}

/** Verdicts for a module that did not build: Lean's error for each function it names, and what stopped the others. */
async function notBuilt(leanProject: string, target: Target, log: string): Promise<readonly Verdict[]> {
  const broken = await brokenProofs(leanProject, target, errorsIn(log, `${modulePath(target.module)}/Equiv.lean`))
  const elsewhere = blamed(log).filter((m) => m !== `${target.module}.Equiv`)
  const cause =
    broken.size > 0 ? `: the proof of ${[...broken.keys()].join(', ')} failed` : elsewhere.length > 0 ? `: ${elsewhere.join(', ')} did not build` : ''
  return target.ast.functions.map(({ name }) => {
    const own = broken.get(name)
    return { name, status: 'unproven', reasons: [own === undefined ? `equivalence module did not build${cause}` : `Lean rejected the proof: ${own}`] }
  })
}

async function checkStatements(leanProject: string, targets: readonly Target[]): Promise<readonly (readonly Verdict[])[]> {
  if (targets.length === 0) return []
  const check = await runLake(leanProject, ['exe', LEAN_PROGRAM, 'check-statements', ...targets.flatMap((t) => [astPath(t.module), t.module])])
  return checkedVerdicts(check, targets)
}

/** Which of `modules` do not build, and the first error of building them together. */
async function unbuiltModules(lean: string, modules: readonly string[]): Promise<Omit<Found, 'verdicts'>> {
  const unbuilt = new Map<string, string>()
  const all = await lakeBuild(lean, modules)
  if (all.ok) return { unbuilt, firstError: undefined }
  // The exit code covers the whole build, so each module is asked for on its own; what built is not built again.
  for (const module of modules) {
    const one = modules.length === 1 ? all : await lakeBuild(lean, [module])
    if (!one.ok) unbuilt.set(module, unbuiltReason(one.log))
  }
  return { unbuilt, firstError: firstErrorOf(all.log) }
}

/** The verdicts of targets whose definitions build and whose equivalence modules do not. */
async function failedVerdicts(lean: string, failed: readonly Failed[], all: readonly Target[]): Promise<ReadonlyMap<string, readonly Verdict[]>> {
  const equivalences = new Set(all.map((t) => `${t.module}.Equiv`))
  // Lake keeps the old output of a module that no longer builds, and recheck knows which are outdated only among `failed`.
  const isKnown = failed.every(({ log }) => blamed(log).every((module) => equivalences.has(module)))
  const rechecked =
    failed.length > 0 && isKnown ? await recheck(lean, failed, new Map(all.map((t) => [t.module, t.ast]))) : new Map<string, readonly Verdict[]>()
  const found = new Map<string, readonly Verdict[]>()
  for (const { target, log } of failed) found.set(target.module, rechecked.get(target.module) ?? (await notBuilt(lean, target, log)))
  return found
}

/**
 * Each target's verdicts, from one build and one checker process when everything builds. A module that does not build
 * does not stop the others. `typesOnly` are modules without functions, which have only definitions to build.
 */
export async function verdicts(lean: string, targets: readonly Target[], typesOnly: readonly Target[] = []): Promise<Found> {
  const empty = targets.find(({ ast }) => ast.functions.length === 0)
  if (empty !== undefined) throw new CheckError(`${astPath(empty.module)} declares no functions, so there is nothing to verify`)
  const found = new Map<string, readonly Verdict[]>()
  const definitions = [...targets, ...typesOnly].map((t) => t.module)
  // Without a target `lake build` would build the project's default ones.
  if (definitions.length === 0) return { verdicts: found, unbuilt: new Map(), firstError: undefined }
  const all = await lakeBuild(lean, [...targets.map((t) => `${t.module}.Equiv`), ...typesOnly.map((t) => t.module)])
  if (!all.ok) process.stderr.write(lastLines(all.log) + '\n')
  const broken = all.ok ? { unbuilt: new Map<string, string>(), firstError: undefined } : await unbuiltModules(lean, definitions)
  const built: Target[] = []
  const failed: Failed[] = []
  for (const target of targets) {
    const { module, ast } = target
    const reason = broken.unbuilt.get(module)
    if (reason !== undefined) {
      found.set(
        module,
        ast.functions.map(({ name }) => ({ name, status: 'not-checked', reasons: [reason] })),
      )
      continue
    }
    const one = all.ok || definitions.length === 1 ? all : await lakeBuild(lean, [`${module}.Equiv`])
    if (one.ok) built.push(target)
    else failed.push({ target, log: one.log })
  }
  for (const [i, v] of (await checkStatements(lean, built)).entries()) found.set(built[i]?.module ?? '', v)
  for (const [module, v] of await failedVerdicts(lean, failed, [...targets, ...typesOnly])) found.set(module, v)
  return { verdicts: found, ...broken }
}

/** The last thing on stderr, so that it is not lost above the report. */
function printFirstError(firstError: string | undefined): void {
  if (firstError !== undefined) process.stderr.write(`The first error Lean reported:\n${firstError}\n`)
}

/** The single-module form has no TypeScript to compare with, so it reports the translation of the committed AST alone. */
export function toReport(module: string, found: readonly Verdict[]) {
  return {
    module,
    functions: found.map((v) => ({
      name: v.name,
      translation: { status: translationStatus(v), reasons: v.reasons },
      nodeComparison: { status: 'not-run' as const },
      properties: { status: 'not-tracked' as const },
    })),
  }
}

export async function verify(command: Extract<Command, { command: 'verify' }>): Promise<number> {
  let result: Found
  try {
    const ast = JSON.parse(await readFile(join(command.leanProject, astPath(command.module)), 'utf8')) as AstModule
    result = await verdicts(command.leanProject, [{ module: command.module, ast }])
  } catch (error) {
    process.stderr.write(`zodac verify: ${(error as Error).message}\n`)
    return 2
  }
  const found = result.verdicts.get(command.module) ?? []
  if (command.json) process.stdout.write(JSON.stringify(toReport(command.module, found)) + '\n')
  else
    for (const v of found) {
      const status = translationStatus(v)
      const translation = status === 'proven' ? status : `${status.replace('-', ' ')} (${v.reasons.join('; ')})`
      process.stdout.write(`${v.name}: translation from AST ${translation} | Node comparison: not run | properties: not tracked\n`)
    }
  if (result.unbuilt.size > 0) {
    printFirstError(result.firstError)
    return 2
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
  const { formatDiagnostic } = await import('@zodacjs/frontend')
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
  let unbuilt: Found['unbuilt'] = new Map()
  let firstError: Found['firstError']
  try {
    const current = await committedModules(config)
    if (current === undefined) return 1
    const { lean, zodac } = current.lock
    const files = await loadPropertyFacts(config, current.hashes)
    // Without a property file no saved result can be current, whatever the tool.
    const tool = files.length === 0 ? '' : await propertyFingerprint(config)
    const checked = await moduleReports(config, current, { files, tool })
    const { modules } = checked
    unbuilt = checked.unbuilt
    firstError = checked.firstError
    for (const [module, reason] of unbuilt) process.stderr.write(`error: ${module} was not checked (${reason})\n`)
    // `approvals` without `properties` is what is left when a change drops the property files, which needs the base to notice.
    const gated = files.length > 0 || config.approvals !== undefined || options.base !== undefined
    const input = { configFile: options.config, base: options.base, modules: current.modules, files, helpers: true, unbuilt }
    const gate = gated ? await propertyGate(config, input) : undefined
    const properties = await propertyReports(config, files, { tool, judged: gate?.judged })
    report = { version: 1, lean, zodac, modules, properties, ...(gate === undefined ? {} : { approvals: gate.approvals }) }
  } catch (error) {
    process.stderr.write(`zodac verify: ${(error as Error).message}\n`)
    printFirstError(firstError)
    return 2
  }
  for (const r of report.modules.filter(({ module }) => !unbuilt.has(module))) {
    for (const f of r.functions.filter((g) => g.translation.status !== 'proven')) {
      const what = `${r.module}.${f.name} is unproven (${f.translation.reasons.join('; ')})`
      process.stderr.write(`${r.mustProve ? 'error' : 'warning'}: ${placeOf(r, f)}: ${what}\n`)
    }
  }
  process.stdout.write(options.json ? JSON.stringify(report) + '\n' : summary(report, options.config))
  if (unbuilt.size > 0) {
    printFirstError(firstError)
    return 2
  }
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

type CheckedModules = Omit<Found, 'verdicts'> & { readonly modules: readonly ModuleReport[] }

async function moduleReports(config: Config, { modules, hashes }: Committed, judges: Judges): Promise<CheckedModules> {
  // A module of types only, which other modules import, has no statement to check: it reports 0/0.
  const all = modules.map((m) => ({ module: m.entry.module, ast: m.ast }))
  const targets = all.filter((t) => t.ast.functions.length > 0)
  const typesOnly = all.filter((t) => t.ast.functions.length === 0)
  const { verdicts: found, unbuilt, firstError } = await verdicts(config.lean, targets, typesOnly)
  const drtTool = await compareFingerprint(config)
  const { functionLines } = await import('@zodacjs/frontend')
  const reports: ModuleReport[] = []
  for (const { entry, ast } of modules) {
    const { module } = entry
    const mutation = mutationReport(await loadMutation(config, module), { module, source: moduleSource(module, ast, hashes), ...judges })
    const lines = functionLines(await readFile(entry.file, 'utf8'))
    const report = moduleReport({ entry, ast, lines, verdicts: found.get(module) ?? [], hashes, drt: await loadDrt(config, module), drtTool, mutation })
    // Always written, so its time says when the module was last verified.
    await writeFile(join(config.lean, `${modulePath(entry.module)}.report.json`), JSON.stringify(report, null, 2) + '\n')
    reports.push(report)
  }
  return { modules: reports, unbuilt, firstError }
}
