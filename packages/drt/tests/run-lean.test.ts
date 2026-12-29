import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { FunctionRef } from '@zodacjs/codec'
import type { AstExpr, AstModule, AstType } from '@zodacjs/frontend'
import { expect, test } from 'vitest'
import { createPool, withPool } from '../src/pool.ts'
import type { Call } from '../src/protocol.ts'
import { runLean } from '../src/run-lean.ts'

const leanProject = fileURLToPath(new URL('../../../lean', import.meta.url))
const ast = fileURLToPath(new URL('../../../lean/Golden/Purchase.ast.json', import.meta.url))
const TIMEOUT = 600_000

const limits = { autoApprove: 25000n, hard: 100000n }
const totals = { approved: 20000n, escalated: 0n, rejected: 0n }

test(
  'runs decideRequest on the saved example and gives the canonical Totals encoding',
  async () => {
    const calls: readonly Call[] = [{ function: 'decideRequest', args: [limits, totals, { id: 1n, amount: 4000n }] }]
    expect(await runLean({ leanProject, ast, calls })).toEqual([
      { kind: 'ok', value: '{"approved":{"$bigint":"24000"},"escalated":{"$bigint":"0"},"rejected":{"$bigint":"0"}}' },
    ])
  },
  TIMEOUT,
)

test(
  'gives an error outcome for an unknown function and keeps the order of the replies',
  async () => {
    const calls: readonly Call[] = [
      { function: 'missing', args: [] },
      { function: 'decideRequest', args: [limits, totals, { id: 2n, amount: 2n ** 70n }] },
    ]
    const [missing, rejected] = await runLean({ leanProject, ast, calls })
    expect(missing?.kind).toBe('error')
    expect(rejected).toEqual({
      kind: 'ok',
      value: `{"approved":{"$bigint":"20000"},"escalated":{"$bigint":"0"},"rejected":{"$bigint":"${2n ** 70n}"}}`,
    })
  },
  TIMEOUT,
)

test(
  'resolves with no outcomes for no calls',
  async () => {
    expect(await runLean({ leanProject, ast, calls: [] })).toEqual([])
  },
  TIMEOUT,
)

const int: AstType = { kind: 'int' }
const intToInt: AstType = { kind: 'function', params: [int], result: int }
const x: AstExpr = { kind: 'var', name: 'x' }
const lib: AstModule = {
  version: 6,
  source: 'lib.theorem.ts',
  types: [],
  functions: [
    { name: 'double', params: [{ name: 'x', type: int }], result: int, body: { kind: 'bin', op: 'mul', left: x, right: { kind: 'int', value: '2' } } },
  ],
}
const main: AstModule = {
  version: 6,
  source: 'main.theorem.ts',
  imports: [{ source: 'lib.theorem.ts', module: 'Fixture.Lib', types: [], functions: [{ name: 'double', params: [{ name: 'x', type: int }], result: int }] }],
  types: [],
  functions: [
    { name: 'quad', params: [{ name: 'x', type: int }], result: int, body: { kind: 'call', fn: 'double', args: [{ kind: 'call', fn: 'double', args: [x] }] } },
    {
      name: 'adder__lambda1',
      params: [
        { name: 'k', type: int },
        { name: 'x', type: int },
      ],
      result: int,
      lifted: { parent: 'adder', captures: ['k'] },
      body: { kind: 'bin', op: 'add', left: x, right: { kind: 'var', name: 'k' } },
    },
    { name: 'adder', params: [{ name: 'k', type: int }], result: intToInt, body: { kind: 'closure', fn: 'adder__lambda1', captures: ['k'] } },
    {
      name: 'applyTo',
      params: [
        { name: 'f', type: intToInt },
        { name: 'x', type: int },
      ],
      result: int,
      body: { kind: 'apply', fn: { kind: 'var', name: 'f' }, args: [x] },
    },
  ],
}

test(
  'reads the imports before the module, runs the pool functions appended to it, and applies a returned function to each list of then',
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zodac-run-lean-'))
    const pool = createPool()
    const [, plusOne, , double] = pool.candidates({ kind: 'function', params: [int], result: int }, new Map())
    const write = (name: string, module: AstModule) => {
      writeFileSync(join(dir, name), JSON.stringify(module))
      return join(dir, name)
    }
    const imports = [write('Lib.ast.json', lib)]
    const ast = write('Main.ast.json', withPool(main, pool.functions()))
    const calls: readonly Call[] = [
      { function: 'quad', args: [3n] },
      { function: 'adder', args: [10n], then: [[1n], [-10n], [2n ** 70n]] },
      { function: 'applyTo', args: [plusOne as FunctionRef, 41n] },
      { function: 'applyTo', args: [double as FunctionRef, -4n] },
    ]
    expect(await runLean({ leanProject, ast, imports, calls })).toEqual([
      { kind: 'ok', value: '{"$bigint":"12"}' },
      { kind: 'ok', value: `[{"$bigint":"11"},{"$bigint":"0"},{"$bigint":"${2n ** 70n + 10n}"}]` },
      { kind: 'ok', value: '{"$bigint":"42"}' },
      { kind: 'ok', value: '{"$bigint":"-8"}' },
    ])
  },
  TIMEOUT,
)

test(
  'rejects with the stderr of drt-eval when the AST cannot be loaded',
  async () => {
    const missing = join(tmpdir(), 'zodac-missing-ast.json')
    await expect(runLean({ leanProject, ast: missing, calls: [] })).rejects.toThrow(/exited with 2:[\s\S]*drt-eval: /)
  },
  TIMEOUT,
)
