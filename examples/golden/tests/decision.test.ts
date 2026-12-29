import fs from 'node:fs'
import path from 'node:path'
import { runEndToEnd } from '@zodacjs/drt'
import { compileFile, formatDiagnostic } from '@zodacjs/frontend'
import type { NonZero } from '@zodacjs/stdlib'
import { expect, test } from 'vitest'
import { averageAmount, budgetUsedBasisPoints, decide, validate, type Cents, type Request, type RequestId } from '../src/decision.theorem.ts'

const LEAN_TIMEOUT = 600000
const repoRoot = path.resolve(import.meta.dirname, '../../..')
const source = path.join(repoRoot, 'examples/golden/src/decision.theorem.ts')
const astFile = path.join(repoRoot, 'lean/Golden/Decision.ast.json')
const limits = { autoApprove: 25000n, hard: 100000n as NonZero }
const committed200 = { approved: 20000n, escalated: 0n, rejected: 0n }

function request(amount: bigint, waived: boolean): Request {
  return { id: 1n as RequestId, amount: amount as Cents, waived }
}

test('compiles the decision sample to the committed AST', () => {
  const result = compileFile(source, { sourceRoot: repoRoot })
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  expect(JSON.stringify(result.module, null, 2) + '\n').toBe(fs.readFileSync(astFile, 'utf8'))
})

test('validate accepts a positive amount and rejects zero', () => {
  expect(validate({ id: 1n, amount: 4000n, waived: false })).toEqual({ ok: true, value: request(4000n, false) })
  expect(validate({ id: 1n, amount: 0n, waived: false })).toEqual({ ok: false, error: { kind: 'nonPositiveAmount', amount: 0n } })
})

test('decide approves, rejects with the excess, and approves a waived request over the limit', () => {
  expect(decide(limits, committed200, request(4000n, false))).toEqual({ kind: 'approved', amount: 4000n })
  expect(decide(limits, committed200, request(90000n, false))).toEqual({ kind: 'rejected', amount: 90000n, excess: 10000n })
  expect(decide(limits, committed200, request(90000n, true))).toEqual({ kind: 'approved', amount: 90000n })
})

test('budgetUsedBasisPoints and averageAmount on saved examples', () => {
  expect(budgetUsedBasisPoints(limits, committed200)).toBe(2000n)
  expect(averageAmount(-7n, 2n)).toEqual({ ok: true, value: -3n })
  expect(averageAmount(5n, 0n)).toEqual({ ok: false, error: { kind: 'divisionByZero' } })
})

test(
  'Node and Lean agree on the decision sample',
  async () => {
    const result = await runEndToEnd({ source, astFile, leanProject: path.join(repoRoot, 'lean'), runs: 200, seed: 1, nodes: ['node', 'node22'] })
    expect(result.cases).toBeGreaterThan(0)
    expect(result.disagreements).toEqual([])
  },
  LEAN_TIMEOUT,
)
