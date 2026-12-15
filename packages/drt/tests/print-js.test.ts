import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { AstExpr, AstModule, AstType } from '@zodac/frontend'
import { afterAll, expect, test } from 'vitest'
import { sampleCalls } from '../src/arbitrary.ts'
import { sampleProgramModule } from '../src/generate.ts'
import { printModule } from '../src/print-js.ts'

const INT: AstType = { kind: 'int' }
const PAIR: AstType = { kind: 'record', name: 'Pair' }

const int = (value: string): AstExpr => ({ kind: 'int', value })
const v = (name: string): AstExpr => ({ kind: 'var', name })
const field = (record: AstExpr, name: string): AstExpr => ({ kind: 'field', record, name })
const cmp = (op: 'lt' | 'le' | 'gt' | 'ge' | 'eq' | 'ne', left: AstExpr, right: AstExpr): AstExpr => ({ kind: 'cmp', op, left, right })
const ite = (cond: AstExpr, then: AstExpr, otherwise: AstExpr): AstExpr => ({ kind: 'if', cond, then, else: otherwise })

const HAND_BUILT: AstModule = {
  version: 3,
  source: 'hand-built',
  types: [
    {
      kind: 'record',
      name: 'Pair',
      fields: [
        { name: 'f0', type: INT },
        { name: 'f1', type: INT },
      ],
    },
  ],
  functions: [
    {
      name: 'shift',
      params: [
        { name: 'x', type: INT },
        { name: 'p', type: PAIR },
      ],
      result: PAIR,
      body: {
        kind: 'let',
        name: 's',
        type: INT,
        value: { kind: 'bin', op: 'add', left: v('x'), right: int('-5') },
        body: ite(
          cmp('lt', v('s'), field(v('p'), 'f0')),
          {
            kind: 'record',
            type: 'Pair',
            fields: [
              { name: 'f0', value: v('s') },
              { name: 'f1', value: field(v('p'), 'f1') },
            ],
          },
          {
            kind: 'record',
            type: 'Pair',
            fields: [
              { name: 'f0', value: { kind: 'bin', op: 'mul', left: v('s'), right: int('2') } },
              { name: 'f1', value: { kind: 'bin', op: 'sub', left: v('s'), right: int('1') } },
            ],
          },
        ),
      },
    },
    {
      name: 'order',
      params: [
        { name: 'a', type: INT },
        { name: 'b', type: INT },
      ],
      result: INT,
      body: ite(
        cmp('le', v('a'), v('b')),
        ite(cmp('ge', v('a'), v('b')), int('0'), int('-1')),
        ite(cmp('eq', v('b'), int('0')), int('2'), ite(cmp('ne', v('b'), int('1')), ite(cmp('gt', v('a'), v('b')), int('3'), int('4')), int('5'))),
      ),
    },
    {
      name: 'total',
      params: [
        { name: 'xs', type: { kind: 'array', element: INT } },
        { name: 'p', type: PAIR },
      ],
      result: INT,
      body: {
        kind: 'fold',
        array: v('xs'),
        init: field({ kind: 'call', fn: 'shift', args: [int('7'), v('p')] }, 'f0'),
        acc: 'acc',
        item: 'item',
        body: { kind: 'bin', op: 'add', left: { kind: 'bin', op: 'mul', left: v('acc'), right: int('2') }, right: v('item') },
      },
    },
  ],
}

const HAND_BUILT_JS = [
  'export function shift(x, p) { return ((s) => ((s < (p).f0) ? ({ f0: s, f1: (p).f1 }) : ({ f0: (s * 2n), f1: (s - 1n) })))((x + (-5n))); }',
  'export function order(a, b) { return ((a <= b) ? ((a >= b) ? 0n : (-1n)) : ((b === 0n) ? 2n : ((b !== 1n) ? ((a > b) ? 3n : 4n) : 5n))); }',
  'export function total(xs, p) { return (xs).reduce((acc, item) => ((acc * 2n) + item), (shift(7n, p)).f0); }',
  '',
].join('\n')

