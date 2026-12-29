import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FunctionRef } from '@zodacjs/codec'
import { describe, expect, test } from 'vitest'
import { createPool, printPool } from '../src/pool.ts'
import type { Call } from '../src/protocol.ts'
import { runNode } from '../src/run-node.ts'

const purchase = fileURLToPath(new URL('../../../examples/golden/src/purchase.theorem.ts', import.meta.url))

const limits = { autoApprove: 100n, hard: 500n }
const totals = { approved: 10n, escalated: 0n, rejected: 0n }
const decide: readonly Call[] = [
  { function: 'decideRequest', args: [limits, totals, { id: 1n, amount: 50n }] },
  { function: 'decideRequest', args: [limits, totals, { id: 2n, amount: 2n ** 70n }] },
]

function scratch(source: string): string {
  const path = join(mkdtempSync(join(tmpdir(), 'zodac-run-node-')), 'module.mjs')
  writeFileSync(path, source)
  return path
}

test.each(['ts', 'js'])('a run-node.%s starts the node-runner beside it with the same ending', async (ending) => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-run-node-'))
  const source = readFileSync(new URL('../src/run-node.ts', import.meta.url), 'utf8')
  const text = ending === 'ts' ? source : stripTypeScriptTypes(source).replace('./protocol.ts', './protocol.js')
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }')
  writeFileSync(join(dir, `run-node.${ending}`), text)
  writeFileSync(join(dir, `protocol.${ending}`), 'export const exchange = (options) => options.args\n')
  const script = `const { runNode } = await import('./run-node.${ending}'); console.log(runNode({ node: 'node', module: 'm', calls: [] })[0])`
  const printed = execFileSync('node', ['--input-type=module', '--eval', script], { cwd: dir, encoding: 'utf8' })
  expect(printed.trim()).toBe(join(realpathSync(dir), `node-runner.${ending}`))
})

describe.each(['node', 'node22'] as const)('runNode with %s', (node) => {
  test('runs decideRequest on the saved example and gives the canonical Totals encoding', async () => {
    expect(await runNode({ node, module: purchase, calls: decide })).toEqual([
      { kind: 'ok', value: '{"approved":{"$bigint":"60"},"escalated":{"$bigint":"0"},"rejected":{"$bigint":"0"}}' },
      { kind: 'ok', value: `{"approved":{"$bigint":"10"},"escalated":{"$bigint":"0"},"rejected":{"$bigint":"${2n ** 70n}"}}` },
    ])
  })

  test('gives error outcomes for an unknown function, a throwing export and a result that does not encode', async () => {
    const module = scratch('export function boom() { throw new RangeError("no") }\nexport function float() { return 1.5 }\nexport const constant = 1n\n')
    const calls: readonly Call[] = [
      { function: 'missing', args: [] },
      { function: 'boom', args: [1n] },
      { function: 'float', args: [] },
      { function: 'constant', args: [] },
      { function: 'toString', args: [] },
    ]
    expect(await runNode({ node, module, calls })).toEqual([
      { kind: 'error', message: 'unknown function missing' },
      { kind: 'error', message: 'RangeError: no' },
      { kind: 'error', message: 'CodecError: $: a number' },
      { kind: 'error', message: 'unknown function constant' },
      { kind: 'error', message: 'unknown function toString' },
    ])
  })

  test('resolves with no outcomes for no calls', async () => {
    expect(await runNode({ node, module: purchase, calls: [] })).toEqual([])
  })

  test('rejects when the module cannot be imported', async () => {
    await expect(runNode({ node, module: join(tmpdir(), 'zodac-missing-module.mjs'), calls: decide })).rejects.toThrow()
  })

  test('rejects when the module writes extra lines to stdout', async () => {
    const module = scratch('export function noisy() { console.log("{\\"ok\\":{\\"$bigint\\":\\"1\\"}}"); return 2n }\n')
    await expect(runNode({ node, module, calls: [{ function: 'noisy', args: [] }] })).rejects.toThrow()
  })

  describe('function values', () => {
    const higher = scratch(
      [
        'export function applyTo(f, x) { return f(x) }',
        'export function sumBy(items, f) { return items.reduce((acc, item) => acc + f(item), 0n) }',
        'export function fromRecord(holder) { return holder.f(holder.x) }',
        'export function adder(k) { return (x) => x + k }',
        'export function same(f) { return f }',
        'export function constant() { return 3n }',
      ].join('\n'),
    )
    const pool = createPool()
    pool.candidates({ kind: 'function', params: [{ kind: 'int' }], result: { kind: 'int' } }, new Map())
    const printed = scratch(printPool(pool.functions()))
    const [zero, plusOne, , double] = pool.functions().map((entry) => new FunctionRef(entry.name))
    const run = (calls: readonly Call[]) => runNode({ node, module: higher, pool: printed, calls })

    test('turns a FunctionRef argument, at the top or nested, into the printed pool function', async () => {
      expect(
        await run([
          { function: 'applyTo', args: [plusOne as FunctionRef, 41n] },
          { function: 'sumBy', args: [[1n, 2n, 3n], double as FunctionRef] },
          { function: 'sumBy', args: [[1n, 2n], zero as FunctionRef] },
          { function: 'fromRecord', args: [{ f: double as FunctionRef, x: -4n }] },
          { function: 'same', args: [plusOne as FunctionRef] },
        ]),
      ).toEqual([
        { kind: 'ok', value: '{"$bigint":"42"}' },
        { kind: 'ok', value: '{"$bigint":"12"}' },
        { kind: 'ok', value: '{"$bigint":"0"}' },
        { kind: 'ok', value: '{"$bigint":"-8"}' },
        { kind: 'ok', value: `{"$fn":"${(plusOne as FunctionRef).fn}"}` },
      ])
    })

    test('applies a returned function to each argument list of then, from the top level, and gives the list', async () => {
      expect(
        await run([
          { function: 'adder', args: [10n], then: [[1n], [-10n], [2n ** 70n]] },
          { function: 'same', args: [double as FunctionRef], then: [[5n]] },
          { function: 'adder', args: [1n], then: [] },
        ]),
      ).toEqual([
        { kind: 'ok', value: `[{"$bigint":"11"},{"$bigint":"0"},{"$bigint":"${2n ** 70n + 10n}"}]` },
        { kind: 'ok', value: '[{"$bigint":"10"}]' },
        { kind: 'ok', value: '[]' },
      ])
    })

    test('gives an error for an unknown pool name, a name outside the pool, and then on a result that is not a function', async () => {
      const outcomes = await runNode({
        node,
        module: higher,
        pool: printed,
        calls: [
          { function: 'applyTo', args: [new FunctionRef('pool__999'), 1n] },
          { function: 'applyTo', args: [new FunctionRef('constant'), 1n] },
          { function: 'constant', args: [], then: [[]] },
        ],
      })
      expect(outcomes.map((outcome) => outcome.kind)).toEqual(['error', 'error', 'error'])
      expect(outcomes[0]).toEqual({ kind: 'error', message: 'Error: unknown function value pool__999' })
    })

    test('gives an error for a FunctionRef when no pool module was given', async () => {
      expect(await runNode({ node, module: higher, calls: [{ function: 'applyTo', args: [plusOne as FunctionRef, 1n] }] })).toEqual([
        { kind: 'error', message: `Error: unknown function value ${(plusOne as FunctionRef).fn}` },
      ])
    })
  })
})
