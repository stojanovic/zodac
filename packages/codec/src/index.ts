export type Value = bigint | readonly Value[] | { readonly [field: string]: Value }

export class CodecError extends Error {
  override name = 'CodecError'
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/
const INTEGER = /^-?(0|[1-9][0-9]*)$/
const TAG = '$bigint'

type Step<T> = (found: unknown, path: string) => T

function fail(path: string, what: string): never {
  throw new CodecError(`${path}: ${what}`)
}

function kind(found: unknown): string {
  if (found === null) return 'null'
  if (typeof found === 'object') return 'an object that is not an array or a plain object'
  return `a ${typeof found}`
}

function elements<T>(array: readonly unknown[], path: string, step: Step<T>): T[] {
  return Array.from({ length: array.length }, (_, index) => step(array[index], `${path}[${index}]`))
}

// Reflect.ownKeys and descriptors, not Object.entries, so a symbol key or a getter is rejected instead of being dropped from the output or having its getter run.
function ownEntries(found: object, path: string): [string, unknown][] {
  const prototype: unknown = Object.getPrototypeOf(found)
  if (prototype !== Object.prototype && prototype !== null) fail(path, kind(found))
  const keys = Reflect.ownKeys(found)
  const names = keys.filter((key): key is string => typeof key === 'string')
  if (names.length !== keys.length) fail(path, 'a symbol key')
  return names.sort().map((name) => {
    const descriptor = Object.getOwnPropertyDescriptor(found, name)
    if (descriptor === undefined || !('value' in descriptor)) fail(`${path}.${name}`, 'an accessor property')
    return [name, descriptor.value]
  })
}

// Object.fromEntries defines own data properties, so a "__proto__" field stays a field.
function record<T>(entries: [string, unknown][], path: string, step: Step<T>): Record<string, T> {
  return Object.fromEntries(
    entries.map(([name, field]) => {
      if (!IDENTIFIER.test(name)) fail(path, `the key ${JSON.stringify(name)}, which is not an identifier`)
      return [name, step(field, `${path}.${name}`)]
    }),
  )
}

function encodeAt(open: Set<object>): Step<unknown> {
  const step: Step<unknown> = (found, path) => {
    if (typeof found === 'bigint') return { [TAG]: found.toString() }
    if (typeof found !== 'object' || found === null) fail(path, kind(found))
    if (open.has(found)) fail(path, 'a cycle')
    open.add(found)
    const json = Array.isArray(found) ? elements(found, path, step) : record(ownEntries(found, path), path, step)
    open.delete(found)
    return json
  }
  return step
}

function decodeBigint(digits: unknown, path: string): bigint {
  if (typeof digits !== 'string' || !INTEGER.test(digits) || digits === '-0') {
    fail(`${path}.${TAG}`, `${JSON.stringify(digits) ?? kind(digits)}, which is not a canonical integer string`)
  }
  return BigInt(digits)
}

const decodeAt: Step<Value> = (found, path) => {
  if (Array.isArray(found)) return elements(found, path, decodeAt)
  if (typeof found !== 'object' || found === null) fail(path, kind(found))
  const entries = ownEntries(found, path)
  const [only] = entries
  if (entries.length === 1 && only !== undefined && only[0] === TAG) return decodeBigint(only[1], path)
  return record(entries, path, decodeAt)
}

export function toJson(value: Value): unknown {
  return encodeAt(new Set())(value, '$')
}

export function fromJson(json: unknown): Value {
  return decodeAt(json, '$')
}

export function encode(value: Value): string {
  return JSON.stringify(toJson(value))
}

export function decode(text: string): Value {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) fail('$', `invalid JSON (${error.message})`)
    throw error
  }
  return fromJson(json)
}
