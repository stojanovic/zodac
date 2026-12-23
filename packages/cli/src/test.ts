import { pathToFileURL } from 'node:url'
import type { ModuleInputs, SourceModule } from '@zodac/properties'
import type { Config } from './config.ts'
import type { CompiledModule } from './generate.ts'
import { lakeBuild, lastLines } from './lake.ts'
import { propertyFingerprint } from './lock.ts'
import { testText } from './report.ts'
import { loadPropertyFacts, type PropertyFacts, saveTests } from './results.ts'
import { committedModules } from './verify.ts'

export function sourceModules(modules: readonly CompiledModule[]): readonly SourceModule[] {
  return modules.map(({ entry, ast }) => ({ file: entry.file, module: entry.module, ast }))
}

export async function buildProperties(config: Config, files: readonly PropertyFacts[]): Promise<void> {
  const { ok, log } = await lakeBuild(config.lean, ['property-run', ...files.map((file) => file.entry.module)])
  if (!ok) throw new Error(`the property files did not build:\n${lastLines(log)}`)
}

/** The arbitraries of every file's `inputs` module, by full Lean type name. */
export async function loadInputs(files: readonly PropertyFacts[]): Promise<ModuleInputs> {
  const merged = new Map<string, ModuleInputs[string]>()
  for (const { entry } of files) {
    if (entry.inputs === undefined) continue
    const { inputs } = (await import(pathToFileURL(entry.inputs).href)) as { readonly inputs?: unknown }
    if (typeof inputs !== 'object' || inputs === null) throw new Error(`${entry.inputs} must export 'inputs', an object of arbitraries by Lean type name`)
    for (const [type, arbitrary] of Object.entries(inputs as ModuleInputs)) {
      if (merged.has(type) && merged.get(type) !== arbitrary) throw new Error(`${entry.inputs} gives ${type} another arbitrary than an earlier inputs file`)
      merged.set(type, arbitrary)
    }
  }
  return Object.fromEntries(merged)
}

/** Tests every listed property of every property file, also after one fails, and returns 1 on any counterexample. */
export async function testProject(config: Config, options: { readonly runs: number; readonly seed: number }): Promise<number> {
  if (config.properties.length === 0) throw new Error(`the config lists no 'properties', so there is nothing to test`)
  const current = await committedModules(config)
  if (current === undefined) return 1
  // Loaded here, not at the top: it pulls in the TypeScript compiler, which help never needs.
  const { testProperties, withImports } = await import('@zodac/properties')
  const { runs, seed } = options
  const files = await loadPropertyFacts(config, current.hashes)
  const tool = await propertyFingerprint(config)
  await buildProperties(config, files)
  const modules = sourceModules(current.modules)
  process.stdout.write(`seed ${seed}\n`)
  let failed = false
  for (const facts of files) {
    const { module, covers } = facts.entry
    process.stdout.write(`properties ${module}\n`)
    const theorems = facts.registry.properties.map((p) => p.theorem)
    if (theorems.length === 0) process.stdout.write('the registry lists no properties, so there is nothing to test\n')
    const properties =
      theorems.length === 0
        ? {}
        : await testProperties({ lean: config.lean, module, modules: withImports(modules, covers), theorems, runs, seed, inputs: await loadInputs([facts]) })
    await saveTests(config, { version: 1, module, tool, seed, runs, source: facts.source, properties })
    for (const [i, theorem] of theorems.entries()) {
      const result = properties[theorem]
      if (result === undefined) throw new Error(`no result for ${facts.theorems[i] ?? theorem}`)
      process.stdout.write(`${facts.theorems[i] ?? theorem}: ${testText(result)}\n`)
      if (result.status === 'failed') failed = true
    }
  }
  return failed ? 1 : 0
}
