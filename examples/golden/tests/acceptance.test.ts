import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { encode } from '@zodacjs/codec'
import { runEndToEnd, saveRegressions, type Call } from '@zodacjs/drt'
import { compileFile, type AstExpr, type AstModule } from '@zodacjs/frontend'
import fc from 'fast-check'
import { expect, test } from 'vitest'
import * as mutant from '../fixtures/subtraction-mutant.theorem.ts'
import * as subtraction from '../fixtures/subtraction.theorem.ts'
import * as wrongTier from '../fixtures/wrong-tier.theorem.ts'
import { PORT, loadRecorded, replay } from '../replay/replay.ts'
import { decideRequest } from '../src/purchase.theorem.ts'
import { conservation, exactTiers, exactTiersAt } from './properties.ts'

const LEAN_TIMEOUT = 600000
const leanProject = fileURLToPath(new URL('../../../lean/', import.meta.url))
const limits = { autoApprove: 25000n, hard: 100000n }
const committed200 = { approved: 20000n, escalated: 0n, rejected: 0n }

function here(path: string): string {
  return fileURLToPath(new URL(path, import.meta.url))
}

function compiled(source: string): AstModule {
  const result = compileFile(source, { sourceRoot: here('..') })
  if (!result.ok) throw new Error(`${source} did not compile: ${JSON.stringify(result.diagnostics)}`)
  return result.module
}

function tempPath(name: string): string {
  return join(mkdtempSync(join(tmpdir(), 'zodac-acceptance-')), name)
}

function writeTemp(name: string, contents: string): string {
  const file = tempPath(name)
  writeFileSync(file, contents)
  return file
}

// The frontend bug this simulates: every subtraction compiled as addition.
function subToAdd(e: AstExpr): AstExpr {
  switch (e.kind) {
    case 'int':
    case 'bool':
    case 'str':
    case 'null':
    case 'var':
    case 'emptyMap':
      return e
    case 'bin':
      return { ...e, op: e.op === 'sub' ? 'add' : e.op, left: subToAdd(e.left), right: subToAdd(e.right) }
    case 'cmp':
    case 'and':
    case 'or':
    case 'divide':
    case 'concat':
    case 'equals':
      return { ...e, left: subToAdd(e.left), right: subToAdd(e.right) }
    case 'closure':
      return e
    case 'apply':
      return { ...e, fn: subToAdd(e.fn), args: e.args.map(subToAdd) }
    case 'array':
      return { ...e, items: e.items.map(subToAdd) }
    case 'update':
      return { ...e, fields: e.fields.map((f) => ({ ...f, value: subToAdd(f.value) })) }
    case 'map':
    case 'filter':
    case 'every':
    case 'some':
      return { ...e, array: subToAdd(e.array), body: subToAdd(e.body) }
    case 'length':
    case 'uncons':
      return { ...e, array: subToAdd(e.array) }
    case 'elementAt':
      return { ...e, array: subToAdd(e.array), index: subToAdd(e.index) }
    case 'slice':
      return { ...e, array: subToAdd(e.array), start: subToAdd(e.start), end: subToAdd(e.end) }
    case 'range':
      return { ...e, start: subToAdd(e.start), end: subToAdd(e.end) }
    case 'sortBy':
      return { ...e, array: subToAdd(e.array), key: subToAdd(e.key) }
    case 'get':
    case 'remove':
      return { ...e, map: subToAdd(e.map), key: subToAdd(e.key) }
    case 'set':
      return { ...e, map: subToAdd(e.map), key: subToAdd(e.key), value: subToAdd(e.value) }
    case 'size':
    case 'entries':
      return { ...e, map: subToAdd(e.map) }
    case 'not':
      return { ...e, operand: subToAdd(e.operand) }
    case 'ifNull':
      return { ...e, value: subToAdd(e.value), then: subToAdd(e.then), else: subToAdd(e.else) }
    case 'coalesce':
      return { ...e, value: subToAdd(e.value), fallback: subToAdd(e.fallback) }
    case 'cast':
    case 'ok':
      return { ...e, value: subToAdd(e.value) }
    case 'err':
      return { ...e, error: subToAdd(e.error) }
    case 'match':
      return {
        ...e,
        arms: e.arms.map((arm) => ({ ...arm, body: subToAdd(arm.body) })),
        default: e.default === null ? null : subToAdd(e.default),
      }
    case 'matchResult':
      return { ...e, ok: subToAdd(e.ok), err: subToAdd(e.err) }
    case 'if':
      return { ...e, cond: subToAdd(e.cond), then: subToAdd(e.then), else: subToAdd(e.else) }
    case 'let':
      return { ...e, value: subToAdd(e.value), body: subToAdd(e.body) }
    case 'record':
      return { ...e, fields: e.fields.map((f) => ({ ...f, value: subToAdd(f.value) })) }
    case 'field':
      return { ...e, record: subToAdd(e.record) }
    case 'call':
      return { ...e, args: e.args.map(subToAdd) }
    case 'fold':
      return { ...e, array: subToAdd(e.array), init: subToAdd(e.init), body: subToAdd(e.body) }
  }
}

