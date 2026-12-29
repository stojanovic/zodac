import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FunctionRef } from '@zodacjs/codec'
import type { AstFunction, AstModule, AstType, AstTypeDecl } from '@zodacjs/frontend'
import { describe, expect, test } from 'vitest'
import { BOX, BOX_DECL, createPool, instantiate, printPool, shapesOf, withPool } from '../src/pool.ts'

const int: AstType = { kind: 'int' }
const bool: AstType = { kind: 'bool' }
const fn = (params: readonly AstType[], result: AstType): Extract<AstType, { kind: 'function' }> => ({ kind: 'function', params, result })
const item: AstType = { kind: 'record', name: 'Item' }

const decls: readonly AstTypeDecl[] = [
  {
    kind: 'record',
    name: 'Item',
    fields: [
      { name: 'qty', type: int },
      { name: 'paid', type: bool },
      { name: 'price', type: int },
    ],
  },
  { kind: 'record', name: 'Pair', typeParams: ['A'], fields: [{ name: 'first', type: { kind: 'typeVar', name: 'A' } }] },
  {
    kind: 'union',
    name: 'Shape',
    tag: 'kind',
    variants: [
      {
        fields: [
          { name: 'kind', type: { kind: 'literal', value: 'circle' } },
          { name: 'r', type: int },
        ],
      },
      { fields: [{ name: 'kind', type: { kind: 'literal', value: 'dot' } }] },
    ],
  },
  { kind: 'brand', name: 'Id', base: int, check: null },
  { kind: 'brand', name: 'TicketId', base: { kind: 'text' }, check: null },
  { kind: 'choice', name: 'State', values: ['it\'s "new"', 'open'] },
  BOX_DECL,
]
const text: AstType = { kind: 'text' }
const state: AstType = { kind: 'choice', name: 'State' }
const types = new Map(decls.map((decl) => [decl.name, decl]))

type Printed = Readonly<Record<string, (...args: unknown[]) => unknown>>

async function load(functions: readonly AstFunction[]): Promise<Printed> {
  const file = join(mkdtempSync(join(tmpdir(), 'zodac-pool-')), 'pool.mjs')
  writeFileSync(file, printPool(functions))
  const loaded: { readonly pool: Printed } = await import(pathToFileURL(file).href)
  return loaded.pool
}

const bodies = (type: Extract<AstType, { kind: 'function' }>): readonly unknown[] => {
  const pool = createPool()
  pool.candidates(type, types)
  return pool.functions().map((entry) => entry.body)
}

