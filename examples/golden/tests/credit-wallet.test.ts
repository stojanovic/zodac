import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runEndToEnd } from '@zodacjs/drt'
import { compileFile, formatDiagnostic } from '@zodacjs/frontend'
import { expect, test } from 'vitest'
import * as cycles from '../src/credit-wallet/cycles.lean.ts'
import * as rules from '../src/credit-wallet/rules.lean.ts'
import type { GrantRule } from '../src/credit-wallet/rules.lean.ts'
import * as w from '../src/credit-wallet/wallet.lean.ts'
import type { CycleInput } from '../src/credit-wallet/wallet.lean.ts'
import { PROPERTIES, checkProperty, goldenCases, goldenOutcome, port } from './credit-wallet-properties.ts'

const LEAN_TIMEOUT = 600000
const repoRoot = path.resolve(import.meta.dirname, '../../..')
const leanProject = path.join(repoRoot, 'lean')
type ConfigEntry = { readonly file: string; readonly module: string; readonly mustProve: boolean }
// The wallet's entries in the repository's config, in its order; each AST sits at its module's path in the Lean project.
const walletEntries = (JSON.parse(fs.readFileSync(path.join(repoRoot, 'zodac.config.json'), 'utf8')) as { modules: ConfigEntry[] }).modules.filter((entry) =>
  entry.module.startsWith('Golden.CreditWallet.'),
)
const walletModules = walletEntries.map((entry) => ({ ...entry, ast: `lean/${entry.module.replaceAll('.', '/')}.ast.json` }))
const modules = Object.fromEntries(walletModules.map((each) => [each.file, each.module]))

for (const each of walletModules) {
  test(`compiles ${each.file} to the committed AST`, () => {
    const result = compileFile(path.join(repoRoot, each.file), { sourceRoot: repoRoot, modules })
    if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
    expect(JSON.stringify(result.module, null, 2) + '\n').toBe(fs.readFileSync(path.join(repoRoot, each.ast), 'utf8'))
  })
}

const base: CycleInput = {
  rules: { cycleGrant: 10_000n, carryOverCap: 5_000n, carryOverLastDay: 9n, overdraftAllowed: false, overdraftLimit: 0n },
  previousBalance: 8_000n,
  cycleLength: 30n,
  activeFrom: 0n,
  spends: [],
  today: 20n,
}

test('full cycle gets the full grant', () => {
  expect(w.proratedGrant(10_000n, 30n, 0n)).toBe(10_000n)
})

test('proration rounds down, never up', () => {
  expect(w.proratedGrant(10_000n, 30n, 1n)).toBe(9_666n)
  expect(w.proratedGrant(1n, 3n, 1n)).toBe(0n)
})

test('a zero-length cycle grants nothing instead of dividing by zero', () => {
  expect(w.proratedGrant(10_000n, 0n, 0n)).toBe(0n)
})

test('bigint division truncates toward zero, unlike Math.floor', () => {
  expect(-7n / 2n).toBe(-3n)
  expect(Math.floor(-7 / 2)).toBe(-4)
  // JavaScript's remainder keeps the sign: Lean's Int.emod gives 1 here, Int.tmod gives -1.
  expect(-7n % 2n).toBe(-1n)
})

test('carry-over is capped, debt is not', () => {
  expect(w.carriedOver(8_000n, 5_000n)).toBe(5_000n)
  expect(w.carriedOver(3_000n, 5_000n)).toBe(3_000n)
  expect(w.carriedOver(-7_000n, 5_000n)).toBe(-7_000n)
  expect(w.carriedOver(0n, 5_000n)).toBe(0n)
})

test('unspent carried credit expires after the last day', () => {
  const r = w.closeCycle({ ...base, spends: [{ day: 2n, amount: 1_000n }] })
  expect(r).toStrictEqual({ carried: 5_000n, grant: 10_000n, spent: 1_000n, expired: 4_000n, balance: 10_000n })
})

test('a spend on the last day still counts against carried credit', () => {
  const r = w.closeCycle({ ...base, spends: [{ day: 9n, amount: 5_000n }] })
  expect(r.expired).toBe(0n)
  expect(r.balance).toBe(10_000n)
})

test('a spend the day after does not rescue carried credit', () => {
  const r = w.closeCycle({ ...base, spends: [{ day: 10n, amount: 5_000n }] })
  expect(r.expired).toBe(5_000n)
  expect(r.balance).toBe(5_000n)
})

test('nothing expires while today is on or before the last day', () => {
  expect(w.closeCycle({ ...base, today: 9n }).expired).toBe(0n)
  expect(w.closeCycle({ ...base, today: 10n }).expired).toBe(5_000n)
})