const BOOL: AstType = { kind: 'bool' }
const SHAPE: AstType = { kind: 'union', name: 'Shape' }
const NON_ZERO: AstType = { kind: 'library', name: 'NonZero' }
const OUTCOME: AstType = { kind: 'result', value: INT, error: { kind: 'library', name: 'DivisionByZero' } }
const bool = (value: boolean): AstExpr => ({ kind: 'bool', value })
const tagged = (tag: string, ...fields: { name: string; value: AstExpr }[]): AstExpr => ({
  kind: 'record',
  type: 'Shape',
  fields: [{ name: 'kind', value: { kind: 'str', value: tag } }, ...fields],
})

const PHASE_TWO: AstModule = {
  version: 3,
  source: 'hand-built',
  types: [
    {
      kind: 'union',
      name: 'Shape',
      tag: 'kind',
      variants: [
        {
          fields: [
            { name: 'kind', type: { kind: 'literal', value: 'dot' } },
            { name: 'on', type: BOOL },
          ],
        },
        {
          fields: [
            { name: 'kind', type: { kind: 'literal', value: 'line' } },
            { name: 'size', type: INT },
          ],
        },
        { fields: [{ name: 'kind', type: { kind: 'literal', value: 'none' } }] },
      ],
    },
    {
      kind: 'union',
      name: 'Flag',
      tag: 'set',
      variants: [{ fields: [{ name: 'set', type: { kind: 'literal', value: true } }] }, { fields: [{ name: 'set', type: { kind: 'literal', value: false } }] }],
    },
    {
      kind: 'record',
      name: 'Quotients',
      fields: [
        { name: 'q', type: OUTCOME },
        { name: 'm', type: OUTCOME },
        { name: 'bq', type: INT },
        { name: 'bm', type: INT },
      ],
    },
  ],
  functions: [
    {
      name: 'logic',
      params: [
        { name: 'a', type: BOOL },
        { name: 'x', type: INT },
      ],
      result: BOOL,
      body: {
        kind: 'or',
        left: { kind: 'and', left: v('a'), right: cmp('lt', v('x'), int('0')) },
        right: { kind: 'not', operand: cmp('eq', v('a'), cmp('ne', v('x'), int('0'))) },
      },
    },
    {
      name: 'measure',
      params: [{ name: 's', type: SHAPE }],
      result: INT,
      body: {
        kind: 'match',
        on: 's',
        union: 'Shape',
        arms: [
          { tag: 'line', body: field(v('s'), 'size') },
          { tag: 'dot', body: ite(field(v('s'), 'on'), int('1'), int('0')) },
          { tag: 'none', body: int('-1') },
        ],
        default: null,
      },
    },
    {
      name: 'isLine',
      params: [{ name: 's', type: SHAPE }],
      result: BOOL,
      body: { kind: 'match', on: 's', union: 'Shape', arms: [{ tag: 'line', body: bool(true) }], default: bool(false) },
    },
    {
      name: 'flag',
      params: [{ name: 'f', type: { kind: 'union', name: 'Flag' } }],
      result: INT,
      body: { kind: 'match', on: 'f', union: 'Flag', arms: [{ tag: false, body: int('0') }], default: int('1') },
    },
    {
      name: 'grow',
      params: [
        { name: 'n', type: { kind: 'nullable', inner: INT } },
        { name: 'b', type: BOOL },
      ],
      result: SHAPE,
      body: {
        kind: 'ifNull',
        value: v('n'),
        then: tagged('dot', { name: 'on', value: v('b') }),
        else: tagged('line', { name: 'size', value: { kind: 'coalesce', value: { kind: 'null' }, fallback: v('n') } }),
      },
    },
    {
      name: 'safe',
      params: [
        { name: 'l', type: INT },
        { name: 'r', type: INT },
        { name: 'd', type: NON_ZERO },
      ],
      result: { kind: 'record', name: 'Quotients' },
      body: {
        kind: 'record',
        type: 'Quotients',
        fields: [
          { name: 'q', value: { kind: 'divide', op: 'div', left: v('l'), right: v('r') } },
          { name: 'm', value: { kind: 'divide', op: 'mod', left: v('l'), right: v('r') } },
          { name: 'bq', value: { kind: 'bin', op: 'div', left: v('l'), right: v('d') } },
          { name: 'bm', value: { kind: 'bin', op: 'mod', left: v('l'), right: v('d') } },
        ],
      },
    },
    {
      name: 'settle',
      params: [{ name: 'o', type: OUTCOME }],
      result: OUTCOME,
      body: {
        kind: 'matchResult',
        on: 'o',
        ok: { kind: 'ok', value: { kind: 'bin', op: 'mul', left: field(v('o'), 'value'), right: int('2') } },
        err: { kind: 'err', error: field(v('o'), 'error') },
      },
    },
    {
      name: 'nonZero',
      params: [{ name: 'x', type: INT }],
      result: { kind: 'nullable', inner: NON_ZERO },
      body: ite(cmp('ne', v('x'), int('0')), { kind: 'cast', brand: 'NonZero', value: v('x') }, { kind: 'null' }),
    },
  ],
}

