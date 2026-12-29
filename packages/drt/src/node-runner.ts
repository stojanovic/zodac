import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { FunctionRef, fromJson, toJson, type Value } from '@zodacjs/codec'

const [file, poolFile] = process.argv.slice(2)
if (file === undefined) throw new Error('usage: node node-runner.ts <module file> [<pool module file>]')
const exported: Record<string, unknown> = await import(pathToFileURL(file).href)
const pool: Record<string, unknown> = poolFile === undefined ? {} : (await import(pathToFileURL(poolFile).href)).pool

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : `non-error thrown: ${String(error)}`
}

// A decoded argument with each function value replaced by the printed pool function it names, wherever it sits.
function revive(value: Value): unknown {
  if (value instanceof FunctionRef) {
    const found = Object.hasOwn(pool, value.fn) ? pool[value.fn] : undefined
    if (typeof found !== 'function') throw new Error(`unknown function value ${value.fn}`)
    return found
  }
  if (Array.isArray(value)) return value.map(revive)
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([name, field]) => [name, revive(field)]))
  return value
}

const argumentList = (args: readonly unknown[]): unknown[] => args.map((arg) => revive(fromJson(arg)))

type Request = { readonly function: string; readonly args: readonly unknown[]; readonly then?: readonly (readonly unknown[])[] }

// Each application starts from the top level, as drt-eval starts each with the full call depth.
function reply(line: string): unknown {
  const request: Request = JSON.parse(line)
  if (!Array.isArray(request.args)) return { error: 'bad request: args is not an array' }
  const lists = request.then
  if (lists !== undefined && !(Array.isArray(lists) && lists.every((list) => Array.isArray(list)))) {
    return { error: 'bad request: then is not a list of argument lists' }
  }
  const fn = Object.hasOwn(exported, request.function) ? exported[request.function] : undefined
  if (typeof fn !== 'function') return { error: `unknown function ${request.function}` }
  try {
    const result = fn(...argumentList(request.args))
    if (lists === undefined) return { ok: toJson(result) }
    if (typeof result !== 'function') return { error: 'type error in apply: the result is not a function' }
    return { ok: toJson(lists.map((list) => result(...argumentList(list)))) }
  } catch (error) {
    return { error: describe(error) }
  }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  process.stdout.write(`${JSON.stringify(reply(line))}\n`)
}
