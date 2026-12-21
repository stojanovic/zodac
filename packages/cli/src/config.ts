import { readFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import type { AstExpr, AstFunction, AstModule } from '@zodac/frontend'
// The light entry point: the package root loads the TypeScript compiler, which verify never needs.
import { exprChildren } from '@zodac/frontend/ast'
import { MODULE_NAME } from './args.ts'

export type ConfigModule = { readonly file: string; readonly module: string; readonly mustProve: boolean }

/** A zodac.config.json with every path resolved against the config's directory. */
export type Config = { readonly sourceRoot: string; readonly lean: string; readonly modules: readonly ConfigModule[] }

export class ConfigError extends Error {}

const SUFFIXES = ['.theorem.ts', '.zodac.ts', '.lean.ts']

function keyName(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`
}

function fields(value: unknown, path: string, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ConfigError(`${path === '' ? 'the config' : path} must be a JSON object`)
  }
  const record = value as Record<string, unknown>
  const unknown = Object.keys(record).find((key) => !keys.includes(key))
  if (unknown !== undefined) throw new ConfigError(`unknown key '${keyName(path, unknown)}': use only ${keys.join(', ')}`)
  const missing = keys.find((key) => !Object.hasOwn(record, key))
  if (missing !== undefined) throw new ConfigError(`missing key '${keyName(path, missing)}'`)
  return record
}

function text(value: unknown, key: string): string {
  if (typeof value !== 'string' || value === '') throw new ConfigError(`'${key}' must be a non-empty string`)
  return value
}

function parseModule(entry: unknown, path: string, roots: { readonly dir: string; readonly sourceRoot: string }): ConfigModule {
  const record = fields(entry, path, ['file', 'module', 'mustProve'])
  const file = text(record.file, `${path}.file`)
  if (!SUFFIXES.some((suffix) => file.endsWith(suffix))) {
    throw new ConfigError(`'${path}.file' is '${file}': a theorem file ends in ${SUFFIXES.join(', ')}`)
  }
  const absolute = resolve(roots.dir, file)
  const inside = relative(roots.sourceRoot, absolute)
  if (isAbsolute(inside) || inside.split(sep)[0] === '..') throw new ConfigError(`'${path}.file' is '${file}', outside sourceRoot`)
  const module = text(record.module, `${path}.module`)
  if (!MODULE_NAME.test(module)) throw new ConfigError(`'${path}.module' is '${module}': use dotted capitalised names like Golden.Purchase`)
  if (typeof record.mustProve !== 'boolean') throw new ConfigError(`'${path}.mustProve' must be true or false`)
  return { file: absolute, module, mustProve: record.mustProve }
}

function rejectRepeats(modules: readonly ConfigModule[], key: 'file' | 'module'): void {
  const seen = new Set<string>()
  for (const [i, entry] of modules.entries()) {
    if (seen.has(entry[key])) throw new ConfigError(`'modules[${i}].${key}' repeats an earlier entry: list each ${key} once`)
    seen.add(entry[key])
  }
}

/** Validates a parsed zodac.config.json; `dir` is the directory its paths are relative to. */
export function parseConfig(json: unknown, dir: string): Config {
  const top = fields(json, '', ['sourceRoot', 'lean', 'modules'])
  const sourceRoot = resolve(dir, text(top.sourceRoot, 'sourceRoot'))
  const lean = resolve(dir, text(top.lean, 'lean'))
  // An empty list would let verify pass with nothing proven.
  if (!Array.isArray(top.modules) || top.modules.length === 0) throw new ConfigError(`'modules' must be a non-empty array`)
  const modules = top.modules.map((entry: unknown, i) => parseModule(entry, `modules[${i}]`, { dir, sourceRoot }))
  rejectRepeats(modules, 'file')
  rejectRepeats(modules, 'module')
  return { sourceRoot, lean, modules }
}

export async function loadConfig(path: string): Promise<Config> {
  const source = await readFile(path, 'utf8')
  try {
    return parseConfig(JSON.parse(source), dirname(resolve(path)))
  } catch (error) {
    throw new ConfigError(`${path}: ${(error as Error).message}`)
  }
}

/** Each theorem file, relative to the source root, mapped to its Lean module: compileFile's `modules` option. */
export function modulesMap(config: Config): Record<string, string> {
  return Object.fromEntries(config.modules.map((m) => [relative(config.sourceRoot, m.file), m.module]))
}

export function compileOptions(project: Config | undefined) {
  if (project === undefined) return { sourceRoot: process.cwd() }
  return { sourceRoot: project.sourceRoot, modules: modulesMap(project) }
}

/** The config's order is the build order, so a module may import only modules listed before it. */
export function checkImportOrder(config: Config, module: string, ast: AstModule): void {
  const index = config.modules.findIndex((m) => m.module === module)
  if (index < 0) throw new ConfigError(`${module} is not listed in the config`)
  const earlier = new Set(config.modules.slice(0, index).map((m) => m.module))
  for (const { module: imported } of ast.imports ?? []) {
    if (earlier.has(imported)) continue
    const listed = config.modules.some((m) => m.module === imported)
    throw new ConfigError(
      listed
        ? `${module} imports ${imported}, which the config lists after it: list ${imported} first`
        : `${module} imports ${imported}, which the config does not list: add it before ${module}`,
    )
  }
}

export const CONSTRUCTS = [
  'recursion:union',
  'recursion:uncons',
  'recursion:countdown',
  'closure',
  'apply',
  'lambda',
  'generic',
  'import',
  'update',
  'array',
  'uncons',
  'every',
  'some',
  'minmax',
] as const

export type Construct = (typeof CONSTRUCTS)[number]

/** The constructs `fn` uses, in CONSTRUCTS order. A lifted lambda and the function it was lifted from both use `lambda`. */
export function constructs(ast: AstModule, fn: AstFunction): readonly Construct[] {
  const found = new Set<Construct>()
  if (fn.recursion !== undefined) found.add(`recursion:${fn.recursion.kind}`)
  if (fn.lifted !== undefined || ast.functions.some((f) => f.lifted?.parent === fn.name)) found.add('lambda')
  if ((fn.typeParams ?? []).length > 0) found.add('generic')
  const own = new Set(ast.functions.map((f) => f.name))
  const imported = new Set((ast.imports ?? []).flatMap((i) => i.functions.map((f) => f.name)))
  // A stack, not recursion: a deeply nested body must not overflow the call stack.
  const pending: AstExpr[] = [fn.body]
  for (let e = pending.pop(); e !== undefined; e = pending.pop()) {
    const kind = e.kind
    if (kind === 'closure' || kind === 'apply' || kind === 'update' || kind === 'array' || kind === 'uncons' || kind === 'every' || kind === 'some') {
      found.add(kind)
    }
    if (e.kind === 'bin' && (e.op === 'min' || e.op === 'max')) found.add('minmax')
    if (e.kind === 'call' && !own.has(e.fn) && imported.has(e.fn)) found.add('import')
    pending.push(...exprChildren(e))
  }
  return CONSTRUCTS.filter((c) => found.has(c))
}