const PHASE_TWO_JS = [
  'export function logic(a, x) { return ((a && (x < 0n)) || (!(a === (x !== 0n)))); }',
  "export function measure(s) { return (s.kind === 'line' ? (s).size : (s.kind === 'dot' ? ((s).on ? 1n : 0n) : (-1n))); }",
  "export function isLine(s) { return (s.kind === 'line' ? true : false); }",
  'export function flag(f) { return (f.set === false ? 0n : 1n); }',
  "export function grow(n, b) { return (n === null ? ({ kind: 'dot', on: b }) : ({ kind: 'line', size: (null ?? n) })); }",
  "export function safe(l, r, d) { return ({ q: (r === 0n ? { ok: false, error: { kind: 'divisionByZero' } } : { ok: true, value: (l / r) }), m: (r === 0n ? { ok: false, error: { kind: 'divisionByZero' } } : { ok: true, value: (l % r) }), bq: (l / d), bm: (l % d) }); }",
  'export function settle(o) { return (o.ok ? ({ ok: true, value: ((o).value * 2n) }) : ({ ok: false, error: (o).error })); }',
  'export function nonZero(x) { return ((x !== 0n) ? x : null); }',
  '',
].join('\n')

const directories: string[] = []

afterAll(async () => {
  await Promise.all(directories.map((directory) => rm(directory, { recursive: true, force: true })))
})

async function load(source: string): Promise<Record<string, unknown>> {
  const directory = await mkdtemp(join(tmpdir(), 'zodac-print-js-'))
  directories.push(directory)
  const file = join(directory, 'module.mjs')
  await writeFile(file, source)
  return (await import(pathToFileURL(file).href)) as Record<string, unknown>
}

function callable(exports: Record<string, unknown>, name: string): (...args: unknown[]) => unknown {
  const fn = exports[name]
  if (typeof fn !== 'function') throw new Error(`${name} is not exported as a function`)
  return fn as (...args: unknown[]) => unknown
}

test('a hand-built module using every construct prints to the exact text', () => {
  expect(printModule(HAND_BUILT)).toBe(HAND_BUILT_JS)
})

test('the printed hand-built module computes what eval computes', async () => {
  const exports = await load(printModule(HAND_BUILT))
  const shift = callable(exports, 'shift')
  const order = callable(exports, 'order')
  const total = callable(exports, 'total')
  expect(shift(3n, { f0: 10n, f1: 4n })).toEqual({ f0: -2n, f1: 4n })
  expect(shift(20n, { f0: 10n, f1: 4n })).toEqual({ f0: 30n, f1: 14n })
  expect([order(1n, 1n), order(1n, 2n), order(3n, 0n), order(3n, 2n), order(3n, 1n)]).toEqual([0n, -1n, 2n, 3n, 5n])
  expect(total([], { f0: 10n, f1: 0n })).toBe(2n)
  expect(total([1n, 2n, 3n], { f0: 10n, f1: 0n })).toBe(27n)
  expect(total([2n ** 70n], { f0: 10n, f1: 0n })).toBe(2n ** 70n + 4n)
})

test('a hand-built module using every boolean, union, nullable, result and division form prints to the exact text', () => {
  expect(printModule(PHASE_TWO)).toBe(PHASE_TWO_JS)
})

