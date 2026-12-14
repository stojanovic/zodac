import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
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

test(
  'rejects with the stderr of drt-eval when the AST cannot be loaded',
  async () => {
    const missing = join(tmpdir(), 'zodac-missing-ast.json')
    await expect(runLean({ leanProject, ast: missing, calls: [] })).rejects.toThrow(/exited with 2:[\s\S]*drt-eval: /)
  },
  TIMEOUT,
)
