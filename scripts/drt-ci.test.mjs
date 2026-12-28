import { join, relative, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { parseArgs } from '../packages/cli/src/args.ts'
import { loadConfig } from '../packages/cli/src/config.ts'
import { CONFIG, commands, parseOptions, runAll } from './drt-ci.mjs'

const root = resolve(import.meta.dirname, '..')
const numbers = { runs: 7, programs: 3, semanticsRuns: 5 }
const BASE = 'c04c7d8000000000000000000000000000000000'

test('commands runs drt, semantics, the random programs, test, mutate and last verify', () => {
  expect(commands(numbers)).toEqual([
    ['node', 'packages/cli/src/main.ts', 'drt', '--config', 'zodac.config.json', '--runs', '7'],
    ['node', 'packages/cli/src/main.ts', 'semantics', '--programs', '3', '--runs', '5'],
    ['node', 'packages/cli/src/programs/main.ts', 'check'],
    ['node', 'packages/cli/src/main.ts', 'test', '--config', 'zodac.config.json'],
    ['node', 'packages/cli/src/main.ts', 'mutate', '--config', 'zodac.config.json'],
    ['node', 'packages/cli/src/main.ts', 'verify', '--config', 'zodac.config.json'],
  ])
})

test('commands gives the base to mutate and verify', () => {
  expect(commands({ ...numbers, base: BASE }).slice(2)).toEqual([
    ['node', 'packages/cli/src/programs/main.ts', 'check'],
    ['node', 'packages/cli/src/main.ts', 'test', '--config', 'zodac.config.json'],
    ['node', 'packages/cli/src/main.ts', 'mutate', '--config', 'zodac.config.json', '--base', BASE],
    ['node', 'packages/cli/src/main.ts', 'verify', '--config', 'zodac.config.json', '--base', BASE],
  ])
})

test('commands with a weekly seed samples 2000 new programs, gives the seed to test and mutate, and mutates at 1000 runs', () => {
  expect(commands({ ...numbers, weeklySeed: 42 }).slice(2)).toEqual([
    ['node', 'packages/cli/src/programs/main.ts', 'sample', '--programs', '2000', '--seed', '42'],
    ['node', 'packages/cli/src/main.ts', 'test', '--config', 'zodac.config.json', '--seed', '42'],
    ['node', 'packages/cli/src/main.ts', 'mutate', '--config', 'zodac.config.json', '--runs', '1000', '--seed', '42'],
    ['node', 'packages/cli/src/main.ts', 'verify', '--config', 'zodac.config.json'],
  ])
})

test('runAll runs every command after a failure and reports that one failed', () => {
  const ran = []
  const run = (command) => {
    ran.push(command)
    return command !== 'drt'
  }
  expect(runAll(['drt', 'mutate', 'verify'], run)).toBe(false)
  expect(ran).toEqual(['drt', 'mutate', 'verify'])
  expect(runAll(['mutate', 'verify'], run)).toBe(true)
})

test('the CLI accepts the zodac commands, and drt is the project form over every config module, wallet modules included', async () => {
  const parsed = commands({ ...numbers, base: BASE, weeklySeed: 42 })
    .filter(([, script]) => script === 'packages/cli/src/main.ts')
    .map(([, , ...args]) => parseArgs(args))
  const [drt, semantics, properties, mutate, verify] = parsed
  expect(drt).toEqual({ command: 'project', action: 'drt', config: CONFIG, runs: 7, seed: undefined })
  expect(semantics).toEqual({ command: 'semantics', leanProject: 'lean', programs: 3, runs: 5, seed: undefined })
  expect(properties).toEqual({ command: 'project', action: 'test', config: CONFIG, runs: 1000, seed: 42 })
  expect(mutate).toEqual({ command: 'project', action: 'mutate', config: CONFIG, base: BASE, module: undefined, runs: 1000, seed: 42 })
  expect(verify).toEqual({ command: 'project', action: 'verify', config: CONFIG, base: BASE, json: false })
  const config = await loadConfig(join(root, drt.config))
  expect(config.modules.map((m) => [relative(root, m.file), m.module])).toEqual([
    ['packages/stdlib/src/calendar.theorem.ts', 'Zodac.Calendar'],
    ['examples/golden/src/purchase.theorem.ts', 'Golden.Purchase'],
    ['examples/golden/src/decision.theorem.ts', 'Golden.Decision'],
    ['examples/golden/src/ledger.theorem.ts', 'Golden.Ledger'],
    ['examples/golden/fixtures/refactored.theorem.ts', 'Acceptance.Refactored'],
    ['examples/golden/fixtures/pay-rules.theorem.ts', 'Acceptance.PayRules'],
    ['examples/golden/fixtures/pay-periods.theorem.ts', 'Acceptance.PayPeriods'],
    ['examples/golden/src/credit-wallet/money.lean.ts', 'Golden.CreditWallet.Money'],
    ['examples/golden/src/credit-wallet/rules.lean.ts', 'Golden.CreditWallet.Rules'],
    ['examples/golden/src/credit-wallet/wallet.lean.ts', 'Golden.CreditWallet.Wallet'],
    ['examples/golden/src/credit-wallet/cycles.lean.ts', 'Golden.CreditWallet.Cycles'],
  ])
})

test('parseOptions reads every option', () => {
  const required = ['--runs', '1000', '--programs', '200', '--semantics-runs', '20']
  const read = { runs: 1000, programs: 200, semanticsRuns: 20 }
  expect(parseOptions(required)).toEqual({ ...read, base: undefined, weekly: false })
  expect(parseOptions([...required, '--base', BASE, '--weekly'])).toEqual({ ...read, base: BASE, weekly: true })
})

test.each(['', '0'.repeat(40)])("parseOptions reads --base '%s', a push without an earlier commit, as no base", (base) => {
  expect(parseOptions(['--runs', '1', '--programs', '1', '--semantics-runs', '1', '--base', base]).base).toBeUndefined()
})

test('parseOptions rejects a missing option', () => {
  expect(() => parseOptions(['--runs', '1000', '--programs', '200'])).toThrow('--semantics-runs')
})

test('parseOptions rejects a value that is not a positive integer', () => {
  expect(() => parseOptions(['--runs', 'many', '--programs', '200', '--semantics-runs', '20'])).toThrow('--runs')
})