test('those printed forms compute what their erased eval expressions compute', async () => {
  const exports = await load(printModule(PHASE_TWO))
  const run = (name: string, ...args: unknown[]) => callable(exports, name)(...args)
  expect([run('logic', true, -1n), run('logic', true, 5n), run('logic', false, 0n), run('logic', false, 3n)]).toEqual([true, false, false, true])
  const line = { kind: 'line', size: 7n }
  const dot = (on: boolean) => ({ kind: 'dot', on })
  const none = { kind: 'none' }
  expect([run('measure', line), run('measure', dot(true)), run('measure', dot(false)), run('measure', none)]).toEqual([7n, 1n, 0n, -1n])
  expect([run('isLine', line), run('isLine', dot(true)), run('isLine', none)]).toEqual([true, false, false])
  expect([run('flag', { set: false }), run('flag', { set: true })]).toEqual([0n, 1n])
  expect(run('grow', null, true)).toEqual(dot(true))
  expect(run('grow', 4n, false)).toEqual({ kind: 'line', size: 4n })
  expect(run('grow', 0n, false)).toEqual({ kind: 'line', size: 0n })
  const fail = { ok: false, error: { kind: 'divisionByZero' } }
  const ok = (value: bigint) => ({ ok: true, value })
  expect(run('safe', -7n, 2n, 2n)).toEqual({ q: ok(-3n), m: ok(-1n), bq: -3n, bm: -1n })
  expect(run('safe', 7n, 0n, -2n)).toEqual({ q: fail, m: fail, bq: -3n, bm: 1n })
  expect(run('safe', -7n, -2n, -1n)).toEqual({ q: ok(3n), m: ok(-1n), bq: 7n, bm: 0n })
  expect(run('safe', 2n ** 70n + 1n, 2n ** 69n, 3n)).toEqual({ q: ok(2n), m: ok(1n), bq: (2n ** 70n + 1n) / 3n, bm: 2n })
  expect(run('settle', ok(5n))).toEqual(ok(10n))
  expect(run('settle', fail)).toEqual(fail)
  expect([run('nonZero', 0n), run('nonZero', -4n)]).toEqual([null, -4n])
})

test('an empty module prints a single newline', () => {
  expect(printModule({ version: 3, source: 'empty', types: [], functions: [] })).toBe('\n')
})

test('malformed literals, names and kinds are rejected rather than printed', () => {
  const withBody = (body: AstExpr, name = 'f'): AstModule => ({
    version: 3,
    source: 'bad',
    types: PHASE_TWO.types,
    functions: [{ name, params: [], result: INT, body }],
  })
  for (const value of ['-0', '1.5', '01', '', '1e3', '0x1']) expect(() => printModule(withBody(int(value))), value).toThrow()
  expect(() => printModule(withBody(int('1'), 'f(); globalThis.x = 1; function g'))).toThrow()
  expect(() => printModule(withBody({ kind: 'record', type: 'R', fields: [{ name: '__proto__', value: int('1') }] }))).toThrow()
  expect(() => printModule(withBody(field(v('r'), 'constructor x')))).toThrow()
  expect(() => printModule(withBody({ kind: 'unknown' } as unknown as AstExpr))).toThrow()
  for (const kind of ['bin', 'cmp', 'divide']) {
    for (const op of ['pow', 'toString']) {
      expect(() => printModule(withBody({ kind, op, left: int('1'), right: int('2') } as unknown as AstExpr))).toThrow()
    }
  }
  expect(() => printModule(withBody({ kind: 'str', value: "a'; x = '" }))).toThrow()
  expect(() => printModule(withBody({ kind: 'str', value: true } as unknown as AstExpr))).toThrow(/string/)
  expect(() => printModule(withBody({ kind: 'bool', value: 'true' } as unknown as AstExpr))).toThrow()
  expect(() => printModule(withBody({ kind: 'cast', brand: 'Non Zero', value: int('1') }))).toThrow()
  const match = (fields: Partial<Extract<AstExpr, { kind: 'match' }>>): AstExpr => ({
    kind: 'match',
    on: 's',
    union: 'Shape',
    arms: [],
    default: null,
    ...fields,
  })
  expect(() => printModule(withBody(match({ union: 'Missing', arms: [{ tag: 'line', body: int('1') }] })))).toThrow(/Missing/)
  expect(() => printModule(withBody(match({ union: 'Quotients', arms: [{ tag: 'line', body: int('1') }] })))).toThrow(/Quotients/)
  expect(() => printModule(withBody(match({})))).toThrow(/arm/)
  expect(() => printModule(withBody(match({ on: 's.x', arms: [{ tag: 'line', body: int('1') }] })))).toThrow()
  expect(() => printModule(withBody(match({ arms: [{ tag: 'a b', body: int('1') }], default: int('0') })))).toThrow()
  expect(() => printModule(withBody(match({ arms: [{ tag: 1 as unknown as string, body: int('1') }], default: int('0') })))).toThrow()
  expect(() => printModule(withBody({ kind: 'matchResult', on: 'o()', ok: int('1'), err: int('0') }))).toThrow()
})

