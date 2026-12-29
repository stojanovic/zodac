import fc from 'fast-check'
import type { AstExpr, AstFunction, AstModule, AstType, AstTypeDecl } from '@zodacjs/frontend'
import { decode, encode, FunctionRef, type Value } from '@zodacjs/codec'
import { describe, expect, test } from 'vitest'
import { argumentsFor, arbitraryFor, sampleCalls, TEXT_IDS } from '../src/arbitrary.ts'
import { BOX, BOX_DECL, createPool } from '../src/pool.ts'
import { requestLine, type Call } from '../src/protocol.ts'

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
  { kind: 'brand', name: 'TicketId', base: { kind: 'text' }, check: null },
  { kind: 'choice', name: 'State', values: ['open', 'in-progress', 'it\'s "done" 🙂', ''] },
  {
    kind: 'record',
    name: 'Ticket',
    fields: [
      { name: 'id', type: { kind: 'brand', name: 'TicketId' } },
      { name: 'title', type: { kind: 'text' } },
      { name: 'state', type: { kind: 'choice', name: 'State' } },
    ],
  },
]
const text: AstType = { kind: 'text' }
const state: AstType = { kind: 'choice', name: 'State' }
const ticketId: AstType = { kind: 'brand', name: 'TicketId' }
const types = new Map(decls.map((decl) => [decl.name, decl]))

const body = { kind: 'int', value: '0' } as const
const fn = (name: string, params: readonly AstType[]): AstFunction => ({
  name,
  params: params.map((type, index) => ({ name: `p${index}`, type })),
  result: int,
  body,
})

