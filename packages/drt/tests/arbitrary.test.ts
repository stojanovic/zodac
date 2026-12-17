import fc from 'fast-check'
import type { AstExpr, AstFunction, AstModule, AstType, AstTypeDecl } from '@zodac/frontend'
import type { Value } from '@zodac/codec'
import { describe, expect, test } from 'vitest'
import { argumentsFor, arbitraryFor, sampleCalls } from '../src/arbitrary.ts'
import { requestLine } from '../src/protocol.ts'

const int: AstType = { kind: 'int' }
const bool: AstType = { kind: 'bool' }
const named = (name: string): AstType => ({ kind: 'record', name })
const n = (name = 'n'): AstExpr => ({ kind: 'var', name })
const lit = (value: string): AstExpr => ({ kind: 'int', value })
const cmp = (op: 'lt' | 'le' | 'gt' | 'ge' | 'eq' | 'ne', left: AstExpr, right: AstExpr): AstExpr => ({ kind: 'cmp', op, left, right })
const checked = (name: string, predicate: AstExpr): AstTypeDecl => ({ kind: 'brand', name, base: int, check: { param: 'n', predicate } })

const decls: readonly AstTypeDecl[] = [
  {
    kind: 'record',
    name: 'Limits',
    fields: [
      { name: 'autoApprove', type: int },
      { name: 'hard', type: int },
    ],
  },
  {
    kind: 'record',
    name: 'Request',
    fields: [
      { name: 'id', type: int },
      { name: 'amount', type: int },
    ],
  },
  {
    kind: 'record',
    name: 'Batch',
    fields: [
      { name: 'requests', type: { kind: 'array', element: named('Request') } },
      { name: 'limits', type: named('Limits') },
    ],
  },
  {
    kind: 'union',
    name: 'Shape',
    tag: 'kind',
    variants: [
      { fields: [{ name: 'kind', type: { kind: 'literal', value: 'circle' } }] },
      {
        fields: [
          { name: 'kind', type: { kind: 'literal', value: 'square' } },
          { name: 'side', type: int },
          { name: 'filled', type: bool },
        ],
      },
      {
        fields: [
          { name: 'kind', type: { kind: 'literal', value: 'boxed' } },
          { name: 'limits', type: named('Limits') },
        ],
      },
    ],
  },
  { kind: 'brand', name: 'Id', base: int, check: null },
  checked('Positive', cmp('gt', n(), lit('0'))),
  checked('Small', { kind: 'and', left: cmp('ge', n(), lit('-2')), right: { kind: 'not', operand: cmp('gt', n(), lit('2')) } }),
  checked('Odd', {
    kind: 'or',
    left: cmp('eq', { kind: 'bin', op: 'mod', left: n(), right: lit('2') }, lit('1')),
    right: cmp('eq', { kind: 'bin', op: 'mod', left: n(), right: lit('2') }, lit('-1')),
  }),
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
  version: 4,
  source: 'test.theorem.ts',
  types: decls,
  functions: [fn('one', [named('Batch'), int]), fn('none', []), fn('two', [{ kind: 'array', element: int }])],
}

const LIMIT = 2n ** 70n

function isRecord(value: Value): value is { readonly [field: string]: Value } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fieldsConform(value: Value, fields: readonly { readonly name: string; readonly type: AstType }[]): boolean {
  if (!isRecord(value)) return false
  return (
    JSON.stringify(Object.keys(value)) === JSON.stringify(fields.map((field) => field.name)) &&
    fields.every((field) => value[field.name] !== undefined && conforms(value[field.name] as Value, field.type))
  )
}

