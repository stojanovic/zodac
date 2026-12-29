import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fullName, parseRegistry, type Registry, registryPath } from '@zodacjs/governance'
import type { MutationResult, PropertyResult } from '@zodacjs/properties'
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

const NOT_SOURCES = new Set(['.lake', '.git', 'node_modules'])

async function leanFiles(dir: string): Promise<readonly string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const found = entries.map((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return NOT_SOURCES.has(entry.name) ? [] : leanFiles(path)
    return entry.name.endsWith('.lean') ? [path] : []
  })
  return (await Promise.all(found)).flat()
}

/** The project and the packages it takes from a directory: the manifest pins what the others hold, but not these. */
async function leanRoots(config: Config): Promise<readonly string[]> {
  const manifest = await readIfExists(join(config.lean, 'lake-manifest.json'))
  const { packages = [] } = (manifest === undefined ? {} : JSON.parse(manifest)) as { readonly packages?: readonly { type?: string; dir?: string }[] }
  return [config.lean, ...packages.flatMap(({ type, dir }) => (type === 'path' && dir !== undefined ? [resolve(config.lean, dir)] : []))]
}

const TOOLCHAIN = new Set(['Init', 'Std', 'Lean', 'Lake'])

/**
 * The files a module can be: the one at its path, or those a library with a `srcDir`, or a package in a directory, holds.
 * Only the lakefile says which of several it is, so all of them count.
 */
function moduleFiles(config: Config): (module: string) => Promise<readonly string[]> {
  let all: Promise<readonly string[]> | undefined
  return async (module) => {
    if (TOOLCHAIN.has(module.split('.')[0] ?? '')) return []
    const path = `${modulePath(module)}.lean`
    const atItsPath = await readIfExists(join(config.lean, path))
    if (atItsPath !== undefined) return [join(config.lean, path)]
    all ??= leanRoots(config)
      .then((roots) => Promise.all(roots.map(leanFiles)))
      .then((files) => files.flat().toSorted())
    return (await all).filter((file) => file.endsWith(`${sep}${path.split('/').join(sep)}`))
  }
}

const IMPORTED = /\b(?:from|import|require)\s*\(?\s*['"]([^'"]+)['"]/g

type Manifest = { readonly name?: string; readonly main?: string; readonly exports?: unknown; readonly imports?: unknown }

const ENDINGS = ['', '.js', '.cjs', '.json', `${sep}index.js`]

const existing = (path: string): readonly string[] =>
  ENDINGS.map((ending) => path + ending).filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile() === true)

/** The `package.json` that says what an import means: the package's own, or the importing file's for its own name and `#` names. */
function manifestFor(from: string, imported: string): { readonly dir: string; readonly manifest: Manifest } | undefined {
  const above = (...path: readonly string[]) => {
    for (let dir = dirname(from); ; dir = dirname(dir)) {
      const file = join(dir, ...path, 'package.json')
      if (existsSync(file)) return { dir: dirname(realpathSync(file)), manifest: JSON.parse(readFileSync(file, 'utf8')) as Manifest }
      if (dir === dirname(dir)) return undefined
    }
  }
  const own = above()
  const isOwn = imported.startsWith('#') || (own?.manifest.name !== undefined && `${imported}/`.startsWith(`${own.manifest.name}/`))
  return isOwn ? own : above('node_modules', ...packageName(imported))
}

const packageName = (imported: string): readonly string[] => imported.split('/').slice(0, imported.startsWith('@') ? 2 : 1)

const targetsIn = (value: unknown): readonly string[] =>
  typeof value === 'string' ? [value] : typeof value === 'object' && value !== null ? Object.values(value).flatMap(targetsIn) : []

/** What `exports` or `imports` maps `key` to, under every condition: which one Node picks depends on how it is started. */
function mapped(map: unknown, key: string): readonly string[] {
  if (typeof map !== 'object' || map === null || !Object.keys(map).some((name) => /^[.#]/.test(name))) return key === '.' ? targetsIn(map) : []
  return Object.entries(map).flatMap(([name, value]) => {
    const [start = '', end] = name.split('*')
    if (end === undefined) return name === key ? targetsIn(value) : []
    if (!key.startsWith(start) || !key.endsWith(end) || key.length < start.length + end.length) return []
    const middle = key.slice(start.length, key.length - end.length)
    return targetsIn(value).map((target) => target.replaceAll('*', middle))
  })
}

/** The project files an import can name: by its path, or through a `package.json`. A package of `node_modules` has none. */
function projectFiles(from: string, imported: string): readonly string[] {
  if (imported.startsWith('.')) return existing(resolve(dirname(from), imported))
  if (isBuiltin(imported)) return []
  const found = manifestFor(from, imported)
  if (found === undefined || found.dir.split(sep).includes('node_modules')) return []
  const { dir, manifest } = found
  if (imported.startsWith('#')) {
    return mapped(manifest.imports, imported).flatMap((target) =>
      target.startsWith('.') ? existing(join(dir, target)) : target.startsWith('#') ? [] : projectFiles(join(dir, 'package.json'), target),
    )
  }
  const path = imported.split('/').slice(packageName(imported).length)
  if (manifest.exports !== undefined) return mapped(manifest.exports, ['.', ...path].join('/')).flatMap((target) => existing(join(dir, target)))
  if (path.length > 0) return existing(join(dir, ...path))
  return [manifest.main ?? 'index.js', 'index.js'].flatMap((file) => existing(join(dir, file)))
}

/** A line per file for the arbitraries module at `file` and every project file it imports. */
async function inputLines(config: Config, file: string): Promise<readonly string[]> {
  const lines: string[] = []
  const reached = new Set([file])
  for (const path of reached) {
    const text = await readIfExists(path)
    if (text === undefined) continue
    lines.push(`inputs ${relative(config.dir, path).split(sep).join('/')} ${hashOf(text)}`)
    for (const [, imported = ''] of text.matchAll(IMPORTED)) for (const next of projectFiles(path, imported)) reached.add(next)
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
  const filesOf = moduleFiles(config)
  for (const module of reached) {
    const functions = [...hashes].filter(([key]) => key.slice(0, key.lastIndexOf('.')) === module)
    lines.push(...functions.map(([key, hash]) => `${key} ${hash}`))
    // The fingerprint of the tool covers its own libraries.
    const files = module === entry.module ? [join(config.lean, `${modulePath(module)}.lean`)] : isToolLibrary(module) ? [] : await filesOf(module)
    for (const file of files) {
      const text = await readFile(file, 'utf8')
      lines.push(`${module} ${hashOf(text)}`)
      for (const imported of leanImports(text)) reached.add(imported)
    }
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