describe('createPool', () => {
  test('adopt adds a saved function under the next pool name, after the candidates made before it', () => {
    const pool = createPool()
    const made = pool.candidates(fn([int], int), types).length
    const saved: AstFunction = { name: 'pool__9', params: [{ name: 'x0', type: int }], result: int, body: { kind: 'var', name: 'x0' } }
    expect(pool.adopt(saved)).toBe(`pool__${made}`)
    expect(pool.functions().at(-1)).toEqual({ ...saved, name: `pool__${made}` })
  })

  test('an int to int type gets a constant, offsets and factors of its parameter, named pool__<N> from 0', () => {
    const pool = createPool()
    const refs = pool.candidates(fn([int], int), types)
    const made = pool.functions()
    expect(refs.map((ref) => ref.fn)).toEqual(made.map((entry) => entry.name))
    expect(made.map((entry) => entry.name)).toEqual(made.map((_, k) => `pool__${k}`))
    expect(refs.every((ref) => ref instanceof FunctionRef)).toBe(true)
    expect(made.map((entry) => entry.body.kind)).toEqual(['int', 'bin', 'bin', 'bin', 'bin'])
    for (const entry of made) {
      expect(entry.params).toEqual([{ name: 'x0', type: int }])
      expect(entry.result).toEqual(int)
      expect(entry).not.toHaveProperty('lifted')
    }
  })

  test('an int to bool type gets both constants and thresholds; a record to int type gets a read of each int field', () => {
    expect(bodies(fn([int], bool)).map((body) => (body as { kind: string }).kind)).toEqual(['bool', 'bool', 'cmp', 'cmp'])
    expect(bodies(fn([item], int))).toEqual([
      { kind: 'int', value: '0' },
      { kind: 'field', record: { kind: 'var', name: 'x0' }, name: 'qty' },
      { kind: 'field', record: { kind: 'var', name: 'x0' }, name: 'price' },
    ])
    expect(bodies(fn([BOX], int))).toEqual([
      { kind: 'int', value: '0' },
      { kind: 'field', record: { kind: 'var', name: 'x0' }, name: 'n' },
    ])
  })

  test('each int parameter of a two-parameter type gets its own candidates', () => {
    const vars = bodies(fn([int, bool, int], int)).flatMap((body) => {
      const entry = body as { kind: string; left?: { name?: string } }
      return entry.kind === 'bin' ? [entry.left?.name] : []
    })
    expect(new Set(vars)).toEqual(new Set(['x0', 'x2']))
  })

  test('a constant of every printable kind, in the shape the AST writes', () => {
    const constant = (result: AstType) => bodies(fn([bool], result))[0]
    expect(constant(item)).toEqual({
      kind: 'record',
      type: 'Item',
      fields: [
        { name: 'qty', value: { kind: 'int', value: '0' } },
        { name: 'paid', value: { kind: 'bool', value: false } },
        { name: 'price', value: { kind: 'int', value: '0' } },
      ],
    })
    expect(constant({ kind: 'union', name: 'Shape' })).toEqual({
      kind: 'record',
      type: 'Shape',
      fields: [
        { name: 'kind', value: { kind: 'str', value: 'circle' } },
        { name: 'r', value: { kind: 'int', value: '0' } },
      ],
    })
    expect(constant({ kind: 'record', name: 'Pair', args: [bool] })).toEqual({
      kind: 'record',
      type: 'Pair',
      fields: [{ name: 'first', value: { kind: 'bool', value: false } }],
    })
    expect(constant({ kind: 'nullable', inner: int })).toEqual({ kind: 'null' })
    expect(constant({ kind: 'library', name: 'NonZero' })).toEqual({ kind: 'cast', brand: 'NonZero', value: { kind: 'int', value: '1' } })
    expect(constant({ kind: 'brand', name: 'Id' })).toEqual({ kind: 'cast', brand: 'Id', value: { kind: 'int', value: '0' } })
    expect(constant({ kind: 'orderedMap', value: int })).toEqual({ kind: 'emptyMap', value: int })
    expect(constant({ kind: 'result', value: int, error: { kind: 'library', name: 'DivisionByZero' } })).toEqual({
      kind: 'ok',
      value: { kind: 'int', value: '0' },
    })
  })

  test('a type that returns an id gets the empty text, and one that returns a choice its first value', () => {
    expect(bodies(fn([text], text))).toEqual([{ kind: 'str', value: '' }])
    expect(bodies(fn([text], { kind: 'brand', name: 'TicketId' }))).toEqual([{ kind: 'cast', brand: 'TicketId', value: { kind: 'str', value: '' } }])
    expect(bodies(fn([state], state))).toEqual([{ kind: 'str', value: 'it\'s "new"' }])
    expect(() => createPool().candidates(fn([int], { kind: 'choice', name: 'Shape' }), types)).toThrow(/no pool function/)
    expect(() => createPool().candidates(fn([int], { kind: 'choice', name: 'Missing' }), types)).toThrow(/no pool function/)
  })

  test('the same type twice gives the same candidates and makes no new functions', () => {
    const pool = createPool()
    const first = pool.candidates(fn([int], int), types)
    const count = pool.functions().length
    expect(pool.candidates(fn([int], int), types)).toBe(first)
    pool.candidates(fn([item], int), types)
    expect(pool.functions().length).toBe(count + 3)
    expect(new Set(pool.functions().map((entry) => entry.name)).size).toBe(count + 3)
  })

  test('a type no candidate has fails instead of drawing nothing', () => {
    expect(() => createPool().candidates(fn([int], { kind: 'array', element: int }), types)).toThrow(/no pool function/)
    expect(() => createPool().candidates(fn([int], { kind: 'typeVar', name: 'T' }), types)).toThrow(/no pool function/)
  })
})