const module: AstModule = {
  version: 6,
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
    case 'text':
      return typeof value === 'string'
    case 'choice': {
      const decl = types.get(type.name)
      return decl?.kind === 'choice' && decl.values.some((text) => text === value)
    }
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
    case 'function':
      return value instanceof FunctionRef
    case 'typeVar':
    case 'uncons':
      return false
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

  test.each([
    ['an id', text],
    ['a branded id', ticketId],
    ['a choice', state],
    ['a list of ids', { kind: 'array', element: text } as AstType],
    ['a list of branded ids', { kind: 'array', element: ticketId } as AstType],
    ['a list of choices', { kind: 'array', element: state } as AstType],
    ['a record with a field of each', named('Ticket')],
    ['a nullable id', { kind: 'nullable', inner: text } as AstType],
    ['a nullable branded id', { kind: 'nullable', inner: ticketId } as AstType],
    ['a nullable choice', { kind: 'nullable', inner: state } as AstType],
    ['an ordered map of ids', { kind: 'orderedMap', value: text } as AstType],
    ['a result of an id or a choice', { kind: 'result', value: text, error: state } as AstType],
  ])('every drawn value of %s is of its type, and the codec decodes it to itself', (_, type) => {
    for (const value of sample(type, 1000)) {
      expect(
        conforms(value, type),
        JSON.stringify(value, (_key, item: unknown) => (typeof item === 'bigint' ? `${item}n` : item)),
      ).toBe(true)
      expect(decode(encode(value))).toEqual(value)
    }
  })

  test('two drawn ids are often equal and often different', () => {
    const pairs = fc.sample(fc.tuple(arbitraryFor(text, types), arbitraryFor(text, types)), { numRuns: 2000, seed: 1 })
    const equal = pairs.filter(([a, b]) => a === b).length / pairs.length
    expect(equal).toBeGreaterThanOrEqual(0.2)
    expect(1 - equal).toBeGreaterThanOrEqual(0.2)
  })

  test('ids hold no lone surrogate, and the shared ids, empty, non-ASCII and other text are all drawn', () => {
    const values = sample(text, 2000, 1) as string[]
    expect(values.filter((value) => /\p{Cs}/u.test(value))).toEqual([])
    for (const expected of [...TEXT_IDS, '', 'in-progress', 'é', '🙂']) expect(values).toContain(expected)
    const listed = new Set([...TEXT_IDS, '', 'in-progress', 'é', '🙂'])
    expect(values.some((value) => !listed.has(value))).toBe(true)
  })

  test('a branded id draws the same ids as its base', () => {
    expect(sample(ticketId, 200)).toEqual(sample(text, 200))
  })

  test('a choice draws every value and nothing else', () => {
    expect(new Set(sample(state))).toEqual(new Set(['open', 'in-progress', 'it\'s "done" 🙂', '']))
  })

  test('generates small integers and integers beyond 64 bits', () => {
    const values = sample(int, 500, 1) as bigint[]
    expect(values.some((value) => value >= -1000n && value <= 1000n)).toBe(true)
    expect(values.some((value) => value > 2n ** 64n || value < -(2n ** 64n))).toBe(true)
  })

  test('a recursive union ends, nesting at most three levels before only its non-recursive variants are drawn', () => {
    const tier: AstTypeDecl = {
      kind: 'union',
      name: 'Tier',
      tag: 'kind',
      variants: [
        {
          fields: [
            { name: 'kind', type: { kind: 'literal', value: 'flat' } },
            { name: 'rate', type: int },
          ],
        },
        {
          fields: [
            { name: 'kind', type: { kind: 'literal', value: 'split' } },
            { name: 'rest', type: { kind: 'union', name: 'Tier' } },
          ],
        },
      ],
    }
    const depth = (value: Value): number => {
      const rest = (value as { readonly rest?: Value }).rest
      return rest === undefined ? 1 : 1 + depth(rest)
    }
    const values = fc.sample(arbitraryFor({ kind: 'union', name: 'Tier' }, new Map([['Tier', tier]])), { numRuns: 300, seed: 4 })
    expect(Math.max(...values.map(depth))).toBe(4)
  })

  test('a recursive union whose every variant names itself still ends: past the nesting limit its arrays are empty and its nullables null', () => {
    const tree: AstTypeDecl = {
      kind: 'union',
      name: 'Tree',
      tag: 'kind',
      variants: [
        {
          fields: [
            { name: 'kind', type: { kind: 'literal', value: 'node' } },
            { name: 'v', type: int },
            { name: 'children', type: { kind: 'array', element: { kind: 'union', name: 'Tree' } } },
            { name: 'next', type: { kind: 'nullable', inner: { kind: 'union', name: 'Tree' } } },
          ],
        },
      ],
    }
    type Node = { readonly children: readonly Node[]; readonly next: Node | null }
    const depth = (value: Node): number => 1 + Math.max(0, ...value.children.map(depth), value.next === null ? 0 : depth(value.next))
    const values = fc.sample(arbitraryFor({ kind: 'union', name: 'Tree' }, new Map([['Tree', tree]])), { numRuns: 200, seed: 6 }) as unknown as Node[]
    expect(values.length).toBe(200)
    expect(Math.max(...values.map(depth))).toBeLessThanOrEqual(4)
    expect(values.some((value) => depth(value) > 1)).toBe(true)
  })

  test('a recursive union with no finite value fails generation with its name', () => {
    const loop: AstTypeDecl = {
      kind: 'union',
      name: 'Loop',
      tag: 'kind',
      variants: [
        {
          fields: [
            { name: 'kind', type: { kind: 'literal', value: 'more' } },
            { name: 'rest', type: { kind: 'union', name: 'Loop' } },
          ],
        },
      ],
    }
    expect(() => arbitraryFor({ kind: 'union', name: 'Loop' }, new Map([['Loop', loop]]))).toThrow(/Loop has no finite value/)
  })

  test('a countdown parameter is drawn small, so its recursion stays far below every stack limit', () => {
    const fn: AstFunction = {
      name: 'down',
      params: [{ name: 'n', type: int }],
      result: int,
      recursion: { kind: 'countdown', param: 'n' },
      body: { kind: 'int', value: '0' },
    }
    const values = fc.sample(argumentsFor(fn, new Map()), { numRuns: 300, seed: 5 }).map(([value]) => value as bigint)
    expect(values.every((value) => value >= -3n && value <= 40n)).toBe(true)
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
    const below = brand(cmp('gt', n(), { kind: 'bin', op: 'sub', left: lit('0'), right: lit('5000') }))
    expect(below.every((value) => value > -5000n)).toBe(true)
    expect(below).toContain(-4999n)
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

  test('ints replaces what an int is drawn from, also in a record, an array, a nullable and under a brand', () => {
    const ints = () => fc.constantFrom(500n, 501n)
    const draw = (type: AstType) => fc.sample(arbitraryFor(type, types, { ints }), { numRuns: 100, seed: 1 })
    expect(new Set(draw(int))).toEqual(new Set([500n, 501n]))
    for (const value of draw(named('Limits')) as { autoApprove: bigint; hard: bigint }[]) {
      expect([500n, 501n]).toContain(value.autoApprove)
      expect([500n, 501n]).toContain(value.hard)
    }
    expect(new Set((draw({ kind: 'array', element: int }) as Value[][]).flat())).toEqual(new Set([500n, 501n]))
    expect(new Set(draw({ kind: 'nullable', inner: int }))).toEqual(new Set([null, 500n, 501n]))
    expect(new Set(draw({ kind: 'brand', name: 'Id' }))).toEqual(new Set([500n, 501n]))
  })

  test('a pool is taken on its own or beside ints', () => {
    const pool = createPool()
    const type: AstType = { kind: 'function', params: [int], result: int }
    const [alone] = fc.sample(arbitraryFor(type, types, pool), { numRuns: 1, seed: 1 })
    const [beside] = fc.sample(arbitraryFor(type, types, { pool, ints: () => fc.constant(0n) }), { numRuns: 1, seed: 1 })
    expect(alone).toBeInstanceOf(FunctionRef)
    expect(beside).toEqual(alone)
  })

  test('throws on an unknown type name or a name of another kind', () => {
    expect(() => arbitraryFor(named('Missing'), types)).toThrow(/Missing/)
    expect(() => arbitraryFor({ kind: 'array', element: named('Missing') }, types)).toThrow(/Missing/)
    expect(() => arbitraryFor(named('Shape'), types)).toThrow(/Shape/)
    expect(() => arbitraryFor({ kind: 'union', name: 'Limits' }, types)).toThrow(/Limits/)
    expect(() => arbitraryFor({ kind: 'brand', name: 'Shape' }, types)).toThrow(/Shape/)
    expect(() => arbitraryFor({ kind: 'choice', name: 'Missing' }, types)).toThrow(/Missing/)
    expect(() => arbitraryFor({ kind: 'choice', name: 'Shape' }, types)).toThrow(/Shape/)
    expect(() => arbitraryFor({ kind: 'union', name: 'State' }, types)).toThrow(/State/)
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

const typeVar = (name: string): AstType => ({ kind: 'typeVar', name })
const fnType = (params: readonly AstType[], result: AstType): AstType => ({ kind: 'function', params, result })
const generic = (name: string, params: readonly AstType[], result: AstType = int): AstFunction => ({ ...fn(name, params), typeParams: ['T'], result })
const box = (value: Value): value is { readonly n: bigint } =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  JSON.stringify(Object.keys(value)) === '["n"]' &&
  typeof (value as { n: Value }).n === 'bigint'

describe('function values', () => {
  test('a function-typed value is drawn from the pool candidates of its type, every one of them in time', () => {
    const pool = createPool()
    const type = fnType([named('Request')], int)
    const values = fc.sample(arbitraryFor(type, types, pool), { numRuns: 200, seed: 1 })
    const names = pool.functions().map((entry) => entry.name)
    expect(names.length).toBeGreaterThan(1)
    for (const value of values) expect(value).toBeInstanceOf(FunctionRef)
    expect(new Set(values.map((value) => (value as FunctionRef).fn))).toEqual(new Set(names))
    for (const entry of pool.functions()) {
      expect(entry.params.map((param) => param.type)).toEqual([named('Request')])
      expect(entry.result).toEqual(int)
    }
  })

  test('a function-typed value nested in an array or a record is drawn from the pool too', () => {
    const pool = createPool()
    const holder: AstTypeDecl = { kind: 'record', name: 'Holder', fields: [{ name: 'keep', type: fnType([int], bool) }] }
    const values = fc.sample(arbitraryFor({ kind: 'array', element: named('Holder') }, new Map([['Holder', holder]]), pool), { numRuns: 50, seed: 2 })
    const refs = (values as { readonly keep: Value }[][]).flat().map((entry) => entry.keep)
    expect(refs.length).toBeGreaterThan(0)
    for (const ref of refs) expect(pool.functions().map((entry) => entry.name)).toContain((ref as FunctionRef).fn)
  })

  test('a function-typed value with no pool to draw from, or an uninstantiated type variable, fails instead of drawing', () => {
    expect(() => arbitraryFor(fnType([int], int), types)).toThrow(/pool/)
    expect(() => arbitraryFor(typeVar('T'), types)).toThrow(/T/)
    expect(() => sampleCalls({ ...module, functions: [fn('higher', [fnType([int], int)])] }, { runs: 1, seed: 0 })).toThrow(/pool/)
  })

  test('a generic record is drawn at its type arguments', () => {
    const pair: AstTypeDecl = { kind: 'record', name: 'Pair', typeParams: ['A'], fields: [{ name: 'first', type: typeVar('A') }] }
    const at = new Map([
      ['Pair', pair],
      [BOX_DECL.name, BOX_DECL],
    ])
    const values = fc.sample(arbitraryFor({ kind: 'record', name: 'Pair', args: [BOX] }, at), { numRuns: 50, seed: 3 }) as { readonly first: Value }[]
    for (const value of values) expect(box(value.first)).toBe(true)
    expect(() => arbitraryFor({ kind: 'record', name: 'Pair' }, at)).toThrow(/Pair/)
  })
})

describe('sampleCalls on higher-order and generic functions', () => {
  test('samples a generic function once at int and once at the record { n: bigint }, its function values typed to match', () => {
    const pool = createPool()
    const keep = generic('countIf', [{ kind: 'array', element: typeVar('T') }, fnType([typeVar('T')], bool)])
    const calls = sampleCalls({ ...module, functions: [keep] }, { runs: 30, seed: 4, pool })
    expect(calls).toHaveLength(60)
    const [ints, boxes] = [calls.slice(0, 30), calls.slice(30)]
    for (const call of ints) expect((call.args[0] as Value[]).every((value) => typeof value === 'bigint')).toBe(true)
    for (const call of boxes) expect((call.args[0] as Value[]).every(box)).toBe(true)
    expect(boxes.some((call) => (call.args[0] as Value[]).length > 0)).toBe(true)
    const typeOf = new Map(pool.functions().map((entry) => [entry.name, entry.params.map((param) => param.type)]))
    for (const call of ints) expect(typeOf.get((call.args[1] as FunctionRef).fn)).toEqual([int])
    for (const call of boxes) expect(typeOf.get((call.args[1] as FunctionRef).fn)).toEqual([BOX])
  })

  test('a function returning a function gets one to four argument lists under then, each of the returned type', () => {
    const adder: AstFunction = { ...fn('adder', [int]), result: fnType([int, bool], int) }
    const calls = sampleCalls({ ...module, functions: [adder, fn('plain', [int])] }, { runs: 50, seed: 5, pool: createPool() })
    const applied = calls.filter((call) => call.function === 'adder')
    expect(applied).toHaveLength(50)
    for (const call of applied) {
      const lists = call.then ?? []
      expect(lists.length).toBeGreaterThanOrEqual(1)
      expect(lists.length).toBeLessThanOrEqual(4)
      for (const list of lists) {
        expect(list).toHaveLength(2)
        expect(typeof list[0]).toBe('bigint')
        expect(typeof list[1]).toBe('boolean')
      }
    }
    expect(new Set(applied.map((call) => call.then?.length))).toEqual(new Set([1, 2, 3, 4]))
    for (const call of calls.filter((entry) => entry.function === 'plain')) expect(call).not.toHaveProperty('then')
  })

  test('a function returning a function that returns a function is refused rather than half compared', () => {
    const curried: AstFunction = { ...fn('curried', [int]), result: fnType([int], fnType([int], int)) }
    expect(() => sampleCalls({ ...module, functions: [curried] }, { runs: 1, seed: 0, pool: createPool() })).toThrow(/curried/)
  })

  test.each([
    ['a nullable', (t: AstType): AstType => ({ kind: 'nullable', inner: t })],
    ['an array', (t: AstType): AstType => ({ kind: 'array', element: t })],
    ['a result', (t: AstType): AstType => ({ kind: 'result', value: t, error: int })],
  ])('a function value inside %s result is refused with the function named, since only a top-level one is applied', (_, wrap) => {
    const nested: AstFunction = { ...fn('pick', [bool]), result: wrap(fnType([int], int)) }
    expect(() => sampleCalls({ ...module, functions: [nested] }, { runs: 1, seed: 0, pool: createPool() })).toThrow(
      /pick returns a function value inside its result/,
    )
  })

  test('a function value in a record field of the result is refused too', () => {
    const holder: AstTypeDecl = { kind: 'record', name: 'Holder', fields: [{ name: 'f', type: fnType([int], int) }] }
    const make: AstFunction = { ...fn('make', [int]), result: named('Holder') }
    expect(() => sampleCalls({ ...module, types: [...module.types, holder], functions: [make] }, { runs: 1, seed: 0, pool: createPool() })).toThrow(
      /make returns a function value inside its result/,
    )
  })

  test('skips lifted lambdas, which the JavaScript module does not export, and resolves types from the imports', () => {
    const imported: AstTypeDecl = { kind: 'record', name: 'Line', fields: [{ name: 'qty', type: int }] }
    const lifted: AstFunction = { ...fn('use__lambda1', [int]), lifted: { parent: 'use', captures: [] } }
    const calls: readonly Call[] = sampleCalls(
      {
        ...module,
        imports: [{ source: 'lib.theorem.ts', module: 'Lib', types: [imported], functions: [] }],
        functions: [lifted, fn('use', [named('Line')])],
      },
      { runs: 10, seed: 6 },
    )
    expect(calls.map((call) => call.function)).toEqual(Array.from({ length: 10 }, () => 'use'))
    for (const call of calls) expect(Object.keys(call.args[0] as object)).toEqual(['qty'])
  })
})
