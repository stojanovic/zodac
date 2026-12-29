import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AstExpr, AstFunction, AstModule, AstType, AstTypeDecl } from '@zodacjs/frontend'
import { exprChildren } from '@zodacjs/frontend/ast'
import { CALENDAR } from '@zodacjs/frontend/calendar'
import { toolProject } from '@zodacjs/properties/lean-project'
import type { Config } from './config.ts'
import { type CompiledModule, type GeneratedModule, readIfExists } from './generate.ts'
import { readRelease, type Release } from './release.ts'
import { hashOf, type Library, libraryLines, packageLines, type PACKAGES } from './sources.ts'

export { hashOf }

/** JSON with sorted keys, so a hash does not depend on the order the frontend writes them in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).toSorted(([a], [b]) => (a < b ? -1 : 1))) : v,
  )
}

type Names = { readonly types: Set<string>; readonly functions: Set<string> }

function typeNames(type: AstType, into: Set<string>): void {
  switch (type.kind) {
    case 'record':
    case 'union':
      into.add(type.name)
      for (const arg of type.args ?? []) typeNames(arg, into)
      return
    case 'brand':
    case 'choice':
      into.add(type.name)
      return
    case 'array':
    case 'uncons':
      return typeNames(type.element, into)
    case 'nullable':
      return typeNames(type.inner, into)
    case 'orderedMap':
    case 'entry':
      return typeNames(type.value, into)
    case 'result':
      typeNames(type.value, into)
      return typeNames(type.error, into)
    case 'function':
      for (const param of type.params) typeNames(param, into)
      return typeNames(type.result, into)
    case 'int':
    case 'bool':
    case 'text':
    case 'library':
    case 'literal':
    case 'typeVar':
      return
    default:
      throw new Error(`unknown type kind ${JSON.stringify((type as { kind: unknown }).kind)}`)
  }
}

/** The names an expression uses beyond its sub-expressions, which `exprChildren` leaves out: types, and a closure's function. */
function exprNames(root: AstExpr, into: Names): void {
  const pending: AstExpr[] = [root]
  for (let e = pending.pop(); e !== undefined; e = pending.pop()) {
    if (e.kind === 'call' || e.kind === 'closure') into.functions.add(e.fn)
    else if (e.kind === 'record' || e.kind === 'update') into.types.add(e.type)
    // `nonZero` casts to the library's own brand, which no file declares and no file may.
    else if (e.kind === 'cast' && e.brand !== 'NonZero') into.types.add(e.brand)
    else if (e.kind === 'match') into.types.add(e.union)
    else if (e.kind === 'str' && e.type !== undefined) into.types.add(e.type)
    else if (e.kind === 'let' || e.kind === 'equals') typeNames(e.type, into.types)
    else if (e.kind === 'emptyMap') typeNames(e.value, into.types)
    pending.push(...exprChildren(e))
  }
}

function declNames(decl: AstTypeDecl, into: Names): void {
  if (decl.kind === 'record') for (const f of decl.fields) typeNames(f.type, into.types)
  else if (decl.kind === 'union') for (const v of decl.variants) for (const f of v.fields) typeNames(f.type, into.types)
  else if (decl.kind === 'brand') {
    typeNames(decl.base, into.types)
    if (decl.check !== null) exprNames(decl.check.predicate, into)
  }
}

type Home<T> = { readonly module: string; readonly decl: T }

/** Where a name used in a module is declared: in the module itself, or in the import that lists it. */
function resolver(asts: ReadonlyMap<string, AstModule>) {
  const astOf = (module: string): AstModule => {
    const ast = asts.get(module)
    if (ast === undefined) throw new Error(`no AST for ${module}`)
    return ast
  }
  const find = <T extends { readonly name: string }>(module: string, name: string, pick: (ast: AstModule) => readonly T[]): Home<T> => {
    for (const home of [module, ...(astOf(module).imports ?? []).map((i) => i.module)]) {
      const decl = pick(astOf(home)).find((d) => d.name === name)
      if (decl !== undefined) return { module: home, decl }
    }
    throw new Error(`${module} uses ${name}, which neither it nor its imports declare`)
  }
  return {
    type: (module: string, name: string) => find<AstTypeDecl>(module, name, (ast) => ast.types),
    fn: (module: string, name: string) => find<AstFunction>(module, name, (ast) => ast.functions),
  }
}

/**
 * The functions that the body of `<Module>.<function>` calls or uses as a value, in the same form, without itself.
 * One imported from a module without an AST here is left out.
 */
export type Calls = (key: string) => readonly string[]