test('a match with only a default prints the default', () => {
  const module: AstModule = {
    ...PHASE_TWO,
    functions: [
      { name: 'f', params: [{ name: 's', type: SHAPE }], result: INT, body: { kind: 'match', on: 's', union: 'Shape', arms: [], default: int('3') } },
    ],
  }
  expect(printModule(module)).toBe('export function f(s) { return 3n; }\n')
})

test('a printed sampled module exports every function, and each returns a value of its result type', async () => {
  const module = sampleProgramModule({ programs: 60, seed: 21 })
  const exports = await load(printModule(module))
  expect(Object.keys(exports).sort()).toEqual(module.functions.map((fn) => fn.name).sort())
  const decls = new Map(module.types.map((decl) => [decl.name, decl]))
  const results = new Map(module.functions.map((fn) => [fn.name, fn.result]))
  const expectFields = (value: unknown, fields: readonly { readonly name: string; readonly type: AstType }[]): void => {
    expect(Object.keys(value as object)).toEqual(fields.map((entry) => entry.name))
    for (const entry of fields) expectOfType((value as Record<string, unknown>)[entry.name], entry.type)
  }
  const expectOfType = (value: unknown, type: AstType): void => {
    switch (type.kind) {
      case 'int':
        return expect(typeof value).toBe('bigint')
      case 'bool':
        return expect(typeof value).toBe('boolean')
      case 'literal':
        return expect(value).toBe(type.value)
      case 'array':
        expect(Array.isArray(value)).toBe(true)
        return (value as unknown[]).forEach((item) => expectOfType(item, type.element))
      case 'nullable':
        return value === null ? undefined : expectOfType(value, type.inner)
      case 'result': {
        const ok = (value as Record<string, unknown>)['ok']
        return expectFields(value, [
          { name: 'ok', type: { kind: 'literal', value: ok === true } },
          ok === true ? { name: 'value', type: type.value } : { name: 'error', type: type.error },
        ])
      }
      case 'library':
        if (type.name === 'NonZero') return expect(value === 0n || typeof value !== 'bigint').toBe(false)
        return expect(value).toEqual({ kind: 'divisionByZero' })
      case 'brand':
        throw new Error('generated programs use no brands')
      case 'record':
      case 'union': {
        const decl = decls.get(type.name)
        if (decl?.kind === 'record') return expectFields(value, decl.fields)
        if (decl?.kind !== 'union') throw new Error(`no union ${type.name}`)
        const variant = decl.variants.find((candidate) =>
          candidate.fields.some(
            (entry) => entry.name === decl.tag && entry.type.kind === 'literal' && entry.type.value === (value as Record<string, unknown>)[decl.tag],
          ),
        )
        if (variant === undefined) throw new Error(`no variant of ${type.name} has the tag of ${String(value)}`)
        return expectFields(value, variant.fields)
      }
    }
  }
  for (const call of sampleCalls(module, { runs: 5, seed: 21 })) {
    const type = results.get(call.function)
    if (type === undefined) throw new Error(`no result type for ${call.function}`)
    expectOfType(callable(exports, call.function)(...call.args), type)
  }
})
