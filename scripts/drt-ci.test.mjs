import { join, relative, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { parseArgs } from '../packages/cli/src/args.ts'
import { loadConfig } from '../packages/cli/src/config.ts'
import { CONFIG, commands, parseOptions } from './drt-ci.mjs'

const root = resolve(import.meta.dirname, '..')

test('commands runs drt on zodac.config.json, then semantics, with the given numbers', () => {
  expect(commands({ runs: 7, programs: 3, semanticsRuns: 5 })).toEqual([
    ['node', 'packages/cli/src/main.ts', 'drt', '--config', 'zodac.config.json', '--runs', '7'],
    ['node', 'packages/cli/src/main.ts', 'semantics', '--programs', '3', '--runs', '5'],
  ])
})

test('the CLI reads the drt command as the project form over every config module, wallet modules included', async () => {
  const [drt, semantics] = commands({ runs: 7, programs: 3, semanticsRuns: 5 }).map(([, , ...args]) => parseArgs(args))
  expect(drt).toEqual({ command: 'project', action: 'drt', config: CONFIG, runs: 7, seed: undefined })
  expect(semantics).toEqual({ command: 'semantics', leanProject: 'lean', programs: 3, runs: 5, seed: undefined })
  const config = await loadConfig(join(root, drt.config))
  expect(config.modules.map((m) => [relative(root, m.file), m.module])).toEqual([
    ['examples/golden/src/purchase.theorem.ts', 'Golden.Purchase'],
    ['examples/golden/src/decision.theorem.ts', 'Golden.Decision'],
    ['examples/golden/src/ledger.theorem.ts', 'Golden.Ledger'],
    ['examples/golden/fixtures/refactored.theorem.ts', 'Acceptance.Refactored'],
    ['examples/golden/src/credit-wallet/money.lean.ts', 'Golden.CreditWallet.Money'],
    ['examples/golden/src/credit-wallet/rules.lean.ts', 'Golden.CreditWallet.Rules'],
    ['examples/golden/src/credit-wallet/wallet.lean.ts', 'Golden.CreditWallet.Wallet'],
    ['examples/golden/src/credit-wallet/cycles.lean.ts', 'Golden.CreditWallet.Cycles'],
  ])
})

test('parseOptions reads every option', () => {
  expect(parseOptions(['--runs', '1000', '--programs', '200', '--semantics-runs', '20'])).toEqual({
    runs: 1000,
    programs: 200,
    semanticsRuns: 20,
  })
})

test('parseOptions rejects a missing option', () => {
  expect(() => parseOptions(['--runs', '1000', '--programs', '200'])).toThrow('--semantics-runs')
})

test('parseOptions rejects a value that is not a positive integer', () => {
  expect(() => parseOptions(['--runs', 'many', '--programs', '200', '--semantics-runs', '20'])).toThrow('--runs')
})