export function functionCalls(asts: ReadonlyMap<string, AstModule>): Calls {
  return (key) => {
    const dot = key.lastIndexOf('.')
    const module = key.slice(0, dot)
    const ast = asts.get(module)
    const name = key.slice(dot + 1)
    const decl = ast?.functions.find((f) => f.name === name)
    if (ast === undefined || decl === undefined) throw new Error(`no function ${key}`)
    const names: Names = { types: new Set(), functions: new Set() }
    exprNames(decl.body, names)
    const homes = [module, ...(ast.imports ?? []).map((i) => i.module)]
    return [...names.functions].flatMap((callee) => {
      const home = homes.find((h) => asts.get(h)?.functions.some((f) => f.name === callee))
      return home === undefined || (home === module && callee === name) ? [] : [`${home}.${callee}`]
    })
  }
}

/**
 * Each function's hash, under `<Module>.<function>`: its own AST, every type it reaches with the brand conditions, and
 * the hash of every function it calls or uses as a value, imported ones included. A change to any of them changes it.
 */
export function astHashes(modules: readonly CompiledModule[]): ReadonlyMap<string, string> {
  const resolve = resolver(new Map([[CALENDAR.module, CALENDAR.ast] as const, ...modules.map(({ entry, ast }) => [entry.module, ast] as const)]))
  const hashes = new Map<string, string>()
  const open = new Set<string>()
  const visit = (module: string, fn: AstFunction): string => {
    const key = `${module}.${fn.name}`
    const known = hashes.get(key)
    if (known !== undefined) return known
    if (open.has(key)) throw new Error(`${key} is part of a call cycle`)
    open.add(key)
    const names: Names = { types: new Set(), functions: new Set() }
    for (const p of fn.params) typeNames(p.type, names.types)
    typeNames(fn.result, names.types)
    exprNames(fn.body, names)
    const types = new Map<string, AstTypeDecl>()
    const pending = [...names.types].map((name) => ({ from: module, name }))
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      const { module: home, decl } = resolve.type(next.from, next.name)
      if (types.has(`${home}.${decl.name}`)) continue
      types.set(`${home}.${decl.name}`, decl)
      const inner: Names = { types: new Set(), functions: names.functions }
      declNames(decl, inner)
      pending.push(...[...inner.types].map((name) => ({ from: home, name })))
    }
    const callees = [...names.functions]
      .map((name) => resolve.fn(module, name))
      .filter((callee) => callee.module !== module || callee.decl.name !== fn.name)
      .map((callee) => [`${callee.module}.${callee.decl.name}`, visit(callee.module, callee.decl)])
    const hash = hashOf(canonical({ key, fn, types: Object.fromEntries(types), callees: Object.fromEntries(callees) as unknown }))
    open.delete(key)
    hashes.set(key, hash)
    return hash
  }
  for (const { entry, ast } of modules) for (const fn of ast.functions) visit(entry.module, fn)
  return hashes
}

/** `project` names files of the Lean project that decide how it is built. */
type Tool = { readonly packages: readonly (typeof PACKAGES)[number][]; readonly libraries: readonly Library[]; readonly project?: readonly string[] }

const BUILD = ['lean-toolchain', 'lakefile.toml', 'lakefile.lean', 'lake-manifest.json']

/** What decides the generated Lean and which theorem counts as proven. */
const GENERATE: Tool = { packages: ['frontend'], libraries: ['Ast', 'Semantics', 'StatementCheck', 'Translate'] }

/** What decides the outcome of a comparison with Node. */
const COMPARE: Tool = { packages: ['codec', 'drt', 'frontend', 'stdlib'], libraries: ['Ast', 'Codec', 'Drt', 'Semantics'], project: BUILD }

/** What decides the outcome of a property test or a mutation run, whose mutants the frontend compiles and Translate renders. */
const TEST: Tool = {
  packages: ['codec', 'drt', 'frontend', 'properties', 'stdlib'],
  libraries: ['Ast', 'Codec', 'PropertyRun', 'Semantics', 'Translate'],
  project: BUILD,
}

/** Whether the fingerprint of a property run covers a Lean module. */
export const isToolLibrary = (module: string): boolean => TEST.libraries.some((name) => name === module.split('.')[0])

/** An installed copy is bundled, so it has only the lines recorded when it was packed. */
function linesOfPackage(name: string, release: Release | undefined): Promise<readonly string[]> | readonly string[] {
  if (release === undefined) return packageLines(name, fileURLToPath(new URL(`../../${name}/src/`, import.meta.resolve('@zodacjs/frontend'))))
  const lines = release.packages[name]
  // Hashing nothing would match any tool.
  if (lines === undefined || lines.length === 0) throw new Error(`release.json lists no source files of ${name}: install zodac again`)
  return lines
}