function conforms(value: Value, type: AstType): boolean {
  switch (type.kind) {
    case 'int':
      return typeof value === 'bigint' && value >= -LIMIT && value <= LIMIT
    case 'bool':
      return typeof value === 'boolean'
    case 'literal':
      return value === type.value
    case 'array':
      return Array.isArray(value) && value.length <= 8 && value.every((item: Value) => conforms(item, type.element))
    case 'nullable':
      return value === null || conforms(value, type.inner)
    case 'result':
      return (
        isRecord(value) &&
        (value['ok'] === true
          ? fieldsConform(value, [
              { name: 'ok', type: { kind: 'literal', value: true } },
              { name: 'value', type: type.value },
            ])
          : fieldsConform(value, [
              { name: 'ok', type: { kind: 'literal', value: false } },
              { name: 'error', type: type.error },
            ]))
      )
    case 'library':
      return type.name === 'NonZero' ? typeof value === 'bigint' && value !== 0n && conforms(value, int) : JSON.stringify(value) === '{"kind":"divisionByZero"}'
    case 'orderedMap': {
      if (!conforms(value, { kind: 'array', element: { kind: 'entry', value: type.value } })) return false
      const keys = (value as { readonly key: bigint }[]).map((entry) => entry.key)
      return keys.every((key, index) => index === 0 || key > (keys[index - 1] as bigint))
    }
    case 'entry':
      return fieldsConform(value, [
        { name: 'key', type: int },
        { name: 'value', type: type.value },
      ])
    case 'record':
    case 'union':
    case 'brand': {
      const decl = types.get(type.name)
      if (decl?.kind === 'record') return fieldsConform(value, decl.fields)
      if (decl?.kind === 'union') return decl.variants.some((variant) => fieldsConform(value, variant.fields))
      return decl?.kind === 'brand' && conforms(value, decl.base)
    }
  }
}

const sample = (type: AstType, numRuns = 300, seed = 7): Value[] => fc.sample(arbitraryFor(type, types), { numRuns, seed })

