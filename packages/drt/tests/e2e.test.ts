import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { encode } from '@zodacjs/codec'
import type { AstExpr, AstFunction, AstModule, AstType } from '@zodacjs/frontend'
import { expect, test } from 'vitest'
import { runEndToEnd, type E2eOptions } from '../src/e2e.ts'
import { loadRegressions } from '../src/regressions.ts'

const leanProject = fileURLToPath(new URL('../../../lean', import.meta.url))
const astFile = fileURLToPath(new URL('../../../lean/Golden/Purchase.ast.json', import.meta.url))
const source = fileURLToPath(new URL('../../../examples/golden/src/purchase.theorem.ts', import.meta.url))
const TIMEOUT = 600_000

const golden: E2eOptions = { source, astFile, leanProject, runs: 100, seed: 1, nodes: ['node', 'node22'] }

// Changes `totals.approved + totals.escalated`, the first `add` in decideRequest, to a subtraction.
function mutatedAst(dir: string): string {
  const module = JSON.parse(readFileSync(astFile, 'utf8'))
  const decide = module.functions.find((fn: { name: string }) => fn.name === 'decideRequest')
  expect(decide.body.value.op).toBe('add')
  decide.body.value.op = 'sub'
  const path = join(dir, 'Purchase.mutated.ast.json')
  writeFileSync(path, JSON.stringify(module))
  return path
}

test(
  'the golden example agrees between Lean and both Node binaries',
  async () => {
    const result = await runEndToEnd(golden)
    expect(result).toEqual({ seed: 1, cases: 200, perFunction: { decideRequest: 100, decideMonth: 100 }, disagreements: [] })
  },
  TIMEOUT,
)

test(
  'a mutated AST disagrees, the disagreeing calls are saved, and replaying them still disagrees',
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zodac-e2e-'))
    const mutated = { ...golden, astFile: mutatedAst(dir), regressions: join(dir, 'regressions.json') }
    const first = await runEndToEnd(mutated)
    expect(first.cases).toBe(200)
    expect(first.disagreements.length).toBeGreaterThan(0)
    for (const { outcomes } of first.disagreements) {
      expect(Object.keys(outcomes).sort()).toEqual(['lean', 'node', 'node22'])
      expect(outcomes.node).toEqual(outcomes.node22)
      expect(outcomes.lean?.kind).toBe('ok')
      expect(outcomes.lean).not.toEqual(outcomes.node)
    }

    const saved = loadRegressions(mutated.regressions)
    const key = (fn: string, args: string): string => JSON.stringify([fn, args])
    const savedKeys = new Set(saved.map((call) => key(call.function, encode(call.args))))
    expect(savedKeys).toEqual(new Set(first.disagreements.map((found) => key(found.function, found.args))))

    const replay = await runEndToEnd({ ...mutated, runs: 0 })
    expect(replay.cases).toBe(saved.length)
    expect(replay.disagreements).toHaveLength(saved.length)
    expect(new Set(replay.disagreements.map((found) => key(found.function, found.args)))).toEqual(savedKeys)
  },
  TIMEOUT,
)

test(
  'a run with no regression file saves nothing and counts every function, even one with no cases',
  async () => {
    const result = await runEndToEnd({ ...golden, runs: 0 })
    expect(result).toEqual({ seed: 1, cases: 0, perFunction: { decideRequest: 0, decideMonth: 0 }, disagreements: [] })
  },
  TIMEOUT,
)

test(
  'rejects with fewer than two sides to compare',
  async () => {
    await expect(runEndToEnd({ ...golden, runs: 1, nodes: [] })).rejects.toThrow(/at least two sides/)
  },
  TIMEOUT,
)

const LIB_SOURCE = `export function sumBy<T>(xs: readonly T[], f: (x: T) => bigint): bigint {
  return xs.reduce((acc, x) => acc + f(x), 0n)
}
`

