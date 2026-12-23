/** A function value as decoding returns it: the name of the table function it stands for. */
export class FunctionRef {
  readonly fn: string
  constructor(fn: string) {
    this.fn = fn
  }
}

/** A JavaScript function that crosses the codec by the table function name it carries. */
export type NamedFunction = ((...args: never[]) => unknown) & { readonly zodacName: string }

export type Value = bigint | boolean | string | null | FunctionRef | NamedFunction | readonly Value[] | { readonly [field: string]: Value }

export class CodecError extends Error {
  override name = 'CodecError'
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/
const INTEGER = /^-?(0|[1-9][0-9]*)$/
const TAG = '$bigint'
const FN_TAG = '$fn'
const LONE_SURROGATE = /\p{Cs}/u
// The closing quote is optional so that a match never fails and backtracks. JSON.parse has already required it.
const TOKEN = /"[^"\\]*(?:\\.[^"\\]*)*"?|[{}[\],:]/g

type Step<T> = (found: unknown, path: string) => T

function fail(path: string, what: string): never {
  throw new CodecError(`${path}: ${what}`)
}

function kind(found: unknown): string {
  if (found === null) return 'null'
  if (typeof found === 'object') return 'an object that is not an array or a plain object'
  return `a ${typeof found}`
}

// A Lean String holds only Unicode scalar values, so a lone surrogate would not decode to itself on the Lean side.
function isScalar(found: unknown, path: string): found is string | boolean | null {
  if (typeof found === 'string' && LONE_SURROGATE.test(found)) fail(path, 'a string with a lone surrogate')
  return typeof found === 'string' || typeof found === 'boolean' || found === null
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

function functionName(name: unknown, path: string): string {
  if (typeof name !== 'string' || name === '' || LONE_SURROGATE.test(name)) {
    fail(path, `${typeof name === 'string' ? JSON.stringify(name) : kind(name)}, which is not a function name`)
  }
  return name
}

// An own data property only, as in ownEntries: a getter could answer differently each time it runs.
function zodacName(found: object, path: string): string {
  const descriptor = Object.getOwnPropertyDescriptor(found, 'zodacName')
  if (descriptor === undefined || !('value' in descriptor)) fail(path, 'a function without a zodacName data property')
  return functionName(descriptor.value, `${path}.zodacName`)
}

function encodeAt(open: Set<object>): Step<unknown> {
  const step: Step<unknown> = (found, path) => {
    if (typeof found === 'bigint') return { [TAG]: found.toString() }
    if (typeof found === 'function') return { [FN_TAG]: zodacName(found, path) }
    if (found instanceof FunctionRef) return { [FN_TAG]: functionName(found.fn, `${path}.fn`) }
    if (isScalar(found, path)) return found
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
  if (isScalar(found, path)) return found
  if (Array.isArray(found)) return elements(found, path, decodeAt)
  if (typeof found !== 'object' || found === null) fail(path, kind(found))
  const entries = ownEntries(found, path)
  const [only] = entries
  if (entries.length === 1 && only !== undefined && only[0] === TAG) return decodeBigint(only[1], path)
  if (entries.length === 1 && only !== undefined && only[0] === FN_TAG) {
    return new FunctionRef(functionName(only[1], `${path}.${FN_TAG}`))
  }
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

interface Container {
  readonly path: string
  readonly keys: Set<string> | undefined
  child: string
  index: number
}

// Runs on text JSON.parse accepted, so only strings and structural characters need tokens. JSON.parse keeps the last of two equal keys; the Lean codec rejects the document.
function rejectDuplicateKeys(text: string): void {
  const open: Container[] = []
  let expectKey = false
  for (const [token] of text.matchAll(TOKEN)) {
    const top = open.at(-1)
    if (token === '{' || token === '[') {
      const path = top?.child ?? '$'
      open.push({ path, keys: token === '{' ? new Set() : undefined, child: `${path}[0]`, index: 0 })
      expectKey = token === '{'
    } else if (token === '}' || token === ']') {
      open.pop()
    } else if (token === ',' && top !== undefined) {
      expectKey = top.keys !== undefined
      top.index += 1
      top.child = `${top.path}[${top.index}]`
    } else if (expectKey && top?.keys !== undefined && token.startsWith('"')) {
      const key = JSON.parse(token) as string
      if (top.keys.has(key)) fail(top.path, `the duplicate key ${JSON.stringify(key)}`)
      top.keys.add(key)
      top.child = `${top.path}.${key}`
      expectKey = false
    }
  }
}

export function decode(text: string): Value {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) fail('$', `invalid JSON (${error.message})`)
    throw error
  }
  rejectDuplicateKeys(text)
  return fromJson(json)
}
