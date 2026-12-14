import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { encode, fromJson, toJson } from '@zodac/codec'
import type { Call } from './protocol.ts'

function isObject(found: unknown): found is Record<string, unknown> {
  return typeof found === 'object' && found !== null && !Array.isArray(found)
}

function hasExactly(found: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(found)
  return own.length === keys.length && keys.every((key) => Object.hasOwn(found, key))
}

// Unknown keys are rejected rather than ignored, because saving would drop them without an error.
function parseCase(found: unknown, index: number): Call {
  if (!isObject(found) || !hasExactly(found, ['function', 'args'])) throw new Error(`case ${index} is not {"function", "args"}`)
  const { function: name, args } = found
  if (typeof name !== 'string' || !Array.isArray(args)) throw new Error(`case ${index} needs a string function and an args array`)
  return { function: name, args: args.map((arg: unknown) => fromJson(arg)) }
}

export function loadRegressions(file: string): readonly Call[] {
  if (!existsSync(file)) return []
  const found: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!isObject(found) || !hasExactly(found, ['cases']) || !Array.isArray(found.cases)) throw new Error(`${file} is not {"cases": [...]}`)
  return found.cases.map((entry: unknown, index: number) => parseCase(entry, index))
}

export function saveRegressions(file: string, calls: readonly Call[]): void {
  const seen = new Set<string>()
  const merged = [...loadRegressions(file), ...calls].filter((call) => {
    const key = JSON.stringify([call.function, encode(call.args)])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const cases = merged.map((call) => ({ function: call.function, args: call.args.map((arg) => toJson(arg)) }))
  writeFileSync(file, `${JSON.stringify({ cases }, null, 2)}\n`)
}