describe('printPool', () => {
  test('each printed function computes what its AST body says, and carries its pool name', async () => {
    const pool = createPool()
    pool.candidates(fn([int], int), types)
    pool.candidates(fn([int], bool), types)
    pool.candidates(fn([item], int), types)
    const made = pool.functions()
    const printed = await load(made)
    expect(Object.keys(printed)).toEqual(made.map((entry) => entry.name))
    for (const entry of made) expect((printed[entry.name] as unknown as { zodacName: string }).zodacName).toBe(entry.name)
    const run = (name: string, ...args: unknown[]) => (printed[name] as (...xs: unknown[]) => unknown)(...args)
    // pool__0..4: 0, x + 1, x + -3, x * 2, x * -1; pool__5..8: false, true, x > 0, x > 1; pool__9..11: 0, x.qty, x.price.
    expect([-5n, 0n, 7n].map((x) => made.slice(0, 5).map((entry) => run(entry.name, x)))).toEqual([
      [0n, -4n, -8n, -10n, 5n],
      [0n, 1n, -3n, 0n, 0n],
      [0n, 8n, 4n, 14n, -7n],
    ])
    expect([0n, 1n, 2n].map((x) => made.slice(5, 9).map((entry) => run(entry.name, x)))).toEqual([
      [false, true, false, false],
      [false, true, true, false],
      [false, true, true, true],
    ])
    expect(made.slice(9).map((entry) => run(entry.name, { qty: 3n, paid: true, price: 2n ** 70n }))).toEqual([0n, 3n, 2n ** 70n])
  })

  test('a printed function that returns an id or a choice returns that text', async () => {
    const pool = createPool()
    pool.candidates(fn([text], text), types)
    pool.candidates(fn([int], state), types)
    const printed = await load(pool.functions())
    expect(printed['pool__0']?.('id0')).toBe('')
    expect(printed['pool__1']?.(1n)).toBe('it\'s "new"')
  })

  test('an empty pool prints an empty table, and a name outside the pool is refused', async () => {
    expect(await load([])).toEqual({})
    expect(() => printPool([{ name: 'double', params: [], result: int, body: { kind: 'int', value: '0' } }])).toThrow(/double/)
  })
})

describe('withPool', () => {
  const module: AstModule = {
    version: 6,
    source: 'm.theorem.ts',
    types: [decls[0] as AstTypeDecl],
    functions: [{ name: 'f', params: [], result: int, body: { kind: 'int', value: '1' } }],
  }

  test('appends the box type and the pool functions after the module own declarations', () => {
    const pool = createPool()
    pool.candidates(fn([int], int), types)
    const extended = withPool(module, pool.functions())
    expect(extended.types).toEqual([...module.types, BOX_DECL])
    expect(extended.functions).toEqual([...module.functions, ...pool.functions()])
    expect(extended.source).toBe(module.source)
  })

  test('refuses a module or an import that already declares a pool name', () => {
    const pool = createPool()
    pool.candidates(fn([int], int), types)
    const clash: AstModule = { ...module, functions: [{ ...(module.functions[0] as AstFunction), name: 'pool__0' }] }
    expect(() => withPool(clash, pool.functions())).toThrow(/pool__0/)
    const boxed: AstModule = { ...module, imports: [{ source: 'l.theorem.ts', module: 'L', types: [BOX_DECL], functions: [] }] }
    expect(() => withPool(boxed, [])).toThrow(/pool__Box/)
  })
})

describe('instantiate and shapesOf', () => {
  test('put type arguments in for type variables at any depth', () => {
    const t: AstType = { kind: 'typeVar', name: 'T' }
    const nested: AstType = {
      kind: 'function',
      params: [
        { kind: 'array', element: t },
        { kind: 'record', name: 'Pair', args: [{ kind: 'nullable', inner: t }] },
      ],
      result: { kind: 'result', value: { kind: 'orderedMap', value: t }, error: { kind: 'uncons', element: t } },
    }
    expect(instantiate(nested, new Map([['T', int]]))).toEqual({
      kind: 'function',
      params: [
        { kind: 'array', element: int },
        { kind: 'record', name: 'Pair', args: [{ kind: 'nullable', inner: int }] },
      ],
      result: { kind: 'result', value: { kind: 'orderedMap', value: int }, error: { kind: 'uncons', element: int } },
    })
    expect(() => instantiate(t, new Map())).toThrow(/T/)
  })

  test('resolve a generic record at its arguments and refuse a wrong argument count or kind', () => {
    expect(shapesOf({ kind: 'record', name: 'Pair', args: [BOX] }, types)).toEqual([[{ name: 'first', type: BOX }]])
    expect(() => shapesOf({ kind: 'record', name: 'Pair' }, types)).toThrow(/Pair/)
    expect(() => shapesOf({ kind: 'record', name: 'Item', args: [int] }, types)).toThrow(/Item/)
    expect(() => shapesOf({ kind: 'union', name: 'Item' }, types)).toThrow(/Item/)
    expect(() => shapesOf({ kind: 'record', name: 'Id' }, types)).toThrow(/Id/)
    expect(() => shapesOf({ kind: 'union', name: 'State' }, types)).toThrow(/State is a choice/)
    expect(() => shapesOf({ kind: 'record', name: 'Missing' }, types)).toThrow(/Missing/)
  })
})
