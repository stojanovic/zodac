import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { encode, fromJson, FunctionRef, toJson, type Value } from '@zodacjs/codec'
import type { AstFunction } from '@zodacjs/frontend'
import type { Call } from './protocol.ts'

/** A saved call, with the definitions of the pool functions its arguments name: a later run's pool names differ. */
export type SavedCall = Call & { readonly functions?: readonly AstFunction[] }

const CASE_KEYS = new Set(['function', 'args', 'then', 'functions'])

function isObject(found: unknown): found is Record<string, unknown> {
  return typeof found === 'object' && found !== null && !Array.isArray(found)
}

function hasExactly(found: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(found)
  return own.length === keys.length && keys.every((key) => Object.hasOwn(found, key))
}

function isFunctionDecl(found: unknown): found is AstFunction {
  return isObject(found) && typeof found.name === 'string' && Array.isArray(found.params) && isObject(found.result) && isObject(found.body)
}

// Unknown keys are rejected rather than ignored, because saving would drop them without an error.
function parseCase(found: unknown, index: number): SavedCall {
  if (!isObject(found) || !Object.hasOwn(found, 'function') || !Object.hasOwn(found, 'args') || Object.keys(found).some((key) => !CASE_KEYS.has(key))) {
    throw new Error(`case ${index} is not {"function", "args"} with an optional "then" and "functions"`)
  }
  const { function: name, args, then, functions } = found
  if (typeof name !== 'string' || !Array.isArray(args)) throw new Error(`case ${index} needs a string function and an args array`)
  const decoded: SavedCall = { function: name, args: args.map((arg: unknown) => fromJson(arg)) }
  const withThen =
    then === undefined
      ? decoded
      : Array.isArray(then) && then.every((list) => Array.isArray(list))
        ? { ...decoded, then: then.map((list: unknown[]) => list.map((arg) => fromJson(arg))) }
        : invalid(`case ${index} has a "then" that is not a list of argument lists`)
  if (functions === undefined) return withThen
  if (!Array.isArray(functions) || !functions.every(isFunctionDecl)) throw new Error(`case ${index} has "functions" that are not function declarations`)
  return { ...withThen, functions }
}

function invalid(message: string): never {
  throw new Error(message)
}

/** The names of the function values among `values`, in first-use order. */
function functionNames(values: readonly Value[]): readonly string[] {
  const names: string[] = []
  const visit = (value: Value): void => {
    if (value instanceof FunctionRef) {
      if (!names.includes(value.fn)) names.push(value.fn)
    } else if (Array.isArray(value)) value.forEach(visit)
    else if (typeof value === 'object' && value !== null && typeof value !== 'function') Object.values(value).forEach(visit)
  }
  values.forEach(visit)
  return names
}

/** `values` with every function value renamed by `rename`. */
export function renameFunctions(values: readonly Value[], rename: (name: string) => string): readonly Value[] {
  const go = (value: Value): Value => {
    if (value instanceof FunctionRef) return new FunctionRef(rename(value.fn))
    if (Array.isArray(value)) return value.map(go)
    if (typeof value === 'object' && value !== null && typeof value !== 'function') {
      return Object.fromEntries(Object.entries(value).map(([field, inner]) => [field, go(inner)]))
    }
    return value
  }
  return values.map(go)
}

export function loadRegressions(file: string): readonly SavedCall[] {
  if (!existsSync(file)) return []
  const found: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!isObject(found) || !hasExactly(found, ['cases']) || !Array.isArray(found.cases)) throw new Error(`${file} is not {"cases": [...]}`)
  return found.cases.map((entry: unknown, index: number) => parseCase(entry, index))
}

/** Saves `calls` after the cases already saved, dropping repeats; `pool` holds the functions their arguments may name. */
export function saveRegressions(file: string, calls: readonly SavedCall[], pool: readonly AstFunction[] = []): void {
  const withFunctions = calls.map((call): SavedCall => {
    const names = functionNames([...call.args, ...(call.then ?? []).flat()])
    if (names.length === 0) return call
    const known = [...(call.functions ?? []), ...pool]
    const functions = names.map((name) => known.find((fn) => fn.name === name) ?? invalid(`a saved case passes ${name}, which the pool does not define`))
    return { ...call, functions }
  })
  const seen = new Set<string>()
  const merged = [...loadRegressions(file), ...withFunctions].filter((call) => {
    const key = JSON.stringify([call.function, encode(call.args), (call.then ?? []).map((list) => encode(list)), call.functions ?? []])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const cases = merged.map((call) => ({
    function: call.function,
    args: call.args.map((arg) => toJson(arg)),
    ...(call.then === undefined ? {} : { then: call.then.map((list) => list.map((arg) => toJson(arg))) }),
    ...(call.functions === undefined ? {} : { functions: call.functions }),
  }))
  writeFileSync(file, `${JSON.stringify({ cases }, null, 2)}\n`)
}
