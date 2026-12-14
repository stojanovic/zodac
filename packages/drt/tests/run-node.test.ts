import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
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
})
