import { readFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fullName, parseRegistry, type Registry, registryPath } from '@zodac/governance'
import type { MutationResult, PropertyResult } from '@zodac/properties'
import type { Config, ConfigProperties } from './config.ts'
import { readIfExists, writeChanged } from './generate.ts'
import { modulePath } from './lake.ts'
import { hashOf, isToolLibrary } from './lock.ts'

type Run = { readonly version: 1; readonly module: string; readonly tool: string; readonly seed: number; readonly runs: number; readonly source: string }

/** What `zodac test` saves for a property file. `source` is its `propertySource`. */
export type SavedTests = Run & { readonly properties: Readonly<Record<string, PropertyResult>> }

/** What `zodac mutate` saves for a module. `source` is the module's own hash, `properties` its `coveringSource`. */
export type SavedMutation = Run & { readonly properties: string } & MutationResult

/** What `zodac drt` saves for a module: each function's cases beside the hash of the source they ran on. */
export type DrtResult = Omit<Run, 'source'> & {
  readonly nodes: readonly string[]
  readonly functions: Readonly<Record<string, { readonly source: string; readonly cases: number; readonly disagreements: number }>>
}

const COMMAND = { properties: 'test', mutation: 'mutate', drt: 'drt' } as const

type Kind = keyof typeof COMMAND

export function resultPath(config: Config, module: string, kind: Kind): string {
  return join(config.lean, `${modulePath(module)}.${kind}.json`)
}

function parsed(text: string): { readonly version?: unknown; readonly module?: unknown } | null {
  try {
    return JSON.parse(text) as ReturnType<typeof parsed>
  } catch {
    return null
  }
}

/** A result file another version wrote, or that does not parse, throws: a report must not call it "not run". */
async function load(config: Config, module: string, kind: Kind): Promise<unknown> {
  const file = resultPath(config, module, kind)
  const text = await readIfExists(file)
  if (text === undefined) return undefined
  const found = parsed(text)
  if (found?.version !== 1 || found.module !== module) {
    throw new Error(`${file} is not a ${kind} result for ${module}: run zodac ${COMMAND[kind]} --config again`)
  }
  return found
}

export async function saveTests(config: Config, result: SavedTests): Promise<void> {
  await writeChanged(resultPath(config, result.module, 'properties'), JSON.stringify(result, null, 2) + '\n')
}

export async function loadTests(config: Config, module: string): Promise<SavedTests | undefined> {
  return (await load(config, module, 'properties')) as SavedTests | undefined
}

export async function saveMutation(config: Config, result: SavedMutation): Promise<void> {
  await writeChanged(resultPath(config, result.module, 'mutation'), JSON.stringify(result, null, 2) + '\n')
}

export async function loadMutation(config: Config, module: string): Promise<SavedMutation | undefined> {
  return (await load(config, module, 'mutation')) as SavedMutation | undefined
}

export async function saveDrt(config: Config, result: DrtResult): Promise<void> {
  await writeChanged(resultPath(config, result.module, 'drt'), JSON.stringify(result, null, 2) + '\n')
}

export async function loadDrt(config: Config, module: string): Promise<DrtResult | undefined> {
  return (await load(config, module, 'drt')) as DrtResult | undefined
}

const LEAN_COMMENT = /\/-[\s\S]*?-\/|--.*/g

const IMPORT = /\bimport\s+(?:all\s+)?(\S+)/g

const leanImports = (text: string): readonly string[] =>
  [...text.replaceAll(LEAN_COMMENT, ' ').matchAll(IMPORT)].map(([, module = '']) => module.replaceAll(/[«»]/g, ''))

const LOCAL_IMPORT = /\b(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g

/** A line per file for the arbitraries module at `file` and every file it imports by a relative path. */
async function inputLines(config: Config, file: string): Promise<readonly string[]> {
  const lines: string[] = []
  const reached = new Set([file])
  for (const path of reached) {
    const text = await readIfExists(path)
    if (text === undefined) continue
    lines.push(`inputs ${relative(config.dir, path).split(sep).join('/')} ${hashOf(text)}`)
    for (const [, imported = ''] of text.matchAll(LOCAL_IMPORT)) reached.add(resolve(dirname(path), imported))
  }
  return lines
}

/**
 * A hash over the property file and everything of the project it rests on: the text of each file it covers or imports,
 * directly or through others, every function of the generated ones, by `hashes` (`<Module>.<function>`), and the
 * arbitraries its inputs are drawn from.
 */
export async function propertySource(config: Config, entry: ConfigProperties, hashes: ReadonlyMap<string, string>): Promise<string> {
  const lines: string[] = entry.inputs === undefined ? [] : [...(await inputLines(config, entry.inputs))]
  const reached = new Set([entry.module, ...entry.covers])
  for (const module of reached) {
    const functions = [...hashes].filter(([key]) => key.slice(0, key.lastIndexOf('.')) === module)
    lines.push(...functions.map(([key, hash]) => `${key} ${hash}`))
    const file = join(config.lean, `${modulePath(module)}.lean`)
    // The fingerprint of the tool covers its own libraries. A module without a file is the toolchain's or a package's.
    const text = module === entry.module ? await readFile(file, 'utf8') : isToolLibrary(module) ? undefined : await readIfExists(file)
    if (text === undefined) continue
    lines.push(`${module} ${hashOf(text)}`)
    for (const imported of leanImports(text)) reached.add(imported)
  }
  return hashOf(lines.toSorted().join('\n'))
}

/** A configured property file as it is now, with its registry. */
export type PropertyFacts = {
  readonly entry: ConfigProperties
  readonly registry: Registry
  /** Full names of the listed theorems, in the registry's order. */
  readonly theorems: readonly string[]
  readonly source: string
}

/** `where` names the text in an error. */
export function readRegistry(text: string, { module, where }: { readonly module: string; readonly where: string }): Registry {
  let registry: Registry
  try {
    registry = parseRegistry(text)
  } catch (error) {
    throw new Error(`${where}: ${(error as Error).message}`, { cause: error })
  }
  if (registry.module !== module) throw new Error(`${where} is the registry of ${registry.module}, not of ${module}`)
  return registry
}

export async function loadPropertyFacts(config: Config, hashes: ReadonlyMap<string, string>): Promise<readonly PropertyFacts[]> {
  const facts: PropertyFacts[] = []
  for (const entry of config.properties) {
    const where = registryPath(config.lean, entry.module)
    const registry = readRegistry(await readFile(where, 'utf8'), { module: entry.module, where })
    const theorems = registry.properties.map((p) => fullName(entry.module, p.theorem))
    facts.push({ entry, registry, theorems, source: await propertySource(config, entry, hashes) })
  }
  return facts
}

export function covering(files: readonly PropertyFacts[], module: string): readonly PropertyFacts[] {
  return files.filter((file) => file.entry.covers.includes(module))
}

/** A hash over what scores a module's mutants: the source of each property file covering it, and the functions it lists as checks. */
export function coveringSource(files: readonly PropertyFacts[], module: string): string {
  return hashOf(
    covering(files, module)
      .map(({ source, registry }) => [source, ...registry.checks.toSorted()].join(' '))
      .join('\n'),
  )
}