test('nothing expires without a last day', () => {
  const r = w.closeCycle({ ...base, rules: { ...base.rules, carryOverLastDay: null } })
  expect(r.expired).toBe(0n)
  expect(r.balance).toBe(15_000n)
})

test('debt never expires', () => {
  const r = w.closeCycle({ ...base, previousBalance: -2_000n })
  expect(r).toStrictEqual({ carried: -2_000n, grant: 10_000n, spent: 0n, expired: 0n, balance: 8_000n })
})

test('overdraft is only allowed when the plan allows it', () => {
  const tight: CycleInput = { ...base, previousBalance: 0n, spends: [{ day: 1n, amount: 10_000n }] }
  expect(w.canSpend(tight, 1n)).toBe(false)
  const loose: CycleInput = { ...tight, rules: { ...tight.rules, overdraftAllowed: true, overdraftLimit: 500n } }
  expect(w.canSpend(loose, 500n)).toBe(true)
  expect(w.canSpend(loose, 501n)).toBe(false)
})

test('zero and negative spends are refused', () => {
  expect(w.canSpend(base, 0n)).toBe(false)
  expect(w.canSpend(base, -1n)).toBe(false)
})

test('validation rejects out-of-range amounts and days', () => {
  expect(w.isValid(base)).toBe(true)
  expect(w.isValid({ ...base, today: 30n })).toBe(false)
  expect(w.isValid({ ...base, spends: [{ day: 1n, amount: -1n }] })).toBe(false)
  expect(w.isValid({ ...base, rules: { ...base.rules, cycleGrant: 2n ** 53n } })).toBe(false)
  expect(w.isValid({ ...base, rules: { ...base.rules, carryOverLastDay: 30n } })).toBe(false)
})

const maxAmount = 1_000_000_000n
const withRules = (rules: Partial<CycleInput['rules']>): CycleInput => ({ ...base, rules: { ...base.rules, ...rules } })
const withSpends = (count: number): CycleInput => ({ ...base, spends: Array.from({ length: count }, () => ({ day: 0n, amount: 1n })) })

test.each<{ limit: string; inside: CycleInput; outside: CycleInput }>([
  { limit: 'lowest grant', inside: withRules({ cycleGrant: 0n }), outside: withRules({ cycleGrant: -1n }) },
  { limit: 'highest grant', inside: withRules({ cycleGrant: maxAmount }), outside: withRules({ cycleGrant: maxAmount + 1n }) },
  { limit: 'lowest cap', inside: withRules({ carryOverCap: 0n }), outside: withRules({ carryOverCap: -1n }) },
  { limit: 'highest cap', inside: withRules({ carryOverCap: maxAmount }), outside: withRules({ carryOverCap: maxAmount + 1n }) },
  { limit: 'lowest overdraft', inside: withRules({ overdraftLimit: 0n }), outside: withRules({ overdraftLimit: -1n }) },
  { limit: 'highest overdraft', inside: withRules({ overdraftLimit: maxAmount }), outside: withRules({ overdraftLimit: maxAmount + 1n }) },
  { limit: 'lowest balance', inside: { ...base, previousBalance: -maxAmount }, outside: { ...base, previousBalance: -maxAmount - 1n } },
  { limit: 'highest balance', inside: { ...base, previousBalance: maxAmount }, outside: { ...base, previousBalance: maxAmount + 1n } },
  {
    limit: 'shortest cycle',
    inside: { ...withRules({ carryOverLastDay: null }), cycleLength: 1n, today: 0n },
    outside: { ...withRules({ carryOverLastDay: null }), cycleLength: 0n, today: 0n },
  },
  { limit: 'longest cycle', inside: { ...base, cycleLength: 400n }, outside: { ...base, cycleLength: 401n } },
  { limit: 'first active day', inside: { ...base, activeFrom: 0n }, outside: { ...base, activeFrom: -1n } },
  { limit: 'last active day', inside: { ...base, activeFrom: 29n }, outside: { ...base, activeFrom: 30n } },
  { limit: 'first today', inside: { ...base, today: 0n }, outside: { ...base, today: -1n } },
  { limit: 'last today', inside: { ...base, today: 29n }, outside: { ...base, today: 30n } },
  { limit: 'first carry-over day', inside: withRules({ carryOverLastDay: 0n }), outside: withRules({ carryOverLastDay: -1n }) },
  { limit: 'last carry-over day', inside: withRules({ carryOverLastDay: 29n }), outside: withRules({ carryOverLastDay: 30n }) },
  { limit: 'number of spends', inside: withSpends(1000), outside: withSpends(1001) },
  { limit: 'first spend day', inside: { ...base, spends: [{ day: 0n, amount: 1n }] }, outside: { ...base, spends: [{ day: -1n, amount: 1n }] } },
  { limit: 'last spend day', inside: { ...base, spends: [{ day: 29n, amount: 1n }] }, outside: { ...base, spends: [{ day: 30n, amount: 1n }] } },
  { limit: 'lowest spend', inside: { ...base, spends: [{ day: 0n, amount: 1n }] }, outside: { ...base, spends: [{ day: 0n, amount: 0n }] } },
  {
    limit: 'highest spend',
    inside: { ...base, spends: [{ day: 0n, amount: maxAmount }] },
    outside: { ...base, spends: [{ day: 0n, amount: maxAmount + 1n }] },
  },
])('validation accepts the $limit and rejects one step beyond', ({ inside, outside }) => {
  expect(w.isValid(inside)).toBe(true)
  expect(w.isValid(outside)).toBe(false)
})

