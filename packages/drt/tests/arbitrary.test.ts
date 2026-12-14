import fc from 'fast-check'
import type { AstFunction, AstModule, AstType, AstTypeDecl } from '@zodac/frontend'
import type { Value } from '@zodac/codec'
import { describe, expect, test } from 'vitest'
import { argumentsFor, arbitraryFor, sampleCalls } from '../src/arbitrary.ts'
import { requestLine } from '../src/protocol.ts'

const int: AstType = { kind: 'int' }
const named = (name: string): AstType => ({ kind: 'record', name })

const decls: readonly AstTypeDecl[] = [
  {
    name: 'Limits',
    fields: [
      { name: 'autoApprove', type: int },
      { name: 'hard', type: int },
    ],
  },
  {
    name: 'Request',
    fields: [
      { name: 'id', type: int },
      { name: 'amount', type: int },
    ],
  },
  {
    name: 'Batch',
    fields: [
      { name: 'requests', type: { kind: 'array', element: named('Request') } },
      { name: 'limits', type: named('Limits') },
    ],
  },
]
const types = new Map(decls.map((decl) => [decl.name, decl]))

const body = { kind: 'int', value: '0' } as const
const fn = (name: string, params: readonly AstType[]): AstFunction => ({
  name,
  params: params.map((type, index) => ({ name: `p${index}`, type })),
  result: int,
  body,
})

const module: AstModule = {
  version: 2,
  source: 'test.theorem.ts',
  types: decls,
  functions: [fn('one', [named('Batch'), int]), fn('none', []), fn('two', [{ kind: 'array', element: int }])],
}

const LIMIT = 2n ** 70n

function conforms(value: Value, type: AstType): boolean {
  if (type.kind === 'int') return typeof value === 'bigint' && value >= -LIMIT && value <= LIMIT
  if (type.kind === 'array') return Array.isArray(value) && value.length <= 8 && value.every((item: Value) => conforms(item, type.element))
  const decl = types.get(type.name)
  if (decl === undefined || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as { readonly [field: string]: Value }
  const keys = Object.keys(record).sort()
  const expected = decl.fields.map((field) => field.name).sort()
  return (
    JSON.stringify(keys) === JSON.stringify(expected) &&
    decl.fields.every((field) => record[field.name] !== undefined && conforms(record[field.name] as Value, field.type))
  )
}

describe('arbitraryFor', () => {
  test.each([
    ['int', int],
    ['a record', named('Batch')],
    ['an array of arrays', { kind: 'array', element: { kind: 'array', element: int } } as AstType],
  ])('generates values of %s', (_, type) => {
    for (const value of fc.sample(arbitraryFor(type, types), { numRuns: 300, seed: 7 })) expect(conforms(value, type)).toBe(true)
  })

  test('generates small integers and integers beyond 64 bits', () => {
    const values = fc.sample(arbitraryFor(int, types), { numRuns: 500, seed: 1 }) as bigint[]
    expect(values.some((value) => value >= -1000n && value <= 1000n)).toBe(true)
    expect(values.some((value) => value > 2n ** 64n || value < -(2n ** 64n))).toBe(true)
  })

  test('generates empty arrays', () => {
    const values = fc.sample(arbitraryFor({ kind: 'array', element: int }, types), { numRuns: 300, seed: 3 }) as Value[][]
    expect(values.some((value) => value.length === 0)).toBe(true)
  })

  test('throws on an unknown record name', () => {
    expect(() => arbitraryFor(named('Missing'), types)).toThrow(/Missing/)
    expect(() => arbitraryFor({ kind: 'array', element: named('Missing') }, types)).toThrow(/Missing/)
  })
})

describe('argumentsFor', () => {
  test('generates one value per parameter, each of its type', () => {
    const target = module.functions[0] as AstFunction
    for (const args of fc.sample(argumentsFor(target, types), { numRuns: 100, seed: 5 })) {
      expect(args).toHaveLength(2)
      expect(conforms(args[0] as Value, named('Batch'))).toBe(true)
      expect(conforms(args[1] as Value, int)).toBe(true)
    }
  })
})

describe('sampleCalls', () => {
  test('takes runs calls per function, in function order', () => {
    const calls = sampleCalls(module, { runs: 4, seed: 11 })
    expect(calls.map((call) => call.function)).toEqual(['one', 'one', 'one', 'one', 'none', 'none', 'none', 'none', 'two', 'two', 'two', 'two'])
    expect(calls.filter((call) => call.function === 'none').every((call) => call.args.length === 0)).toBe(true)
  })

  test('gives the same calls for the same seed and different calls for another', () => {
    const lines = (seed: number): string[] => sampleCalls(module, { runs: 20, seed }).map(requestLine)
    expect(lines(42)).toEqual(lines(42))
    expect(lines(42)).not.toEqual(lines(43))
  })

  test('throws when a parameter names an unknown record', () => {
    const broken: AstModule = { ...module, functions: [fn('bad', [named('Missing')])] }
    expect(() => sampleCalls(broken, { runs: 1, seed: 0 })).toThrow(/Missing/)
  })
})
