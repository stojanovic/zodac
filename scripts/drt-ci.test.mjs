import { expect, test } from 'vitest'
import { commands, parseOptions } from './drt-ci.mjs'

test('commands lists the golden, decision, ledger, refactored and semantics runs with the given numbers', () => {
  expect(commands({ runs: 7, programs: 3, semanticsRuns: 5 })).toEqual([
    ['node', 'packages/cli/src/main.ts', 'drt', 'examples/golden/src/purchase.theorem.ts', '--module', 'Golden.Purchase', '--runs', '7'],
    ['node', 'packages/cli/src/main.ts', 'drt', 'examples/golden/src/decision.theorem.ts', '--module', 'Golden.Decision', '--runs', '7'],
    ['node', 'packages/cli/src/main.ts', 'drt', 'examples/golden/src/ledger.theorem.ts', '--module', 'Golden.Ledger', '--runs', '7'],
    ['node', 'packages/cli/src/main.ts', 'drt', 'examples/golden/fixtures/refactored.theorem.ts', '--module', 'Acceptance.Refactored', '--runs', '7'],
    ['node', 'packages/cli/src/main.ts', 'semantics', '--programs', '3', '--runs', '5'],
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
