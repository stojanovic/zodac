import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { FunctionRef } from '@zodacjs/codec'
import type { AstExpr, AstModule, AstType } from '@zodacjs/frontend'
import { afterAll, expect, test } from 'vitest'
import { sampleCalls } from '../src/arbitrary.ts'
import { sampleProgramModule } from '../src/generate.ts'
import { createPool, printPool } from '../src/pool.ts'
import { printModule } from '../src/print-js.ts'

const INT: AstType = { kind: 'int' }
const PAIR: AstType = { kind: 'record', name: 'Pair' }

const int = (value: string): AstExpr => ({ kind: 'int', value })
const v = (name: string): AstExpr => ({ kind: 'var', name })
const field = (record: AstExpr, name: string): AstExpr => ({ kind: 'field', record, name })
const cmp = (op: 'lt' | 'le' | 'gt' | 'ge' | 'eq' | 'ne', left: AstExpr, right: AstExpr): AstExpr => ({ kind: 'cmp', op, left, right })
const ite = (cond: AstExpr, then: AstExpr, otherwise: AstExpr): AstExpr => ({ kind: 'if', cond, then, else: otherwise })

const HAND_BUILT: AstModule = {
  version: 6,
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
  version: 6,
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
  'export function measure(s) { return (s.kind === "line" ? (s).size : (s.kind === "dot" ? ((s).on ? 1n : 0n) : (-1n))); }',
  'export function isLine(s) { return (s.kind === "line" ? true : false); }',
  'export function flag(f) { return (f.set === false ? 0n : 1n); }',
  'export function grow(n, b) { return (n === null ? ({ kind: "dot", on: b }) : ({ kind: "line", size: (null ?? n) })); }',
  "export function safe(l, r, d) { return ({ q: (r === 0n ? { ok: false, error: { kind: 'divisionByZero' } } : { ok: true, value: (l / r) }), m: (r === 0n ? { ok: false, error: { kind: 'divisionByZero' } } : { ok: true, value: (l % r) }), bq: (l / d), bm: (l % d) }); }",
  'export function settle(o) { return (o.ok ? ({ ok: true, value: ((o).value * 2n) }) : ({ ok: false, error: (o).error })); }',
  'export function nonZero(x) { return ((x !== 0n) ? x : null); }',
  '',
].join('\n')

const INTS: AstType = { kind: 'array', element: INT }
const ITEM: AstType = { kind: 'record', name: 'Item' }
const INT_MAP: AstType = { kind: 'orderedMap', value: INT }
const fn = (name: string, params: readonly [string, AstType][], typed: { readonly result: AstType; readonly body: AstExpr }) => ({
  name,
  params: params.map(([param, type]) => ({ name: param, type })),
  ...typed,
})

