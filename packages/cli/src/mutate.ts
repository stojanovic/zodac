import { readBase } from '@zodacjs/governance'
import { type Config, ConfigError } from './config.ts'
import { type Lock, parseLock, propertyFingerprint } from './lock.ts'
import { moduleSource, type Mutation, mutationLines, mutationReport } from './report.ts'
import { covering, coveringSource, loadMutation, loadPropertyFacts, type PropertyFacts, type SavedMutation, saveMutation } from './results.ts'
import { buildProperties, loadInputs, sourceModules } from './test.ts'
import { committedModules } from './verify.ts'

type Options = { readonly base: string | undefined; readonly module: string | undefined; readonly runs: number; readonly seed: number }

/** The lock at `base`, or undefined when that commit has none. A lock there that cannot be read throws. */
function lockAt(config: Config, base: string): Lock | undefined {
  const text = readBase({ dir: config.dir, base, branch: config.approvals?.branch ?? 'main' }).read('zodac.lock')
  if (text === undefined) return undefined
  try {
    return parseLock(text)
  } catch (error) {
    throw new Error(`cannot compare with the zodac.lock at ${base}, so run without --base: ${(error as Error).message}`, { cause: error })
  }
}

/** The modules with an entry that was added, removed or changed between the two locks. */
export function changedModules(base: Lock, current: Lock): ReadonlySet<string> {
  const changed = new Set<string>()
  for (const key of new Set([...base.entries.keys(), ...current.entries.keys()])) {
    const [before, after] = [base.entries.get(key), current.entries.get(key)]
    const same = before?.ast === after?.ast && before?.definition === after?.definition && before?.statement === after?.statement
    if (!same) changed.add(key.slice(0, key.lastIndexOf('.')))
  }
  return changed
}

function selected(config: Config, options: Options, lock: Lock): readonly string[] {
  const asked = config.modules.map((m) => m.module).filter((module) => options.module === undefined || module === options.module)
  if (options.base === undefined) return asked
  const before = lockAt(config, options.base)
  if (before === undefined) return asked
  const changed = changedModules(before, lock)
  return asked.filter((module) => changed.has(module))
}

/**
 * The listed properties that killed nothing and give no reason for it. That is a claim about every module a property
 * file covers, so it needs a current result for each of them.
 */
function idleLines(facts: PropertyFacts, results: ReadonlyMap<string, SavedMutation>): readonly string[] {
  const missing = facts.entry.covers.filter((module) => !results.has(module))
  if (missing.length > 0) return [`${facts.entry.module}: no current result for ${missing.join(', ')}, so properties that kill nothing are not listed`]
  return facts.registry.properties.flatMap(({ killsNothing }, i) => {
    const name = facts.theorems[i] ?? ''
    const kills = facts.entry.covers.reduce((sum, module) => sum + (results.get(module)?.killsByProperty[name] ?? 0), 0)
    // One that judged nothing has its reason beside the module's scores, and strengthening it would not help.
    const unjudged = facts.entry.covers.some((module) => Object.hasOwn(results.get(module)?.unjudged ?? {}, name))
    return kills > 0 || killsNothing !== undefined || unjudged
      ? []
      : [`${name} killed nothing: strengthen it, or give the reason as 'killsNothing' in its registry`]
  })
}

/** Scores each selected module and saves it. Survivors are a result, not a failure; a property false on the unchanged module is. */
export async function mutateProject(config: Config, options: Options): Promise<number> {
  if (options.module !== undefined && !config.modules.some((m) => m.module === options.module)) {
    throw new ConfigError(`${options.module} is not listed in the config`)
  }
  const current = await committedModules(config)
  if (current === undefined) return 1
  const chosen = selected(config, options, current.lock)
  if (chosen.length === 0) {
    process.stdout.write(`no module to mutate: their zodac.lock entries are the same at ${options.base ?? ''}\n`)
    return 0
  }
  const all = await loadPropertyFacts(config, current.hashes)
  // A property file that lists nothing can judge nothing.
  const files = all.filter((file) => file.theorems.length > 0)
  const covered = chosen.filter((module) => covering(files, module).length > 0)
  for (const module of chosen) if (!covered.includes(module)) process.stdout.write(`${module}: no property covers it\n`)
  if (covered.length === 0) return 0

  const judges = files.filter((file) => file.entry.covers.some((module) => covered.includes(module)))
  await buildProperties(config, judges)
  // Loaded here, not at the top: it pulls in the TypeScript compiler, which help never needs.
  const { BaselineError, mutateModule } = await import('@zodacjs/properties')
  const { runs, seed } = options
  const tool = await propertyFingerprint(config)
  const modules = sourceModules(current.modules)
  const now = (module: string) => {
    const found = current.modules.find((m) => m.entry.module === module)
    if (found === undefined) throw new Error(`${module} was not compiled`)
    return { module, source: moduleSource(module, found.ast, current.hashes), tool, files: all }
  }
  const results = new Map<string, SavedMutation>()
  for (const module of covered) {
    const own = covering(files, module)
    const properties = []
    for (const facts of own) {
      const theorems = facts.registry.properties.map((p) => p.theorem)
      properties.push({ module: facts.entry.module, covers: facts.entry.covers, theorems, inputs: await loadInputs(facts) })
    }
    const checks = [...new Set(own.flatMap((file) => file.registry.checks))]
    let result
    try {
      result = await mutateModule({ lean: config.lean, module, modules, properties, runs, seed, checks })
    } catch (error) {
      if (!(error instanceof BaselineError)) throw error
      process.stderr.write(`zodac mutate: ${error.message}\n`)
      return 1
    }
    const facts = now(module)
    const about = { version: 1, module, tool, seed, runs, source: facts.source, properties: coveringSource(all, module) } as const
    const saved: SavedMutation = { ...about, ...result }
    await saveMutation(config, saved)
    results.set(module, saved)
    print([module, ...mutationLines(mutationReport(saved, facts))])
  }
  for (const module of new Set(judges.flatMap((file) => file.entry.covers))) {
    if (results.has(module)) continue
    const saved = await loadMutation(config, module)
    const report: Mutation = mutationReport(saved, now(module))
    if (saved !== undefined && report.status === 'scored') results.set(module, saved)
  }
  print(judges.flatMap((file) => idleLines(file, results)))
  return 0
}

function print(lines: readonly string[]): void {
  for (const line of lines) process.stdout.write(line + '\n')
}
