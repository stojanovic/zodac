import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { encode } from '@zodac/codec'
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