const PHASE_THREE: AstModule = {
  version: 6,
  source: 'hand-built',
  types: [
    {
      kind: 'record',
      name: 'Item',
      fields: [
        { name: 'id', type: INT },
        { name: 'n', type: INT },
      ],
    },
  ],
  functions: [
    fn('doubled', [['xs', INTS]], {
      result: INTS,
      body: { kind: 'map', array: v('xs'), item: 'x', body: { kind: 'bin', op: 'mul', left: v('x'), right: int('2') } },
    }),
    fn('positives', [['xs', INTS]], { result: INTS, body: { kind: 'filter', array: v('xs'), item: 'x', body: cmp('gt', v('x'), int('0')) } }),
    fn(
      'joined',
      [
        ['xs', INTS],
        ['ys', INTS],
      ],
      { result: INTS, body: { kind: 'concat', left: v('xs'), right: v('ys') } },
    ),
    fn('count', [['xs', INTS]], { result: INT, body: { kind: 'length', array: v('xs') } }),
    fn(
      'at',
      [
        ['xs', INTS],
        ['i', INT],
      ],
      { result: { kind: 'nullable', inner: INT }, body: { kind: 'elementAt', array: v('xs'), index: v('i') } },
    ),
    fn(
      'part',
      [
        ['xs', INTS],
        ['s', INT],
        ['e', INT],
      ],
      { result: INTS, body: { kind: 'slice', array: v('xs'), start: v('s'), end: v('e') } },
    ),
    fn(
      'span',
      [
        ['s', INT],
        ['e', INT],
      ],
      { result: INTS, body: { kind: 'range', start: v('s'), end: v('e') } },
    ),
    fn('ordered', [['rs', { kind: 'array', element: ITEM }]], {
      result: { kind: 'array', element: ITEM },
      body: { kind: 'sortBy', array: v('rs'), item: 'r', key: field(v('r'), 'id') },
    }),
    fn(
      'same',
      [
        ['a', ITEM],
        ['b', ITEM],
      ],
      { result: BOOL, body: { kind: 'equals', type: ITEM, left: v('a'), right: v('b') } },
    ),
    fn(
      'sameLists',
      [
        ['a', { kind: 'array', element: INTS }],
        ['b', { kind: 'array', element: INTS }],
      ],
      { result: BOOL, body: { kind: 'equals', type: { kind: 'array', element: INTS }, left: v('a'), right: v('b') } },
    ),
    fn('fresh', [], { result: INT_MAP, body: { kind: 'emptyMap', value: INT } }),
    fn(
      'lookup',
      [
        ['m', INT_MAP],
        ['k', INT],
      ],
      { result: { kind: 'nullable', inner: INT }, body: { kind: 'get', map: v('m'), key: v('k') } },
    ),
    fn(
      'put',
      [
        ['m', INT_MAP],
        ['k', INT],
        ['v', INT],
      ],
      { result: INT_MAP, body: { kind: 'set', map: v('m'), key: v('k'), value: v('v') } },
    ),
    fn(
      'drop',
      [
        ['m', INT_MAP],
        ['k', INT],
      ],
      { result: INT_MAP, body: { kind: 'remove', map: v('m'), key: v('k') } },
    ),
    fn('entryCount', [['m', INT_MAP]], { result: INT, body: { kind: 'size', map: v('m') } }),
    fn('keys', [['m', INT_MAP]], { result: INTS, body: { kind: 'map', array: { kind: 'entries', map: v('m') }, item: 'e', body: field(v('e'), 'key') } }),
  ],
}

const STDLIB = JSON.stringify(import.meta.resolve('@zodacjs/stdlib'))

const PHASE_THREE_JS = [
  `import { elementAt, equals, get, range, remove, set, slice, sortBy } from ${STDLIB};`,
  'export function doubled(xs) { return (xs).map((x) => (x * 2n)); }',
  'export function positives(xs) { return (xs).filter((x) => (x > 0n)); }',
  'export function joined(xs, ys) { return (xs).concat(ys); }',
  'export function count(xs) { return BigInt((xs).length); }',
  'export function at(xs, i) { return elementAt(xs, i); }',
  'export function part(xs, s, e) { return slice(xs, s, e); }',
  'export function span(s, e) { return range(s, e); }',
  'export function ordered(rs) { return sortBy(rs, (r) => (r).id); }',
  'export function same(a, b) { return equals(a, b); }',
  'export function sameLists(a, b) { return equals(a, b); }',
  'export function fresh() { return []; }',
  'export function lookup(m, k) { return get(m, k); }',
  'export function put(m, k, v) { return set(m, k, v); }',
  'export function drop(m, k) { return remove(m, k); }',
  'export function entryCount(m) { return BigInt((m).length); }',
  'export function keys(m) { return (m).map((e) => (e).key); }',
  '',
].join('\n')

const INT_TO_INT: AstType = { kind: 'function', params: [INT], result: INT }
const bin = (op: 'add' | 'min' | 'max', left: AstExpr, right: AstExpr): AstExpr => ({ kind: 'bin', op, left, right })

