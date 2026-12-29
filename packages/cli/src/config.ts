import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import type { AstExpr, AstFunction, AstModule } from '@zodacjs/frontend'
// The light entry point: the package root loads the TypeScript compiler, which verify never needs.
import { exprChildren } from '@zodacjs/frontend/ast'
import { isShipped } from '@zodacjs/frontend/calendar'
import { MODULE_NAME } from './args.ts'

export type ConfigModule = { readonly file: string; readonly module: string; readonly mustProve: boolean }

/** A hand-written property file: its Lean module, the configured modules it is about, and a TypeScript file of arbitraries. */
export type ConfigProperties = { readonly module: string; readonly covers: readonly string[]; readonly inputs?: string }

export type ConfigApprovals = { readonly signers: string; readonly branch: string }

/** A zodac.config.json with every path resolved against `dir`, the config's directory. */
export type Config = {
  readonly dir: string
  readonly sourceRoot: string
  readonly lean: string
  readonly modules: readonly ConfigModule[]
  readonly properties: readonly ConfigProperties[]
  readonly approvals?: ConfigApprovals
}

export class ConfigError extends Error {}

const SUFFIXES = ['.theorem.ts', '.zodac.ts', '.lean.ts']

function keyName(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`
}

type Keys = { readonly required: readonly string[]; readonly optional?: readonly string[] }

function fields(value: unknown, path: string, { required, optional = [] }: Keys): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ConfigError(`${path === '' ? 'the config' : path} must be a JSON object`)
  }
  const record = value as Record<string, unknown>
  const known = [...required, ...optional]
  const unknown = Object.keys(record).find((key) => !known.includes(key))
  if (unknown !== undefined) throw new ConfigError(`unknown key '${keyName(path, unknown)}': use only ${known.join(', ')}`)
  const missing = required.find((key) => !Object.hasOwn(record, key))
  if (missing !== undefined) throw new ConfigError(`missing key '${keyName(path, missing)}'`)
  return record
}

function text(value: unknown, key: string): string {
  if (typeof value !== 'string' || value === '') throw new ConfigError(`'${key}' must be a non-empty string`)
  return value
}

/** `X.Equiv` is where the proofs of `X` are written, so no other module may take such a name. */
function rejectProofName(module: string, key: string): void {
  if (module.split('.').at(-1) === 'Equiv')
    throw new ConfigError(`'${key}' is '${module}': a name whose last part is Equiv is kept for the proofs zodac writes`)
}

function parseModule(entry: unknown, path: string, roots: { readonly dir: string; readonly sourceRoot: string }): ConfigModule {
  const record = fields(entry, path, { required: ['file', 'module', 'mustProve'] })
  const file = text(record.file, `${path}.file`)
  if (!SUFFIXES.some((suffix) => file.endsWith(suffix))) {
    throw new ConfigError(`'${path}.file' is '${file}': a theorem file ends in ${SUFFIXES.join(', ')}`)
  }
  const absolute = resolve(roots.dir, file)
  const inside = relative(roots.sourceRoot, absolute)
  if (isAbsolute(inside) || inside.split(sep)[0] === '..') throw new ConfigError(`'${path}.file' is '${file}', outside sourceRoot`)
  const module = text(record.module, `${path}.module`)
  if (!MODULE_NAME.test(module)) throw new ConfigError(`'${path}.module' is '${module}': use dotted capitalised names like Golden.Purchase`)
  rejectProofName(module, `${path}.module`)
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

function parseCovers(value: unknown, path: string, modules: readonly string[]): readonly string[] {
  // A property file about no module would have nothing to go stale with.
  if (!Array.isArray(value) || value.length === 0) throw new ConfigError(`'${path}' must be a non-empty array`)
  let last = -1
  return value.map((entry: unknown, i) => {
    const key = `${path}[${i}]`
    const module = text(entry, key)
    const index = modules.indexOf(module)
    if (index < 0) throw new ConfigError(`'${key}' is '${module}', which 'modules' does not list`)
    if (index <= last) throw new ConfigError(`'${key}' is '${module}': list each covered module once, in the order of 'modules'`)
    last = index
    return module
  })
}

function parseProperties(value: unknown, dir: string, modules: readonly string[]): readonly ConfigProperties[] {
  if (!Array.isArray(value)) throw new ConfigError(`'properties' must be an array`)
  const seen = new Set<string>()
  return value.map((entry: unknown, i) => {
    const path = `properties[${i}]`
    const record = fields(entry, path, { required: ['module', 'covers'], optional: ['inputs'] })
    const module = text(record.module, `${path}.module`)
    // Its theorems live in the namespace before the last dot.
    if (!MODULE_NAME.test(module) || !module.includes('.')) {
      throw new ConfigError(`'${path}.module' is '${module}': use dotted capitalised names like Golden.Purchase.Properties`)
    }
    rejectProofName(module, `${path}.module`)
    if (modules.includes(module)) throw new ConfigError(`'${path}.module' is '${module}', which 'modules' lists as a generated module`)
    if (seen.has(module)) throw new ConfigError(`'${path}.module' repeats an earlier entry: list each module once`)
    seen.add(module)
    const covers = parseCovers(record.covers, `${path}.covers`, modules)
    if (!Object.hasOwn(record, 'inputs')) return { module, covers }
    const inputs = resolve(dir, text(record.inputs, `${path}.inputs`))
    if (!existsSync(inputs)) throw new ConfigError(`'${path}.inputs' is '${String(record.inputs)}', and there is no such file`)
    return { module, covers, inputs }
  })
}

function parseApprovals(value: unknown, dir: string): ConfigApprovals {
  const record = fields(value, 'approvals', { required: ['signers', 'branch'] })
  return { signers: resolve(dir, text(record.signers, 'approvals.signers')), branch: text(record.branch, 'approvals.branch') }
}

/** Validates a parsed zodac.config.json; `dir` is the directory its paths are relative to. */
export function parseConfig(json: unknown, dir: string): Config {
  const top = fields(json, '', { required: ['sourceRoot', 'lean', 'modules'], optional: ['properties', 'approvals'] })
  const sourceRoot = resolve(dir, text(top.sourceRoot, 'sourceRoot'))
  const lean = resolve(dir, text(top.lean, 'lean'))
  // An empty list would let verify pass with nothing proven.
  if (!Array.isArray(top.modules) || top.modules.length === 0) throw new ConfigError(`'modules' must be a non-empty array`)
  const modules = top.modules.map((entry: unknown, i) => parseModule(entry, `modules[${i}]`, { dir, sourceRoot }))
  rejectRepeats(modules, 'file')
  rejectRepeats(modules, 'module')
  const names = modules.map((m) => m.module)
  const properties = Object.hasOwn(top, 'properties') ? parseProperties(top.properties, dir, names) : []
  const base = { dir, sourceRoot, lean, modules, properties }
  if (Object.hasOwn(top, 'approvals')) return { ...base, approvals: parseApprovals(top.approvals, dir) }
  if (properties.length > 0) throw new ConfigError(`missing key 'approvals': 'properties' needs it, with 'signers' and 'branch'`)
  return base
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
    if (earlier.has(imported) || isShipped(imported)) continue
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