describe('arbitraryFor', () => {
  test.each([
    ['int', int],
    ['bool', bool],
    ['a record', named('Batch')],
    ['an array of arrays', { kind: 'array', element: { kind: 'array', element: int } } as AstType],
    ['a union', { kind: 'union', name: 'Shape' } as AstType],
    ['an unchecked brand', { kind: 'brand', name: 'Id' } as AstType],
    ['a nullable record', { kind: 'nullable', inner: named('Limits') } as AstType],
    ['a result', { kind: 'result', value: int, error: { kind: 'library', name: 'DivisionByZero' } } as AstType],
    ['NonZero', { kind: 'library', name: 'NonZero' } as AstType],
    ['DivisionByZero', { kind: 'library', name: 'DivisionByZero' } as AstType],
    ['an ordered map of ints', { kind: 'orderedMap', value: int } as AstType],
    ['an ordered map of records', { kind: 'orderedMap', value: named('Batch') } as AstType],
    ['an entry', { kind: 'entry', value: named('Limits') } as AstType],
    ['an array of ordered maps', { kind: 'array', element: { kind: 'orderedMap', value: bool } } as AstType],
  ])('generates values of %s', (_, type) => {
    for (const value of sample(type))
      expect(
        conforms(value, type),
        JSON.stringify(value, (_key, item: unknown) => (typeof item === 'bigint' ? `${item}n` : item)),
      ).toBe(true)
  })

  test('generates small integers and integers beyond 64 bits', () => {
    const values = sample(int, 500, 1) as bigint[]
    expect(values.some((value) => value >= -1000n && value <= 1000n)).toBe(true)
    expect(values.some((value) => value > 2n ** 64n || value < -(2n ** 64n))).toBe(true)
  })

  test('generates both booleans', () => {
    expect(new Set(sample(bool, 50, 1))).toEqual(new Set([true, false]))
  })

  test('generates empty arrays', () => {
    const values = sample({ kind: 'array', element: int }, 300, 3) as Value[][]
    expect(values.some((value) => value.length === 0)).toBe(true)
  })

  test('a union produces every variant, its tag field first with the literal value', () => {
    const values = sample({ kind: 'union', name: 'Shape' }, 300, 2) as { readonly [field: string]: Value }[]
    expect(new Set(values.map((value) => value['kind']))).toEqual(new Set(['circle', 'square', 'boxed']))
    for (const value of values) expect(Object.keys(value)[0]).toBe('kind')
  })

  test('a checked brand produces only values its predicate accepts, its boundary value among them', () => {
    const positive = sample({ kind: 'brand', name: 'Positive' }, 500, 1) as bigint[]
    expect(positive.every((value) => value > 0n)).toBe(true)
    expect(positive).toContain(1n)
    const small = sample({ kind: 'brand', name: 'Small' }, 500, 1) as bigint[]
    expect(small.every((value) => value >= -2n && value <= 2n)).toBe(true)
    expect(new Set(small)).toEqual(new Set([-2n, -1n, 0n, 1n, 2n]))
    const odd = sample({ kind: 'brand', name: 'Odd' }, 500, 1) as bigint[]
    expect(odd.every((value) => value % 2n !== 0n)).toBe(true)
    expect(odd).toContain(-1n)
    expect(odd).toContain(1n)
    expect(odd.some((value) => value > 2n ** 64n || value < -(2n ** 64n))).toBe(true)
  })

  test('a checked brand reaches boundaries given by the literals in its predicate', () => {
    const brand = (predicate: AstExpr): bigint[] =>
      fc.sample(arbitraryFor({ kind: 'brand', name: 'B' }, new Map([['B', checked('B', predicate)]])), { numRuns: 500, seed: 1 }) as bigint[]
    const atLeast = brand(cmp('ge', n(), lit('100')))
    expect(atLeast.every((value) => value >= 100n)).toBe(true)
    expect(atLeast).toContain(100n)
    const between = brand({ kind: 'and', left: cmp('gt', n(), lit('100')), right: cmp('lt', n(), lit('200')) })
    expect(between.every((value) => value > 100n && value < 200n)).toBe(true)
    expect(between).toContain(101n)
    expect(between).toContain(199n)
  })

  test('an unchecked brand produces its base values, small and large', () => {
    const values = sample({ kind: 'brand', name: 'Id' }, 500, 1) as bigint[]
    expect(values.some((value) => value <= 0n)).toBe(true)
    expect(values.some((value) => value > 2n ** 64n || value < -(2n ** 64n))).toBe(true)
  })

  test('a brand check the evaluator cannot run, or that no candidate satisfies, fails instead of passing a value', () => {
    const broken = (predicate: AstExpr): Map<string, AstTypeDecl> => new Map([['B', checked('B', predicate)]])
    const run = (predicate: AstExpr) => () => fc.sample(arbitraryFor({ kind: 'brand', name: 'B' }, broken(predicate)), { numRuns: 5, seed: 1 })
    expect(run(cmp('gt', n('other'), lit('0')))).toThrow(/other/)
    expect(run({ kind: 'call', fn: 'f', args: [n()] })).toThrow(/call/)
    expect(run(n())).toThrow(/boolean/)
    expect(run(cmp('eq', n(), { kind: 'bool', value: true }))).toThrow()
    expect(run(cmp('gt', n(), lit('1.5')))).toThrow()
    expect(run(cmp('gt', { kind: 'bin', op: 'div', left: n(), right: lit('0') }, lit('0')))).toThrow(/zero/)
    expect(run({ kind: 'and', left: cmp('gt', n(), lit('5')), right: cmp('lt', n(), lit('5')) })).toThrow(/B/)
  })

  test('the predicate evaluator truncates division toward zero and short-circuits and and or', () => {
    const decl = checked('T', {
      kind: 'and',
      left: cmp('eq', { kind: 'bin', op: 'div', left: n(), right: lit('2') }, lit('-1')),
      right: { kind: 'or', left: cmp('lt', n(), lit('0')), right: cmp('gt', { kind: 'bin', op: 'div', left: n(), right: lit('0') }, lit('0')) },
    })
    const values = fc.sample(arbitraryFor({ kind: 'brand', name: 'T' }, new Map([['T', decl]])), { numRuns: 50, seed: 1 })
    expect(new Set(values)).toEqual(new Set([-2n, -3n]))
  })

  test('a nullable value is null about a quarter of the time', () => {
    const values = sample({ kind: 'nullable', inner: int }, 2000, 1)
    const nulls = values.filter((value) => value === null).length / values.length
    expect(nulls).toBeGreaterThan(0.18)
    expect(nulls).toBeLessThan(0.32)
  })

  test('a result is ok about half of the time', () => {
    const values = sample({ kind: 'result', value: int, error: { kind: 'library', name: 'DivisionByZero' } }, 2000, 1) as { readonly ok: boolean }[]
    const oks = values.filter((value) => value.ok).length / values.length
    expect(oks).toBeGreaterThan(0.42)
    expect(oks).toBeLessThan(0.58)
  })

  test('an ordered map has 0 to 8 entries, keys strictly increasing, empty and full maps among them, and small keys a program writes', () => {
    const maps = sample({ kind: 'orderedMap', value: int }, 1000, 1) as { readonly key: bigint; readonly value: bigint }[][]
    for (const map of maps) {
      expect(map.length).toBeLessThanOrEqual(8)
      const keys = map.map((entry) => entry.key)
      expect([...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual(keys)
      expect(new Set(keys).size).toBe(keys.length)
      for (const entry of map) expect(Object.keys(entry)).toEqual(['key', 'value'])
    }
    expect(maps.some((map) => map.length === 0)).toBe(true)
    expect(maps.some((map) => map.length === 8)).toBe(true)
    const keys = maps.flatMap((map) => map.map((entry) => entry.key))
    expect(keys.some((key) => key >= -2n && key <= 9n)).toBe(true)
    expect(keys.some((key) => key > 2n ** 64n || key < -(2n ** 64n))).toBe(true)
  })

  test('NonZero never produces zero and includes 1n and -1n', () => {
    const values = sample({ kind: 'library', name: 'NonZero' }, 500, 1)
    expect(values).not.toContain(0n)
    expect(values).toContain(1n)
    expect(values).toContain(-1n)
  })

  test('throws on an unknown type name or a name of another kind', () => {
    expect(() => arbitraryFor(named('Missing'), types)).toThrow(/Missing/)
    expect(() => arbitraryFor({ kind: 'array', element: named('Missing') }, types)).toThrow(/Missing/)
    expect(() => arbitraryFor(named('Shape'), types)).toThrow(/Shape/)
    expect(() => arbitraryFor({ kind: 'union', name: 'Limits' }, types)).toThrow(/Limits/)
    expect(() => arbitraryFor({ kind: 'brand', name: 'Shape' }, types)).toThrow(/Shape/)
    expect(() => arbitraryFor({ kind: 'library', name: 'Other' } as unknown as AstType, types)).toThrow(/Other/)
    expect(() => arbitraryFor({ kind: 'mystery' } as unknown as AstType, types)).toThrow(/mystery/)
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

  test('takes types of every kind from the module', () => {
    const shapes: AstModule = {
      ...module,
      functions: [
        fn('shape', [
          { kind: 'union', name: 'Shape' },
          { kind: 'brand', name: 'Positive' },
        ]),
      ],
    }
    for (const call of sampleCalls(shapes, { runs: 50, seed: 3 })) {
      expect(conforms(call.args[0] as Value, { kind: 'union', name: 'Shape' })).toBe(true)
      expect(call.args[1] as bigint).toBeGreaterThan(0n)
    }
  })

  test('throws when a parameter names an unknown record', () => {
    const broken: AstModule = { ...module, functions: [fn('bad', [named('Missing')])] }
    expect(() => sampleCalls(broken, { runs: 1, seed: 0 })).toThrow(/Missing/)
  })
})
