import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FunctionRef } from '@zodacjs/codec'
import { type AstExpr, type AstField, type AstFunction, type AstModule, type AstType, type AstTypeDecl, substitute, typeVars } from '@zodacjs/frontend'
import { printModule } from './print-js.ts'

type Types = ReadonlyMap<string, AstTypeDecl>
type Named = Extract<AstType, { kind: 'record' | 'union' }>
export type FunctionType = Extract<AstType, { kind: 'function' }>

/** The record `{ n: bigint }` every type parameter is also instantiated at, besides `int`. */
export const BOX_DECL: AstTypeDecl = { kind: 'record', name: 'pool__Box', fields: [{ name: 'n', type: { kind: 'int' } }] }
export const BOX: AstType = { kind: 'record', name: 'pool__Box' }

const POOL_NAME = /^pool__(0|[1-9][0-9]*)$/
const OFFSETS = [1n, -3n]
const FACTORS = [2n, -1n]
const THRESHOLDS = [0n, 1n]
// Deep enough for a record of records; a union that reaches itself in every variant gets no constant past it.
const CONSTANT_DEPTH = 4

export type Pool = {
  /** The candidate function values of `type`, made on first request and the same ones after. */
  readonly candidates: (type: FunctionType, types: Types) => readonly FunctionRef[]
  /** Every candidate made so far, as the functions to append to the module. */
  readonly functions: () => readonly AstFunction[]
  /** Adds a saved pool function under a new pool name and returns that name. */
  readonly adopt: (fn: AstFunction) => string
}

/** `type` with every type variable replaced by its binding; a variable without one is an error, not left open. */
export function instantiate(type: AstType, bindings: ReadonlyMap<string, AstType>): AstType {
  const unbound = typeVars(type).find((name) => !bindings.has(name))
  if (unbound !== undefined) throw new Error(`type variable ${unbound} has no type argument`)
  return substitute(type, bindings)
}

/** A record's field list, or a union's variants' field lists, with the type's arguments put in for its parameters. */
export function shapesOf(type: Named, types: Types): readonly (readonly AstField[])[] {
  const decl = types.get(type.name)
  if (decl === undefined) throw new Error(`unknown ${type.kind} type ${type.name}`)
  if (decl.kind === 'brand' || decl.kind !== type.kind) throw new Error(`${type.name} is a ${decl.kind}, not a ${type.kind}`)
  const params = decl.typeParams ?? []
  const args = type.args ?? []
  if (params.length !== args.length) throw new Error(`${type.name} takes ${params.length} type arguments, got ${args.length}`)
  const bindings = new Map(params.map((name, k) => [name, args[k] as AstType]))
  const shapes = decl.kind === 'record' ? [decl.fields] : decl.variants.map((variant) => variant.fields)
  return shapes.map((fields) => fields.map((field) => ({ name: field.name, type: instantiate(field.type, bindings) })))
}

const intLiteral = (value: bigint): AstExpr => ({ kind: 'int', value: String(value) })

// The kinds left out (arrays, entries, function values, a checked brand, DivisionByZero) have no literal form the
// JavaScript printer and the erasure agree on, or one a predicate may refuse.
function constantOf(type: AstType, types: Types, depth: number): AstExpr | undefined {
  if (depth > CONSTANT_DEPTH) return undefined
  switch (type.kind) {
    case 'int':
      return intLiteral(0n)
    case 'bool':
      return { kind: 'bool', value: false }
    case 'text':
      return { kind: 'str', value: '' }
    case 'choice': {
      const decl = types.get(type.name)
      const value = decl?.kind === 'choice' ? decl.values[0] : undefined
      return value === undefined ? undefined : { kind: 'str', value }
    }
    case 'literal':
      return typeof type.value === 'string' ? { kind: 'str', value: type.value } : { kind: 'bool', value: type.value }
    case 'nullable':
      return { kind: 'null' }
    case 'orderedMap':
      return { kind: 'emptyMap', value: type.value }
    case 'library':
      return type.name === 'NonZero' ? { kind: 'cast', brand: 'NonZero', value: intLiteral(1n) } : undefined
    case 'brand': {
      const decl = types.get(type.name)
      if (decl?.kind !== 'brand' || decl.check !== null) return undefined
      const value = constantOf(decl.base, types, depth + 1)
      return value === undefined ? undefined : { kind: 'cast', brand: type.name, value }
    }
    case 'result': {
      const value = constantOf(type.value, types, depth + 1)
      if (value !== undefined) return { kind: 'ok', value }
      const error = constantOf(type.error, types, depth + 1)
      return error === undefined ? undefined : { kind: 'err', error }
    }
    case 'record':
    case 'union': {
      const recordOf = (fields: readonly AstField[]): AstExpr | undefined => {
        const values = fields.map((field) => constantOf(field.type, types, depth + 1))
        if (values.some((value) => value === undefined)) return undefined
        return { kind: 'record', type: type.name, fields: fields.map((field, k) => ({ name: field.name, value: values[k] as AstExpr })) }
      }
      return shapesOf(type, types)
        .map(recordOf)
        .find((value) => value !== undefined)
    }
    default:
      return undefined
  }
}