function lakeBuild(targets: readonly string[]): number | null {
  return spawnSync('lake', ['build', ...targets], { cwd: leanProject, stdio: 'inherit' }).status
}

// Lake does not track files a module reads with IO, so a cached build would pass after they changed.
// Elaborating the test module directly runs its checks against the files as they are now.
function lakeElaborate(file: string): number | null {
  return spawnSync('lake', ['env', 'lean', file], { cwd: leanProject, stdio: 'inherit' }).status
}

async function endToEnd(source: string, astFile: string, runs: number): ReturnType<typeof runEndToEnd> {
  const result = await runEndToEnd({ source, astFile, leanProject, runs, seed: 1, nodes: ['node'] })
  expect(result.cases).toBeGreaterThan(0)
  return result
}

test(
  'subtraction changed to addition in the frontend: Node and Lean disagree on the saved example',
  async () => {
    const source = here('../fixtures/subtraction.theorem.ts')
    const original = compiled(source)
    const module = { ...original, functions: original.functions.map((fn) => ({ ...fn, body: subToAdd(fn.body) })) }
    expect(JSON.stringify(module)).not.toBe(JSON.stringify(original))
    const astFile = writeTemp('subtraction.ast.json', JSON.stringify(module))
    const example: Call = { function: 'decideRequest', args: [limits, committed200, { id: 1n, amount: 10000n }] }
    const regressions = tempPath('regressions.json')
    saveRegressions(regressions, [example])
    expect(subtraction.decideRequest(limits, committed200, { id: 1n, amount: 10000n })).toEqual({
      approved: 20000n,
      escalated: 10000n,
      rejected: 0n,
    })
    const result = await runEndToEnd({ source, astFile, leanProject, runs: 50, seed: 1, nodes: ['node'], regressions })
    const exampleArgs = encode(example.args)
    expect(result.disagreements.some((found) => found.function === 'decideRequest' && found.args === exampleArgs)).toBe(true)
  },
  LEAN_TIMEOUT,
)

test(
  'the same change in the business logic: Node and Lean agree and exact tiers fails with a counterexample',
  async () => {
    const source = here('../fixtures/subtraction-mutant.theorem.ts')
    const astFile = writeTemp('mutant.ast.json', JSON.stringify(compiled(source)))
    expect((await endToEnd(source, astFile, 100)).disagreements).toEqual([])
    const checked = fc.check(exactTiers(mutant.decideRequest), { seed: 1 })
    expect(checked.failed).toBe(true)
    expect(checked.counterexample).not.toBeNull()
  },
  LEAN_TIMEOUT,
)

test(
  'another function substituted or a hypothesis added: Lean accepts both proofs and the statement checker rejects both',
  async () => {
    expect(lakeBuild(['CheckFixtures.SwappedStatement', 'CheckFixtures.ExtraHypothesis'])).toBe(0)
    expect(lakeBuild(['StatementCheck'])).toBe(0)
    expect(lakeElaborate('StatementCheck/Tests.lean')).toBe(0)
    const result = await endToEnd(here('../src/purchase.theorem.ts'), join(leanProject, 'Golden/Purchase.ast.json'), 50)
    expect(result.disagreements).toEqual([])
  },
  LEAN_TIMEOUT,
)

test('a wrong tier policy that still balances: conservation holds and exact tiers fails on the saved example', () => {
  fc.assert(conservation(wrongTier.decideMonth), { numRuns: 500 })
  const example = { id: 1n, amount: 4000n }
  expect(exactTiersAt(wrongTier.decideRequest)(limits, committed200, example)).toBe(false)
  expect(exactTiersAt(decideRequest)(limits, committed200, example)).toBe(true)
})

test('the port rounds amounts differently: replay against the old implementation disagrees', () => {
  const rounded = replay(loadRecorded(), { decideMonth: PORT.decideMonth, toCents: (dollars) => BigInt(Math.round(dollars)) * 100n })
  expect(rounded.length).toBeGreaterThan(0)
  expect(replay(loadRecorded(), PORT).map((difference) => difference.id)).toEqual(['c204'])
})

test(
  'a behaviour-preserving refactor: translation proofs regenerate and the business properties still prove',
  async () => {
    expect(lakeBuild(['Acceptance'])).toBe(0)
    expect(lakeElaborate('Acceptance/Tests.lean')).toBe(0)
    const result = await endToEnd(here('../fixtures/refactored.theorem.ts'), join(leanProject, 'Acceptance/Refactored.ast.json'), 50)
    expect(result.disagreements).toEqual([])
  },
  LEAN_TIMEOUT,
)