/** A hash of the tool's own code. Its packages carry no version that could stand for it. */
async function fingerprint(config: Config, tool: Tool, release: Release | undefined): Promise<string> {
  const { TYPESCRIPT_VERSION } = await import('@zodacjs/frontend')
  const lines = [`typescript ${TYPESCRIPT_VERSION}`]
  for (const file of tool.project ?? []) {
    const text = await readIfExists(join(config.lean, file))
    if (text !== undefined) lines.push(`${file} ${hashOf(text)}`)
  }
  for (const name of tool.packages) lines.push(...(await linesOfPackage(name, release)))
  const { dir } = toolProject(config.lean)
  for (const name of tool.libraries) lines.push(...(await libraryLines(dir, name)))
  return hashOf(lines.toSorted().join('\n'))
}

export async function generateFingerprint(config: Config, release?: Release): Promise<string> {
  return fingerprint(config, GENERATE, release ?? (await readRelease()))
}

export async function compareFingerprint(config: Config, release?: Release): Promise<string> {
  return fingerprint(config, COMPARE, release ?? (await readRelease()))
}

export async function propertyFingerprint(config: Config, release?: Release): Promise<string> {
  return fingerprint(config, TEST, release ?? (await readRelease()))
}

export type LockEntry = { readonly ast: string; readonly definition: string; readonly statement: string }

export type Lock = { readonly lean: string; readonly zodac: string; readonly entries: ReadonlyMap<string, LockEntry> }

const HEADER = '# Written by `zodac compile --config`. Do not edit: `zodac verify --config` recomputes every line.'

export async function currentLock(config: Config, modules: readonly GeneratedModule[]): Promise<Lock> {
  const hashes = astHashes(modules)
  const entries = new Map<string, LockEntry>()
  for (const { entry, ast, functions } of modules) {
    for (const [i, fn] of ast.functions.entries()) {
      const text = functions[i]
      const key = `${entry.module}.${fn.name}`
      const hash = hashes.get(key)
      if (text?.name !== fn.name || hash === undefined) throw new Error(`translate gave no text for ${key}`)
      entries.set(key, { ast: hash, definition: hashOf(text.definition), statement: hashOf(text.statement) })
    }
  }
  const lean = (await readFile(join(config.lean, 'lean-toolchain'), 'utf8')).trim()
  return { lean, zodac: await generateFingerprint(config), entries }
}

const PARTS = ['ast', 'definition', 'statement'] as const

export function renderLock(lock: Lock): string {
  const lines = [...lock.entries].map(([key, entry]) => [key, ...PARTS.map((part) => `${part}:${entry[part]}`)].join(' '))
  return [HEADER, 'lock 1', `lean ${lock.lean}`, `zodac ${lock.zodac}`, ...lines.toSorted((a, b) => (a < b ? -1 : 1))].join('\n') + '\n'
}

/** Reads a committed lock. Anything but the exact form `renderLock` writes throws, a merge conflict's markers included. */
export function parseLock(text: string): Lock {
  const [header, format, lean, zodac, ...rest] = text.split('\n')
  const invalid = (line: number) => new Error(`zodac.lock line ${line} is not valid: run zodac compile --config to write it again`)
  if (header !== HEADER || format !== 'lock 1') throw invalid(header === HEADER ? 2 : 1)
  if (lean === undefined || !lean.startsWith('lean ')) throw invalid(3)
  if (zodac === undefined || !zodac.startsWith('zodac ')) throw invalid(4)
  const entries = new Map<string, LockEntry>()
  if (rest.pop() !== '') throw invalid(text.split('\n').length)
  for (const [i, line] of rest.entries()) {
    const found = /^(\S+) ast:([0-9a-f]{32}) definition:([0-9a-f]{32}) statement:([0-9a-f]{32})$/.exec(line)
    const [, key, ast, definition, statement] = found ?? []
    if (key === undefined || ast === undefined || definition === undefined || statement === undefined || entries.has(key)) throw invalid(i + 5)
    entries.set(key, { ast, definition, statement })
  }
  return { lean: lean.slice('lean '.length), zodac: zodac.slice('zodac '.length), entries }
}

/** One line per difference between the committed lock and the one the current source gives. */
export function lockProblems(committed: Lock, current: Lock): readonly string[] {
  const problems: string[] = []
  if (committed.lean !== current.lean) problems.push(`the lock was written with Lean ${committed.lean}, and this is ${current.lean}`)
  if (committed.zodac !== current.zodac) problems.push(`the lock was written by another version of zodac (${committed.zodac}, now ${current.zodac})`)
  for (const [key, entry] of current.entries) {
    const locked = committed.entries.get(key)
    const changed = locked === undefined ? [] : PARTS.filter((part) => locked[part] !== entry[part])
    if (locked === undefined) problems.push(`${key} has no lock entry`)
    else if (changed.length > 0) problems.push(`${key}: the ${changed.join(', ')} changed since the lock was written`)
  }
  for (const key of committed.entries.keys()) if (!current.entries.has(key)) problems.push(`${key} is locked, but the source declares no such function`)
  return problems
}

export function lockPath(config: Config): string {
  return join(config.dir, 'zodac.lock')
}
