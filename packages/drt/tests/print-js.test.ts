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
  version: 2,
  source: 'hand-built',
  types: [
    {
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

test('an empty module prints a single newline', () => {
  expect(printModule({ version: 2, source: 'empty', types: [], functions: [] })).toBe('\n')
})

test('malformed literals, names and kinds are rejected rather than printed', () => {
  const withBody = (body: AstExpr, name = 'f'): AstModule => ({
    version: 2,
    source: 'bad',
    types: [],
    functions: [{ name, params: [], result: INT, body }],
  })
  for (const value of ['-0', '1.5', '01', '', '1e3', '0x1']) expect(() => printModule(withBody(int(value))), value).toThrow()
  expect(() => printModule(withBody(int('1'), 'f(); globalThis.x = 1; function g'))).toThrow()
  expect(() => printModule(withBody({ kind: 'record', type: 'R', fields: [{ name: '__proto__', value: int('1') }] }))).toThrow()
  expect(() => printModule(withBody(field(v('r'), 'constructor x')))).toThrow()
  expect(() => printModule(withBody({ kind: 'unknown' } as unknown as AstExpr))).toThrow()
  for (const kind of ['bin', 'cmp']) {
    for (const op of ['div', 'toString']) {
      expect(() => printModule(withBody({ kind, op, left: int('1'), right: int('2') } as unknown as AstExpr))).toThrow()
    }
  }
})

test('a printed sampled module exports every function, and each returns a value of its result type', async () => {
  const module = sampleProgramModule({ programs: 60, seed: 21 })
  const exports = await load(printModule(module))
  expect(Object.keys(exports).sort()).toEqual(module.functions.map((fn) => fn.name).sort())
  const decls = new Map(module.types.map((decl) => [decl.name, decl]))
  const results = new Map(module.functions.map((fn) => [fn.name, fn.result]))
  const expectOfType = (value: unknown, type: AstType): void => {
    if (type.kind === 'int') return expect(typeof value).toBe('bigint')
    if (type.kind === 'array') {
      expect(Array.isArray(value)).toBe(true)
      return (value as unknown[]).forEach((item) => expectOfType(item, type.element))
    }
    const decl = decls.get(type.name)
    expect(Object.keys(value as object)).toEqual(decl?.fields.map((entry) => entry.name))
    for (const entry of decl?.fields ?? []) expectOfType((value as Record<string, unknown>)[entry.name], entry.type)
  }
  for (const call of sampleCalls(module, { runs: 5, seed: 21 })) {
    const type = results.get(call.function)
    if (type === undefined) throw new Error(`no result type for ${call.function}`)
    expectOfType(callable(exports, call.function)(...call.args), type)
  }
})
