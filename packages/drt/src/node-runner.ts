import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { fromJson, toJson } from '@zodac/codec'

const [file] = process.argv.slice(2)
if (file === undefined) throw new Error('usage: node node-runner.ts <module file>')
const exported: Record<string, unknown> = await import(pathToFileURL(file).href)

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : `non-error thrown: ${String(error)}`
}

function reply(line: string): unknown {
  const request: { readonly function: string; readonly args: readonly unknown[] } = JSON.parse(line)
  if (!Array.isArray(request.args)) return { error: 'bad request: args is not an array' }
  const fn = Object.hasOwn(exported, request.function) ? exported[request.function] : undefined
  if (typeof fn !== 'function') return { error: `unknown function ${request.function}` }
  try {
    return { ok: toJson(fn(...request.args.map((arg) => fromJson(arg)))) }
  } catch (error) {
    return { error: describe(error) }
  }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  process.stdout.write(`${JSON.stringify(reply(line))}\n`)
}