test('tiered grant rules: bonus on top, cap over a tier', () => {
  const rule: GrantRule = { kind: 'capped', cap: 12_000n, inner: { kind: 'plus', bonus: 5_000n, inner: { kind: 'flat', amount: 10_000n } } }
  expect(rules.ruleGrant(rule)).toBe(12_000n)
  expect(rules.withGrantRule(base.rules, rule).cycleGrant).toBe(12_000n)
})

test('closing three cycles carries each balance into the next', () => {
  const one = w.closeCycle(base)
  const two = w.closeCycle(cycles.nextCycle(base, one))
  const three = w.closeCycle(cycles.nextCycle(cycles.nextCycle(base, one), two))
  expect(cycles.closeCycles(base, 1n)).toStrictEqual(one)
  expect(cycles.closeCycles(base, 3n)).toStrictEqual(three)
  expect(cycles.closeCycles(base, 0n)).toStrictEqual(one)
})

for (const name of Object.keys(PROPERTIES)) {
  test(name, () => {
    checkProperty(port, name)
  })
}

test('the golden file holds cases', () => {
  expect(goldenCases.length).toBeGreaterThan(0)
})

for (const c of goldenCases) {
  test(`golden: ${c.name}`, () => {
    const { actual, expected } = goldenOutcome(port, c)
    expect(actual).toStrictEqual(expected)
  })
}

for (const each of walletModules) {
  test(
    `Node and Lean agree on ${each.module}`,
    async () => {
      const source = path.join(repoRoot, each.file)
      const astFile = path.join(repoRoot, each.ast)
      const result = await runEndToEnd({ source, astFile, leanProject, runs: 300, seed: 1, nodes: ['node', 'node22'] })
      expect(result.cases).toBeGreaterThan(0)
      expect(result.disagreements).toEqual([])
    },
    LEAN_TIMEOUT,
  )
}

test(
  'zodac verify exits 0 and reports every function of the four wallet modules proven',
  () => {
    // A report left by an earlier run must not pass for this one; the margin covers coarse file timestamps.
    const started = Date.now() - 1000
    // Only the wallet's modules: the others are verified by their own tests.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-wallet-config-'))
    const config = path.join(dir, 'zodac.config.json')
    const entries = walletEntries.map((entry) => ({ ...entry, file: path.join(repoRoot, entry.file) }))
    fs.writeFileSync(config, JSON.stringify({ sourceRoot: repoRoot, lean: leanProject, modules: entries }))
    const cli = path.join(repoRoot, 'packages/cli/src/main.ts')
    // The lock lies beside the config, so this one needs its own.
    const compiled = spawnSync(process.execPath, [cli, 'compile', '--config', config], { cwd: repoRoot, encoding: 'utf8' })
    expect(compiled.status, compiled.stderr).toBe(0)
    const run = spawnSync(process.execPath, [cli, 'verify', '--config', config], { cwd: repoRoot, encoding: 'utf8' })
    fs.rmSync(dir, { recursive: true, force: true })
    expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0)
    for (const each of walletModules) {
      const reportFile = path.join(leanProject, `${each.module.replaceAll('.', '/')}.report.json`)
      expect(fs.statSync(reportFile).mtimeMs).toBeGreaterThanOrEqual(started)
      const functions = (JSON.parse(fs.readFileSync(path.join(repoRoot, each.ast), 'utf8')) as { functions: unknown[] }).functions.length
      expect(JSON.parse(fs.readFileSync(reportFile, 'utf8'))).toMatchObject({ proven: functions, total: functions })
    }
  },
  LEAN_TIMEOUT,
)