function bodiesFor(type: FunctionType, types: Types): readonly AstExpr[] {
  const { result } = type
  const constant = constantOf(result, types, 0)
  const bodies: AstExpr[] =
    result.kind === 'bool'
      ? [
          { kind: 'bool', value: false },
          { kind: 'bool', value: true },
        ]
      : constant === undefined
        ? []
        : [constant]
  type.params.forEach((param, k) => {
    const x: AstExpr = { kind: 'var', name: `x${k}` }
    if (param.kind === 'int' && result.kind === 'int') {
      for (const offset of OFFSETS) bodies.push({ kind: 'bin', op: 'add', left: x, right: intLiteral(offset) })
      for (const factor of FACTORS) bodies.push({ kind: 'bin', op: 'mul', left: x, right: intLiteral(factor) })
    }
    if (param.kind === 'int' && result.kind === 'bool') {
      for (const threshold of THRESHOLDS) bodies.push({ kind: 'cmp', op: 'gt', left: x, right: intLiteral(threshold) })
    }
    if (param.kind === 'record' && result.kind === 'int') {
      const [fields = []] = shapesOf(param, types)
      for (const field of fields) if (field.type.kind === 'int') bodies.push({ kind: 'field', record: x, name: field.name })
    }
  })
  return bodies
}

/** Whether `candidates` finds any function value of `type`, rather than throwing. */
export function poolServes(type: FunctionType, types: Types): boolean {
  return bodiesFor(type, types).length > 0
}

export function createPool(): Pool {
  const made: AstFunction[] = []
  const byType = new Map<string, readonly FunctionRef[]>()
  const candidates = (type: FunctionType, types: Types): readonly FunctionRef[] => {
    const key = JSON.stringify(type)
    const known = byType.get(key)
    if (known !== undefined) return known
    const bodies = bodiesFor(type, types)
    if (bodies.length === 0) throw new Error(`no pool function has the type ${key}`)
    const refs = bodies.map((body) => {
      const name = `pool__${made.length}`
      made.push({ name, params: type.params.map((param, k) => ({ name: `x${k}`, type: param })), result: type.result, body })
      return new FunctionRef(name)
    })
    byType.set(key, refs)
    return refs
  }
  const adopt = (fn: AstFunction): string => {
    const name = `pool__${made.length}`
    made.push({ ...fn, name })
    return name
  }
  return { candidates, functions: () => [...made], adopt }
}

// The printer accepts only letters and digits in a name, so each function is printed under `pool<N>` and the table
// maps its pool name to it.
export function printPool(functions: readonly AstFunction[]): string {
  const alias = (name: string): string => {
    if (!POOL_NAME.test(name)) throw new Error(`${JSON.stringify(name)} is not a pool function name`)
    return name.replace('__', '')
  }
  const printed = printModule({ version: 6, source: 'pool', types: [], functions: functions.map((fn) => ({ ...fn, name: alias(fn.name) })) })
  const entries = functions.map((fn) => `${JSON.stringify(fn.name)}: Object.assign(${alias(fn.name)}, { zodacName: ${JSON.stringify(fn.name)} })`)
  return `${printed}export const pool = { ${entries.join(', ')} };\n`
}

/**
 * Writes the files both sides of a run read into `dir`: the module with the pool appended, which drt-eval reads, and
 * the same pool functions printed, which Node reads. Call it after sampling, so the pool holds every function a call names.
 */
export function writePoolFiles(dir: string, module: AstModule, pool: Pool): { readonly ast: string; readonly pool: string } {
  const files = { ast: join(dir, 'module.ast.json'), pool: join(dir, 'pool.mjs') }
  writeFileSync(files.ast, JSON.stringify(withPool(module, pool.functions())))
  writeFileSync(files.pool, printPool(pool.functions()))
  return files
}

/** The module with the box type and the pool functions appended, so drt-eval's table holds what a call passes. */
export function withPool(module: AstModule, functions: readonly AstFunction[]): AstModule {
  const imports = module.imports ?? []
  const taken = new Set([
    ...module.types.map((decl) => decl.name),
    ...module.functions.map((fn) => fn.name),
    ...imports.flatMap((entry) => [...entry.types.map((decl) => decl.name), ...entry.functions.map((fn) => fn.name)]),
  ])
  for (const name of [BOX_DECL.name, ...functions.map((fn) => fn.name)]) {
    if (taken.has(name)) throw new Error(`the module or an import already declares ${name}, a name the DRT pool uses`)
  }
  return { ...module, types: [...module.types, BOX_DECL], functions: [...module.functions, ...functions] }
}