const PHASE_FOUR: AstModule = {
  version: 6,
  source: 'hand-built',
  types: PHASE_THREE.types,
  functions: [
    fn('inc', [['x', INT]], { result: INT, body: bin('add', v('x'), int('1')) }),
    fn(
      'twice',
      [
        ['f', INT_TO_INT],
        ['x', INT],
      ],
      { result: INT, body: { kind: 'apply', fn: v('f'), args: [{ kind: 'apply', fn: v('f'), args: [v('x')] }] } },
    ),
    fn('useTwice', [['x', INT]], { result: INT, body: { kind: 'call', fn: 'twice', args: [{ kind: 'closure', fn: 'inc', captures: [] }, v('x')] } }),
    fn(
      'plus',
      [
        ['k', INT],
        ['x', INT],
      ],
      { result: INT, body: bin('add', v('k'), v('x')) },
    ),
    fn(
      'plusK',
      [
        ['k', INT],
        ['x', INT],
      ],
      { result: INT, body: { kind: 'apply', fn: { kind: 'closure', fn: 'plus', captures: ['k'] }, args: [v('x')] } },
    ),
    fn('none', [], { result: INTS, body: { kind: 'array', items: [] } }),
    fn(
      'both',
      [
        ['x', INT],
        ['y', INT],
      ],
      { result: INTS, body: { kind: 'array', items: [v('x'), v('y')] } },
    ),
    fn(
      'append',
      [
        ['xs', INTS],
        ['x', INT],
      ],
      { result: INTS, body: { kind: 'concat', left: v('xs'), right: { kind: 'array', items: [v('x')] } } },
    ),
    fn('bump', [['p', ITEM]], {
      result: ITEM,
      body: { kind: 'update', record: { kind: 'var', name: 'p' }, type: 'Item', fields: [{ name: 'n', value: bin('add', field(v('p'), 'n'), int('1')) }] },
    }),
    fn('first', [['xs', INTS]], {
      result: INT,
      body: {
        kind: 'let',
        name: 'next',
        type: { kind: 'nullable', inner: { kind: 'uncons', element: INT } },
        value: { kind: 'uncons', array: v('xs') },
        body: {
          kind: 'ifNull',
          value: v('next'),
          then: int('-1'),
          else: bin('add', field(v('next'), 'head'), { kind: 'length', array: field(v('next'), 'tail') }),
        },
      },
    }),
    fn('allPositive', [['xs', INTS]], { result: BOOL, body: { kind: 'every', array: v('xs'), item: 'x', body: cmp('gt', v('x'), int('0')) } }),
    fn('anyPositive', [['xs', INTS]], { result: BOOL, body: { kind: 'some', array: v('xs'), item: 'x', body: cmp('gt', v('x'), int('0')) } }),
    fn(
      'low',
      [
        ['a', INT],
        ['b', INT],
      ],
      { result: INT, body: bin('min', v('a'), v('b')) },
    ),
    fn(
      'high',
      [
        ['a', INT],
        ['b', INT],
      ],
      { result: INT, body: bin('max', v('a'), v('b')) },
    ),
  ],
}

