import { describe, test, expect } from 'vitest'
import { lakeAllowedRule, lakeDependencyRule } from '../../src/rules/lean-toolchain.mjs'

const split = (command) => command.split(' ')
const allows = (command) => lakeAllowedRule.matchSegment(split(command))
const asks = (command) => lakeDependencyRule.matchSegment(split(command))

describe('lakeAllowedRule', () => {
  test.each([
    'lake build',
    'lake build Zodac.Semantics.Eval',
    'lake -v build',
    'lake env lean Zodac/Foo.lean',
    'lake test',
    'lake lint',
    'lake clean',
    'lake exe drt --seed 1',
    'lake script list',
    'lake --version',
    'lake query',
  ])('%s -> allow', (command) => {
    expect(allows(command)).toBe(true)
  })

  test.each([
    'lake env rm -rf x',
    'lake env',
    'lake update',
    'lake exe cache get',
    'lake script run x',
    'lake new foo',
    'lake upload v1',
    'lake',
    'lean --run x.lean',
  ])('%s is not auto-allowed', (command) => {
    expect(allows(command)).toBe(false)
  })
})

describe('lakeDependencyRule', () => {
  test.each([
    'lake update',
    'lake update mathlib',
    'lake exe cache get',
    'lake new foo',
    'lake init foo',
    'elan default leanprover/lean4:v4.37.0',
    'elan toolchain install stable',
    'elan self update',
  ])('%s -> ask', (command) => {
    expect(asks(command)).toBe(true)
  })

  test.each(['lake build', 'elan show', 'elan --version', 'elan which lean'])('%s does not ask', (command) => {
    expect(asks(command)).toBe(false)
  })
})
