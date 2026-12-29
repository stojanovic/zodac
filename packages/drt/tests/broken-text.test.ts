import path from 'node:path'
import { encode } from '@zodacjs/codec'
import { compileFile, formatDiagnostic } from '@zodacjs/frontend'
import { expect, test } from 'vitest'
import * as textValues from '../../../examples/golden/fixtures/text-values.theorem.ts'
import { sampleCalls, TEXT_IDS } from '../src/arbitrary.ts'
import { shapesOf } from '../src/pool.ts'

type Checked = { readonly name: string; readonly fn: (...args: unknown[]) => unknown; readonly args: readonly unknown[] }

const BROKEN = ['\ud83d', '\ude00', 'a\ud800', '\udc00\ud800']
const RUNS = 1000
const MIN_KEPT = 100

const repoRoot = path.resolve(import.meta.dirname, '../../..')
const compiled = compileFile(path.join(repoRoot, 'examples/golden/fixtures/text-values.theorem.ts'), { sourceRoot: repoRoot })
if (!compiled.ok) throw new Error(compiled.diagnostics.map(formatDiagnostic).join('\n'))
const { module } = compiled

const functions = module.functions.filter(
  (fn) => fn.lifted === undefined && fn.result.kind !== 'function' && fn.params.every((param) => param.type.kind !== 'function'),
)
const calls = sampleCalls({ ...module, functions }, { runs: RUNS, seed: 20261 })

// A union's tags are fixed text too: without them no call that passes a union would be kept.
const types = new Map(module.types.map((decl) => [decl.name, decl]))
const fixedValues = module.types.flatMap((decl): readonly unknown[] => {
  if (decl.kind === 'choice') return decl.values
  if (decl.kind !== 'union') return []
  return shapesOf({ kind: 'union', name: decl.name }, types).flatMap((fields) =>
    fields.flatMap((field) => (field.type.kind === 'literal' ? [field.type.value] : [])),
  )
})
const known = new Set<unknown>([...TEXT_IDS, ...fixedValues])

function stringsIn(value: unknown): readonly string[] {
  if (typeof value === 'string') return [value]
  if (typeof value !== 'object' || value === null) return []
  return Object.values(value).flatMap(stringsIn)
}

function rename(value: unknown): unknown {
  if (typeof value === 'string') return BROKEN[TEXT_IDS.indexOf(value)] ?? value
  if (Array.isArray(value)) return value.map(rename)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, rename(field)]))
}

function checkRenaming({ name, fn, args }: Checked): void {
  const shown = JSON.stringify(args, (_, value: unknown) => (typeof value === 'bigint' ? value.toString() : value))
  expect(fn(...args.map(rename)), `${name} on ${shown}`).toStrictEqual(rename(fn(...args)))
}

test('the codec refuses every broken id, and each stands for one valid id', () => {
  expect(new Set(BROKEN).size).toBe(TEXT_IDS.length)
  expect(BROKEN).toHaveLength(TEXT_IDS.length)
  for (const id of BROKEN) expect(() => encode(id)).toThrow('lone surrogate')
})

test('no fixed value is one of the shared ids', () => {
  expect(fixedValues).toEqual(expect.arrayContaining(['in-progress', 'team-lead']))
  expect(fixedValues.filter((value) => TEXT_IDS.some((id) => id === value))).toEqual([])
})

test.each(functions.map((fn) => fn.name))('%s changes only the ids in its result when its ids are broken', (name) => {
  const fn = (textValues as Record<string, unknown>)[name] as Checked['fn']
  const drawn = calls.filter((call) => call.function === name)
  const kept = drawn.filter((call) => stringsIn(call.args).every((text) => known.has(text)))
  const takesId = drawn.some((call) => stringsIn(call.args).some((text) => TEXT_IDS.includes(text)))
  expect(kept.length, `calls of ${name} kept`).toBeGreaterThanOrEqual(takesId ? MIN_KEPT : 1)
  for (const { args } of kept) checkRenaming({ name, fn, args })
})

test('a function that reads the length of an id is caught', () => {
  const longId = (id: unknown) => ((id as string).length > 2 ? 1n : 0n)
  for (const id of TEXT_IDS) expect(() => checkRenaming({ name: 'longId', fn: longId, args: [id] })).toThrow(`longId on ["${id}"]`)
})
