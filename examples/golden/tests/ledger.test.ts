import fs from 'node:fs'
import path from 'node:path'
import { runEndToEnd } from '@zodacjs/drt'
import { compileFile, formatDiagnostic } from '@zodacjs/frontend'
import { entries } from '@zodacjs/stdlib'
import { expect, test } from 'vitest'
import {
  byAmount,
  combinedPurchases,
  isSortedByAmount,
  kindTotals,
  largestOtherSpend,
  largestRequests,
  purchaseTotal,
  spendByRequester,
  spendOfFirst,
  type Request,
} from '../src/ledger.theorem.ts'

const LEAN_TIMEOUT = 600000
const repoRoot = path.resolve(import.meta.dirname, '../../..')
const source = path.join(repoRoot, 'examples/golden/src/ledger.theorem.ts')
const astFile = path.join(repoRoot, 'lean/Golden/Ledger.ast.json')

function request(id: bigint, requester: bigint, amount: bigint): Request {
  return { id, requester, amount, refund: false }
}

const month = [request(1n, 7n, 300n), request(2n, 9n, 120n), { ...request(3n, 7n, 50n), refund: true }, request(4n, 9n, 120n), request(5n, 4n, 80n)]

function ids(requests: readonly Request[]): bigint[] {
  return requests.map((each) => each.id)
}

test('compiles the ledger sample to the committed AST', () => {
  const result = compileFile(source, { sourceRoot: repoRoot })
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  expect(JSON.stringify(result.module, null, 2) + '\n').toBe(fs.readFileSync(astFile, 'utf8'))
})

test('purchaseTotal, kindTotals and combinedPurchases on saved examples', () => {
  expect(purchaseTotal(month)).toBe(620n)
  expect(kindTotals(month)).toEqual({ purchases: 620n, refunds: 50n })
  expect(combinedPurchases(month, [request(6n, 7n, 10n)])).toBe(630n)
})

test('spendByRequester and largestOtherSpend on saved examples', () => {
  const spend = entries(spendByRequester(month))
  expect(spend.map((entry) => entry.key)).toEqual([4n, 7n, 9n])
  expect(spend.map((entry) => entry.value)).toEqual([80n, 350n, 240n])
  expect(largestOtherSpend(month, 7n)).toBe(240n)
  expect(largestOtherSpend([request(1n, 7n, 300n)], 7n)).toBeNull()
})

test('byAmount, largestRequests and isSortedByAmount on saved examples', () => {
  expect(ids(byAmount(month))).toEqual([3n, 5n, 2n, 4n, 1n])
  expect(ids(largestRequests(month, 2n))).toEqual([4n, 1n])
  expect(ids(largestRequests(month, 9n))).toEqual([3n, 5n, 2n, 4n, 1n])
  expect(isSortedByAmount(month)).toBe(false)
  expect(isSortedByAmount(byAmount(month))).toBe(true)
})

test('spendOfFirst on saved examples', () => {
  expect(spendOfFirst(month, 3n)).toBe(470n)
  expect(spendOfFirst(month, 99n)).toBe(670n)
  expect(spendOfFirst(month, -1n)).toBe(0n)
})

test(
  'Node and Lean agree on the ledger sample',
  async () => {
    const result = await runEndToEnd({ source, astFile, leanProject: path.join(repoRoot, 'lean'), runs: 200, seed: 1, nodes: ['node', 'node22'] })
    expect(result.cases).toBeGreaterThan(0)
    expect(result.disagreements).toEqual([])
  },
  LEAN_TIMEOUT,
)