const MAIN_SOURCE = `import { sumBy } from './lib.theorem.ts'

export type Item = { readonly qty: bigint; readonly price: bigint }

export function lineValue(item: Item): bigint {
  return item.qty * item.price
}

export function total(items: readonly Item[], f: (item: Item) => bigint): bigint {
  return sumBy(items, f)
}

export function totalValue(items: readonly Item[]): bigint {
  return sumBy(items, lineValue)
}

export function countIf<T>(xs: readonly T[], keep: (x: T) => boolean): bigint {
  return xs.reduce((acc, x) => acc + (keep(x) ? 1n : 0n), 0n)
}

export function adder(k: bigint): (x: bigint) => bigint {
  return (x) => x + k
}
`

const int: AstType = { kind: 'int' }
const T: AstType = { kind: 'typeVar', name: 'T' }
const item: AstType = { kind: 'record', name: 'Item' }
const v = (name: string): AstExpr => ({ kind: 'var', name })
const zero: AstExpr = { kind: 'int', value: '0' }
const sumBySignature = {
  name: 'sumBy',
  typeParams: ['T'],
  params: [
    { name: 'xs', type: { kind: 'array', element: T } },
    { name: 'f', type: { kind: 'function', params: [T], result: int } },
  ],
  result: int,
} as const

const libAst: AstModule = {
  version: 6,
  source: 'lib.theorem.ts',
  types: [],
  functions: [
    {
      ...sumBySignature,
      body: {
        kind: 'fold',
        array: v('xs'),
        init: zero,
        acc: 'acc',
        item: 'x',
        body: { kind: 'bin', op: 'add', left: v('acc'), right: { kind: 'apply', fn: v('f'), args: [v('x')] } },
      },
    },
  ],
}

const mainAst: AstModule = {
  version: 6,
  source: 'main.theorem.ts',
  imports: [{ source: 'lib.theorem.ts', module: 'Fixture.Lib', types: [], functions: [sumBySignature] }],
  types: [
    {
      kind: 'record',
      name: 'Item',
      fields: [
        { name: 'qty', type: int },
        { name: 'price', type: int },
      ],
    },
  ],
  functions: [
    {
      name: 'lineValue',
      params: [{ name: 'item', type: item }],
      result: int,
      body: { kind: 'bin', op: 'mul', left: { kind: 'field', record: v('item'), name: 'qty' }, right: { kind: 'field', record: v('item'), name: 'price' } },
    },
    {
      name: 'total',
      params: [
        { name: 'items', type: { kind: 'array', element: item } },
        { name: 'f', type: { kind: 'function', params: [item], result: int } },
      ],
      result: int,
      body: { kind: 'call', fn: 'sumBy', args: [v('items'), v('f')] },
    },
    {
      name: 'totalValue',
      params: [{ name: 'items', type: { kind: 'array', element: item } }],
      result: int,
      body: { kind: 'call', fn: 'sumBy', args: [v('items'), { kind: 'closure', fn: 'lineValue', captures: [] }] },
    },
    {
      name: 'countIf',
      typeParams: ['T'],
      params: [
        { name: 'xs', type: { kind: 'array', element: T } },
        { name: 'keep', type: { kind: 'function', params: [T], result: { kind: 'bool' } } },
      ],
      result: int,
      body: {
        kind: 'fold',
        array: v('xs'),
        init: zero,
        acc: 'acc',
        item: 'x',
        body: {
          kind: 'bin',
          op: 'add',
          left: v('acc'),
          right: { kind: 'if', cond: { kind: 'apply', fn: v('keep'), args: [v('x')] }, then: { kind: 'int', value: '1' }, else: zero },
        },
      },
    },
    {
      name: 'adder__lambda1',
      params: [
        { name: 'k', type: int },
        { name: 'x', type: int },
      ],
      result: int,
      lifted: { parent: 'adder', captures: ['k'] },
      body: { kind: 'bin', op: 'add', left: v('x'), right: v('k') },
    },
    {
      name: 'adder',
      params: [{ name: 'k', type: int }],
      result: { kind: 'function', params: [int], result: int },
      body: { kind: 'closure', fn: 'adder__lambda1', captures: ['k'] },
    },
  ],
}