const PHASE_FOUR_JS = [
  `import { max, min, uncons } from ${STDLIB};`,
  'export function inc(x) { return (x + 1n); }',
  'export function twice(f, x) { return f(f(x)); }',
  'export function useTwice(x) { return twice(inc, x); }',
  'export function plus(k, x) { return (k + x); }',
  'export function plusK(k, x) { return plus.bind(null, k)(x); }',
  'export function none() { return []; }',
  'export function both(x, y) { return [x, y]; }',
  'export function append(xs, x) { return (xs).concat([x]); }',
  'export function bump(p) { return ({ ...p, n: ((p).n + 1n) }); }',
  'export function first(xs) { return ((next) => (next === null ? (-1n) : ((next).head + BigInt(((next).tail).length))))(uncons(xs)); }',
  'export function allPositive(xs) { return (xs).every((x) => (x > 0n)); }',
  'export function anyPositive(xs) { return (xs).some((x) => (x > 0n)); }',
  'export function low(a, b) { return min(a, b); }',
  'export function high(a, b) { return max(a, b); }',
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

test('a hand-built module using every collection and ordered-map form prints to the exact text', () => {
  expect(printModule(PHASE_THREE)).toBe(PHASE_THREE_JS)
})

test('the printed collection forms compute what eval computes: clamped bounds, no negative-from-end, stable sort, key-sorted maps', async () => {
  const exports = await load(printModule(PHASE_THREE))
  const run = (name: string, ...args: unknown[]) => callable(exports, name)(...args)
  const big = 2n ** 70n
  expect(run('doubled', [1n, -2n, big])).toEqual([2n, -4n, 2n * big])
  expect(run('doubled', [])).toEqual([])
  expect(run('positives', [3n, -1n, 0n, 5n])).toEqual([3n, 5n])
  expect(run('joined', [1n], [2n, 3n])).toEqual([1n, 2n, 3n])
  expect(run('joined', [], [])).toEqual([])
  expect([run('count', []), run('count', [1n, 2n, 3n])]).toEqual([0n, 3n])
  const xs = [10n, 20n, 30n]
  expect([-1n, 0n, 2n, 3n, big, -big].map((i) => run('at', xs, i))).toEqual([null, 10n, 30n, null, null, null])
  expect(run('at', [], 0n)).toBe(null)
  const four = [1n, 2n, 3n, 4n]
  const parts: [bigint, bigint, bigint[]][] = [
    [-1n, 2n, [1n, 2n]],
    [1n, 3n, [2n, 3n]],
    [3n, 1n, []],
    [2n, 2n, []],
    [2n, 100n, [3n, 4n]],
    [-5n, -1n, []],
    [big, 2n * big, []],
    [-big, big, four],
    [0n, 4n, four],
  ]
  for (const [s, e, expected] of parts) expect(run('part', four, s, e), `${s}..${e}`).toEqual(expected)
  expect(run('span', 3n, 3n)).toEqual([])
  expect(run('span', -2n, 1n)).toEqual([-2n, -1n, 0n])
  expect(run('span', 5n, 2n)).toEqual([])
  expect(run('span', big, big + 2n)).toEqual([big, big + 1n])
  const item = (id: bigint, n: bigint) => ({ id, n })
  expect(run('ordered', [item(2n, 0n), item(1n, 1n), item(2n, 2n), item(-big, 3n), item(1n, 4n)])).toEqual([
    item(-big, 3n),
    item(1n, 1n),
    item(1n, 4n),
    item(2n, 0n),
    item(2n, 2n),
  ])
  expect(run('ordered', [])).toEqual([])
  expect(run('same', item(1n, 2n), { n: 2n, id: 1n })).toBe(true)
  expect(run('same', item(1n, 2n), item(1n, 3n))).toBe(false)
  expect(run('same', item(big, 0n), item(big, 0n))).toBe(true)
  expect(run('sameLists', [[1n], [2n, 3n]], [[1n], [2n, 3n]])).toBe(true)
  expect(run('sameLists', [[1n], [2n, 3n]], [[1n], [2n]])).toBe(false)
  expect(run('sameLists', [], [[]])).toBe(false)
  expect(run('sameLists', [], [])).toBe(true)
  expect(run('fresh')).toEqual([])
  const entry = (key: bigint, value: bigint) => ({ key, value })
  const m = [entry(1n, 10n), entry(3n, 30n)]
  expect([run('lookup', m, 3n), run('lookup', m, 1n), run('lookup', m, 2n), run('lookup', [], 0n)]).toEqual([30n, 10n, null, null])
  expect(run('put', m, 2n, 20n)).toEqual([entry(1n, 10n), entry(2n, 20n), entry(3n, 30n)])
  expect(run('put', m, 3n, 33n)).toEqual([entry(1n, 10n), entry(3n, 33n)])
  expect(run('put', m, 0n, 0n)).toEqual([entry(0n, 0n), ...m])
  expect(run('put', m, big, 9n)).toEqual([...m, entry(big, 9n)])
  expect(run('put', [], 5n, 1n)).toEqual([entry(5n, 1n)])
  expect(m).toEqual([entry(1n, 10n), entry(3n, 30n)])
  expect(run('drop', m, 1n)).toEqual([entry(3n, 30n)])
  expect(run('drop', m, 2n)).toEqual(m)
  expect([run('entryCount', m), run('entryCount', [])]).toEqual([2n, 0n])
  expect(run('keys', m)).toEqual([1n, 3n])
})

test('a hand-built module using every function-value, literal, update, uncons, quantifier and min/max form prints to the exact text', () => {
  expect(printModule(PHASE_FOUR)).toBe(PHASE_FOUR_JS)
})

test('those printed forms compute what their erased eval expressions compute', async () => {
  const exports = await load(printModule(PHASE_FOUR))
  const run = (name: string, ...args: unknown[]) => callable(exports, name)(...args)
  const big = 2n ** 70n
  expect([run('useTwice', 3n), run('useTwice', -1n), run('useTwice', big)]).toEqual([5n, 1n, big + 2n])
  expect(run('twice', (x: bigint) => x * 3n, 2n)).toBe(18n)
  expect([run('plusK', 4n, -9n), run('plusK', big, big)]).toEqual([-5n, 2n * big])
  expect(run('none')).toEqual([])
  expect(run('both', 1n, -2n)).toEqual([1n, -2n])
  const xs = [1n, 2n]
  expect(run('append', xs, 3n)).toEqual([1n, 2n, 3n])
  expect(run('append', [], 0n)).toEqual([0n])
  expect(xs).toEqual([1n, 2n])
  const item = { id: 1n, n: 2n }
  const bumped = run('bump', item)
  expect(bumped).toEqual({ id: 1n, n: 3n })
  expect(Object.keys(bumped as object)).toEqual(['id', 'n'])
  expect(item).toEqual({ id: 1n, n: 2n })
  expect([run('first', []), run('first', [7n]), run('first', [-7n, 0n, 0n]), run('first', [big])]).toEqual([-1n, 7n, -5n, big])
  expect([run('allPositive', []), run('allPositive', [1n, big]), run('allPositive', [1n, 0n])]).toEqual([true, true, false])
  expect([run('anyPositive', []), run('anyPositive', [-1n, 0n]), run('anyPositive', [-1n, 1n])]).toEqual([false, false, true])
  expect([run('low', 1n, 2n), run('low', -big, 0n), run('low', 3n, 3n)]).toEqual([1n, -big, 3n])
  expect([run('high', 1n, 2n), run('high', -big, 0n), run('high', -3n, -3n)]).toEqual([2n, 0n, -3n])
})

const TEXT: AstType = { kind: 'text' }
const STATE: AstType = { kind: 'choice', name: 'State' }
const AWKWARD = 'it\'s "a" \\ b\nc\r\u2028${d}`🙂'
const str = (value: string): AstExpr => ({ kind: 'str', value })

const TEXTS: AstModule = {
  version: 6,
  source: 'hand-built',
  types: [
    { kind: 'choice', name: 'State', values: ['open', 'in-progress', AWKWARD] },
    {
      kind: 'union',
      name: 'Step',
      tag: 'kind',
      variants: [
        { fields: [{ name: 'kind', type: { kind: 'literal', value: 'not started' } }] },
        { fields: [{ name: 'kind', type: { kind: 'literal', value: AWKWARD } }] },
      ],
    },
  ],
  functions: [
    fn(
      'sameId',
      [
        ['a', TEXT],
        ['b', TEXT],
      ],
      { result: BOOL, body: cmp('eq', v('a'), v('b')) },
    ),
    fn('awkward', [], { result: TEXT, body: str(AWKWARD) }),
    fn('empty', [], { result: TEXT, body: str('') }),
    fn('typed', [], { result: STATE, body: { kind: 'str', value: 'in-progress', type: 'State' } }),
    fn('started', [['c', STATE]], {
      result: BOOL,
      body: { kind: 'match', on: 'c', union: 'State', arms: [{ tag: 'in-progress', body: bool(true) }], default: bool(false) },
    }),
    fn('rank', [['c', STATE]], {
      result: INT,
      body: {
        kind: 'match',
        on: 'c',
        union: 'State',
        arms: [
          { tag: AWKWARD, body: int('2') },
          { tag: 'open', body: int('0') },
          { tag: 'in-progress', body: int('1') },
        ],
        default: null,
      },
    }),
    fn('stepRank', [['s', { kind: 'union', name: 'Step' }]], {
      result: INT,
      body: { kind: 'match', on: 's', union: 'Step', arms: [{ tag: AWKWARD, body: int('1') }], default: int('0') },
    }),
  ],
}

test('a match on a choice prints a comparison of the variable itself, and text prints as a JSON string', () => {
  const lines = printModule(TEXTS).split('\n')
  expect(lines).toContain('export function started(c) { return (c === "in-progress" ? true : false); }')
  expect(lines).toContain(`export function rank(c) { return (c === ${JSON.stringify(AWKWARD)} ? 2n : (c === "open" ? 0n : 1n)); }`)
  expect(lines).toContain(`export function awkward() { return ${JSON.stringify(AWKWARD)}; }`)
  expect(lines).toContain('export function typed() { return "in-progress"; }')
})

test('printed text, evaluated in Node, is the same text, and comparisons and matches on it take the right branch', async () => {
  const exports = await load(printModule(TEXTS))
  const run = (name: string, ...args: unknown[]) => callable(exports, name)(...args)
  expect([run('sameId', 'id0', 'id0'), run('sameId', 'id0', 'id1'), run('sameId', '', ''), run('sameId', 'é', 'e\u0301')]).toEqual([true, false, true, false])
  expect([run('awkward'), run('empty'), run('typed')]).toEqual([AWKWARD, '', 'in-progress'])
  expect([run('started', 'in-progress'), run('started', 'open'), run('started', AWKWARD)]).toEqual([true, false, false])
  expect([run('rank', 'open'), run('rank', 'in-progress'), run('rank', AWKWARD)]).toEqual([0n, 1n, 2n])
  expect([run('stepRank', { kind: AWKWARD }), run('stepRank', { kind: 'not started' })]).toEqual([1n, 0n])
})

test('the import line names exactly the standard-library functions a module calls', () => {
  const module: AstModule = {
    ...PHASE_THREE,
    functions: PHASE_THREE.functions.filter((entry) => ['at', 'lookup', 'count', 'fresh'].includes(entry.name)),
  }
  expect(printModule(module).split('\n')[0]).toBe(`import { elementAt, get } from ${STDLIB};`)
})

test('a name that would shadow a global or an import the printed forms call is rejected', () => {
  for (const reserved of ['BigInt', 'elementAt', 'equals', 'get', 'max', 'min', 'range', 'remove', 'set', 'slice', 'sortBy', 'uncons']) {
    expect(() => printModule({ ...PHASE_THREE, functions: [fn(reserved, [], { result: INT, body: int('0') })] }), reserved).toThrow()
    expect(() =>
      printModule({
        ...PHASE_THREE,
        functions: [fn('f', [['xs', INTS]], { result: INTS, body: { kind: 'map', array: v('xs'), item: reserved, body: int('0') } })],
      }),
    ).toThrow()
  }
})

test('an empty module prints a single newline', () => {
  expect(printModule({ version: 6, source: 'empty', types: [], functions: [] })).toBe('\n')
})

test('malformed literals, names and kinds are rejected rather than printed', () => {
  const withBody = (body: AstExpr, name = 'f'): AstModule => ({
    version: 6,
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
  expect(printModule(withBody({ kind: 'str', value: "a'; x = '" }))).toBe('export function f() { return "a\'; x = \'"; }\n')
  expect(printModule(withBody({ kind: 'str', value: '"; x = "' }))).toBe('export function f() { return "\\"; x = \\""; }\n')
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
  expect(printModule(withBody(match({ arms: [{ tag: 'a b', body: int('1') }], default: int('0') })))).toBe(
    'export function f() { return (s.kind === "a b" ? 1n : 0n); }\n',
  )
  expect(() => printModule(withBody(match({ arms: [{ tag: 1 as unknown as string, body: int('1') }], default: int('0') })))).toThrow()
  expect(() => printModule(withBody({ kind: 'matchResult', on: 'o()', ok: int('1'), err: int('0') }))).toThrow()
  expect(() => printModule(withBody({ kind: 'closure', fn: 'f(); g', captures: [] }))).toThrow()
  expect(() => printModule(withBody({ kind: 'closure', fn: 'f', captures: ['k); g('] }))).toThrow()
  expect(() => printModule(withBody({ kind: 'closure', fn: 'min', captures: [] }))).toThrow()
  expect(() =>
    printModule(withBody({ kind: 'update', record: { kind: 'var', name: 'p' }, type: 'R', fields: [{ name: '__proto__', value: int('1') }] })),
  ).toThrow()
  expect(() => printModule(withBody({ kind: 'every', array: v('xs'), item: 'x) => 1; (y', body: bool(true) }))).toThrow()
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

test('a printed sampled module exports every function, and each returns a value of its result type with at most 8 elements in any array or map', async () => {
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
        expect((value as unknown[]).length).toBeLessThanOrEqual(8)
        return (value as unknown[]).forEach((item) => expectOfType(item, type.element))
      case 'orderedMap': {
        expectOfType(value, { kind: 'array', element: { kind: 'entry', value: type.value } })
        const keys = (value as { readonly key: bigint }[]).map((entry) => entry.key)
        return keys.slice(1).forEach((key, index) => expect(key > (keys[index] as bigint)).toBe(true))
      }
      case 'entry':
        return expectFields(value, [
          { name: 'key', type: INT },
          { name: 'value', type: type.value },
        ])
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
  expect(module.functions.some((candidate) => candidate.result.kind === 'orderedMap')).toBe(true)
  const pool = createPool()
  const calls = sampleCalls(module, { runs: 5, seed: 21, pool })
  const printed = (await load(printPool(pool.functions())))['pool'] as Record<string, unknown>
  const revive = (arg: unknown): unknown => (arg instanceof FunctionRef ? callable(printed, arg.fn) : arg)
  expect(calls.some((call) => call.args.some((arg) => arg instanceof FunctionRef))).toBe(true)
  for (const call of calls) {
    const type = results.get(call.function)
    if (type === undefined) throw new Error(`no result type for ${call.function}`)
    expectOfType(callable(exports, call.function)(...call.args.map(revive)), type)
  }
})