// The import's AST sits where the CLI writes it, `<root>/Fixture/Lib.ast.json`; `change` edits the ASTs Lean reads.
function twoModules(change: (lib: AstModule, main: AstModule) => void = () => {}): E2eOptions {
  const root = mkdtempSync(join(tmpdir(), 'zodac-e2e-modules-'))
  mkdirSync(join(root, 'Fixture'))
  mkdirSync(join(root, 'src'))
  writeFileSync(join(root, 'src', 'lib.theorem.ts'), LIB_SOURCE)
  writeFileSync(join(root, 'src', 'main.theorem.ts'), MAIN_SOURCE)
  const [lib, main] = [structuredClone(libAst), structuredClone(mainAst)]
  change(lib, main)
  writeFileSync(join(root, 'Fixture', 'Lib.ast.json'), JSON.stringify(lib))
  writeFileSync(join(root, 'Fixture', 'Main.ast.json'), JSON.stringify(main))
  return {
    source: join(root, 'src', 'main.theorem.ts'),
    astFile: join(root, 'Fixture', 'Main.ast.json'),
    astRoot: root,
    leanProject,
    runs: 30,
    seed: 1,
    nodes: ['node', 'node22'],
  }
}

function opOf(body: AstExpr): Extract<AstExpr, { kind: 'bin' }> {
  const found = body.kind === 'fold' ? body.body : body
  if (found.kind !== 'bin') throw new Error(`expected a bin, got ${found.kind}`)
  return found
}

test(
  'a module importing a higher-order function agrees on pool function arguments, both instantiations and applied results',
  async () => {
    const result = await runEndToEnd(twoModules())
    expect(result).toEqual({
      seed: 1,
      cases: 180,
      perFunction: { lineValue: 30, total: 30, totalValue: 30, countIf: 60, adder: 30 },
      disagreements: [],
    })
  },
  TIMEOUT,
)

test(
  'a mutation in the import AST or in a returned function is found, saved, and found again on replay',
  async () => {
    const options = twoModules((lib, main) => {
      ;(opOf((lib.functions[0] as AstFunction).body) as { op: string }).op = 'sub'
      ;(opOf((main.functions.find((fn) => fn.name === 'adder__lambda1') as AstFunction).body) as { op: string }).op = 'sub'
    })
    const regressions = join(dirname(options.astFile), 'regressions.json')
    const first = await runEndToEnd({ ...options, regressions })
    expect(new Set(first.disagreements.map((found) => found.function))).toEqual(new Set(['total', 'totalValue', 'adder']))
    for (const { outcomes } of first.disagreements) {
      expect(outcomes.node).toEqual(outcomes.node22)
      expect(outcomes.lean?.kind).toBe('ok')
      expect(outcomes.lean).not.toEqual(outcomes.node)
    }
    expect(first.disagreements.some((found) => found.args.includes('"$fn":"pool__'))).toBe(true)
    // A replay draws no new calls, so its pool holds only the saved functions: each must still be found and applied.
    const replay = await runEndToEnd({ ...options, regressions, runs: 0 })
    expect(replay.cases).toBe(first.disagreements.length)
    expect(replay.disagreements.map((found) => found.function)).toEqual(first.disagreements.map((found) => found.function))
    for (const { outcomes } of replay.disagreements) expect(outcomes.lean?.kind).toBe('ok')
  },
  TIMEOUT,
)

test(
  'an import whose AST is missing, or whose module name is not a dotted name, fails the run',
  async () => {
    const options = twoModules()
    await expect(runEndToEnd({ ...options, astRoot: mkdtempSync(join(tmpdir(), 'zodac-e2e-empty-')) })).rejects.toThrow(
      /no AST for the imported module Fixture\.Lib at .*Fixture\/Lib\.ast\.json: compile it first/,
    )
    const escaping = join(dirname(options.astFile), 'Escaping.ast.json')
    writeFileSync(escaping, JSON.stringify({ ...mainAst, imports: [{ source: 'x.theorem.ts', module: '../Fixture.Lib', types: [], functions: [] }] }))
    await expect(runEndToEnd({ ...options, astFile: escaping })).rejects.toThrow(/not a module name/)
  },
  TIMEOUT,
)
