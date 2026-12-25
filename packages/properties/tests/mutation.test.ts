import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Value } from '@zodac/codec'
import { type AstFunction, type AstModule, compileFile, formatDiagnostic } from '@zodac/frontend'
import fc from 'fast-check'
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { ModuleInputs } from '../src/inputs.ts'
import { type SourceMutant, sourceMutants } from '../src/mutants.ts'
import { BaselineError, changedTypes, checkFunctions, mutateModule, type MutationResult, type PropertyFile } from '../src/mutation.ts'
import type { SourceModule } from '../src/project.ts'

const LEAN_TIMEOUT = 600_000
const SEED = 20261222
const repoRoot = path.resolve(import.meta.dirname, '../../..')
const lean = path.join(repoRoot, 'lean')
const PROPERTIES = 'Golden.CreditWallet.Properties'
const WALLET = 'Golden.CreditWallet.Wallet'
const RULES = 'Golden.CreditWallet.Rules'
const MONEY = 'Golden.CreditWallet.Money'

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-test-mutation-'))
afterAll(() => fs.rmSync(temporary, { recursive: true, force: true }))

function sh(command: string, args: readonly string[]): void {
  const ended = spawnSync(command, args, { cwd: lean, encoding: 'utf8' })
  if (ended.status !== 0) throw new Error(`${command} ${args.join(' ')}\n${ended.stdout}\n${ended.stderr}`)
}

function compiled(root: string, sources: Readonly<Record<string, string>>): readonly SourceModule[] {
  return Object.entries(sources).map(([source, module]) => {
    const file = path.join(root, source)
    const result = compileFile(file, { sourceRoot: root, modules: sources })
    if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
    return { file, module, ast: result.module }
  })
}

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(repoRoot, file), 'utf8'))

const walletModules = compiled(
  repoRoot,
  Object.fromEntries(
    ['Money', 'Rules', 'Wallet', 'Cycles'].map((name) => [`examples/golden/src/credit-wallet/${name.toLowerCase()}.lean.ts`, `Golden.CreditWallet.${name}`]),
  ),
)
const sourceOf = (module: string) => fs.readFileSync(walletModules.find((each) => each.module === module)?.file as string, 'utf8')

const registry = readJson('lean/Golden/CreditWallet/Properties.registry.json') as {
  readonly checks: readonly string[]
  readonly properties: readonly { readonly theorem: string }[]
}
const { checks } = registry
const walletProperties: PropertyFile = {
  module: PROPERTIES,
  covers: walletModules.map((each) => each.module),
  theorems: registry.properties.map((property) => property.theorem),
}
const wallet = { lean, modules: walletModules, properties: [walletProperties], checks, seed: SEED }

const MAX_AMOUNT = 1_000_000_000n
const amount = fc.oneof(
  { arbitrary: fc.bigInt({ min: 0n, max: 20n }).map((n) => n * 500n), weight: 6 },
  { arbitrary: fc.bigInt({ min: 0n, max: 5n }), weight: 2 },
  { arbitrary: fc.bigInt({ min: 0n, max: MAX_AMOUNT }), weight: 1 },
  { arbitrary: fc.constantFrom(MAX_AMOUNT, MAX_AMOUNT - 1n), weight: 1 },
)
const cycle = (cycleLength: bigint): fc.Arbitrary<Value> => {
  const day = fc.oneof(fc.bigInt({ min: 0n, max: cycleLength - 1n }), fc.constantFrom(0n, cycleLength - 1n))
  return fc.record({
    rules: fc.record({
      cycleGrant: amount,
      carryOverCap: amount,
      carryOverLastDay: fc.option(day, { nil: null, freq: 5 }),
      overdraftAllowed: fc.boolean(),
      overdraftLimit: amount,
    }),
    previousBalance: fc.tuple(amount, fc.boolean()).map(([n, isDebt]) => (isDebt ? -n : n)),
    cycleLength: fc.constant(cycleLength),
    activeFrom: day,
    spends: fc.array(fc.record({ day, amount }), { maxLength: 6 }),
    today: day,
  })
}
const walletInputs: ModuleInputs = {
  [`${WALLET}.CycleInput`]: fc.oneof(fc.bigInt({ min: 1n, max: 31n }), fc.constantFrom(1n, 2n, 400n)).chain(cycle),
}

const total = ({ scores }: MutationResult) => [scores.rules, scores.checks].flatMap((score) => Object.values(score)).reduce((a, b) => a + b, 0)

beforeAll(() => sh('lake', ['build', 'property-run', PROPERTIES, 'Golden.Ledger.Properties']), LEAN_TIMEOUT)

type Variant = { readonly name: string; readonly ts: readonly [file: string, from: string, to: string]; readonly caughtBy: string }

test(
  'the six known bugs of the wallet are each killed by the theorem they name',
  async () => {
    const text = sourceOf(WALLET)
    const variants = readJson('examples/golden/fixtures/credit-wallet-variants.json') as readonly Variant[]
    expect(variants).toHaveLength(6)
    const mutants = variants.map(({ name, ts: [file, from, to] }): SourceMutant => {
      expect([file, text.split(from).length], name).toEqual(['wallet.lean.ts', 2])
      const start = text.indexOf(from)
      const before = text.slice(0, start)
      const fn = [...before.matchAll(/^export function (\w+)/gm)].at(-1)?.[1] as string
      return { operator: 'branch', line: before.split('\n').length, column: 1, label: name, to, start, end: start + from.length, fn }
    })
    const result = await mutateModule({ ...wallet, module: WALLET, runs: 300, mutants })

    expect(result.scores.rules).toEqual({ killed: 6, survived: 0, notTested: 0, invalid: 0, rejected: 0 })
    expect(total(result)).toBe(6)
    for (const { name, caughtBy } of variants) {
      const killers = result.kills.filter((kill) => kill.change === name).map((kill) => kill.theorem)
      const named = caughtBy.split(' / ').map((theorem) => `Golden.CreditWallet.${theorem}`)
      expect(
        killers.some((theorem) => named.includes(theorem)),
        `${name} is killed by ${killers.join(', ')}`,
      ).toBe(true)
    }
    // Every listed property is counted, one that kills nothing included.
    expect(Object.keys(result.killsByProperty)).toEqual(walletProperties.theorems.map((theorem) => `Golden.CreditWallet.${theorem}`))
    expect(Object.values(result.killsByProperty).reduce((a, b) => a + b, 0)).toBe(result.kills.length)
    expect(result.killsByProperty['Golden.CreditWallet.ruleGrant_capped_le']).toBe(0)
  },
  LEAN_TIMEOUT,
)

test(
  'the survivors of the rules each have a source line, and a check is scored apart',
  async () => {
    const text = sourceOf(RULES)
    const mutants = sourceMutants('rules.lean.ts', text).filter((mutant) => ['spendFloor', 'isValidLastDay', 'ruleGrant'].includes(mutant.fn))
    // As a check, withGrantRule reaches ruleGrant, which only the statements Lean prints keep in the rules score.
    const result = await mutateModule({ ...wallet, checks: [...checks, `${RULES}.withGrantRule`], module: RULES, runs: 200, mutants })
    expect(total(result)).toBe(mutants.length)
    expect([...result.survivors, ...result.kills].map((each) => each.function)).toContain('ruleGrant')
    expect(result.scores.rules.killed).toBeGreaterThan(0)
    expect(result.scores.rules.invalid + result.scores.checks.invalid).toBe(0)
    for (const { file, line, column, function: fn, change, score } of [...result.survivors, ...result.kills]) {
      expect(file).toBe('examples/golden/src/credit-wallet/rules.lean.ts')
      const changed = change.startsWith('drop ') ? change.slice('drop '.length) : change.slice(0, change.indexOf(' -> '))
      expect(text.split('\n')[line - 1]?.slice(column - 1, column - 1 + changed.length), change).toBe(changed)
      expect(score, fn).toBe(fn === 'isValidLastDay' ? 'checks' : 'rules')
    }
    expect(result.survivors).toHaveLength(result.scores.rules.survived + result.scores.checks.survived)
  },
  LEAN_TIMEOUT,
)

test(
  'a kill of a property with several conjuncts names the one that is false',
  async () => {
    const theorem = 'nextCycle_starts_fresh_from_closed_balance'
    const module = 'Golden.CreditWallet.Cycles'
    const mutants = sourceMutants('cycles.lean.ts', sourceOf(module)).filter((mutant) => mutant.fn === 'nextCycle' && mutant.label === '0n -> 1n')
    expect(mutants).toHaveLength(1)
    const result = await mutateModule({ ...wallet, properties: [{ ...walletProperties, theorems: [theorem] }], module, runs: 100, mutants })
    expect(result.kills).toMatchObject([
      {
        theorem: `Golden.CreditWallet.${theorem}`,
        conjunct: '(Golden.CreditWallet.Cycles.nextCycle i r).activeFrom = 0',
        sides: 'left {"$bigint":"1"}, right {"$bigint":"0"}',
      },
    ])
  },
  LEAN_TIMEOUT,
)

test(
  'a property that is false on the unchanged module stops the run',
  async () => {
    // No committed module holds a false statement, so this builds one beside links to the project's own files.
    const project = path.join(temporary, 'false')
    const library = '.lake/build/lib/lean'
    fs.mkdirSync(path.join(project, library), { recursive: true })
    for (const name of ['.lake/build/bin', 'lean-toolchain', 'Golden']) fs.symlinkSync(path.join(lean, name), path.join(project, name))
    for (const entry of fs.readdirSync(path.join(lean, library))) fs.symlinkSync(path.join(lean, library, entry), path.join(project, library, entry))
    const source = path.join(project, 'FalseClaim.lean')
    const claim = `theorem floor_is_zero (r : ${RULES}.PlanRules) : ${RULES}.spendFloor r = 0 := sorry`
    fs.writeFileSync(source, `import ${RULES}\n\n${claim}\n`)
    sh('lake', ['env', 'lean', `--root=${project}`, '-o', path.join(project, library, 'FalseClaim.olean'), source])
    const properties = [{ module: 'FalseClaim', covers: [MONEY, RULES], theorems: ['floor_is_zero'] }]
    const stopped = mutateModule({ ...wallet, lean: project, module: RULES, properties, runs: 200, mutants: [] })
    await expect(stopped).rejects.toThrow(BaselineError)
    await expect(stopped).rejects.toThrow(/floor_is_zero of FalseClaim on the unchanged Golden\.CreditWallet\.Rules is false/)
  },
  LEAN_TIMEOUT,
)

test(
  'a check that lets a negative spend through is killed, which only a near miss can do',
  async () => {
    const labels = ['drop 0n < s.amount', 'drop i.spends.every((s) => isValidSpend(i.cycleLength, s))']
    const mutants = sourceMutants('wallet.lean.ts', sourceOf(WALLET)).filter((mutant) => labels.includes(mutant.label))
    const properties = [{ ...walletProperties, inputs: walletInputs }]
    const result = await mutateModule({ ...wallet, properties, module: WALLET, runs: 3000, mutants })
    expect(result.scores.checks).toEqual({ killed: 2, survived: 0, notTested: 0, invalid: 0, rejected: 0 })
    expect(total(result)).toBe(2)
  },
  LEAN_TIMEOUT,
)

test(
  'a module that compares records can be mutated, though its generated instances are proven with lemmas mutants leave out',
  async () => {
    const module = 'Golden.Ledger'
    const modules = compiled(repoRoot, { 'examples/golden/src/ledger.theorem.ts': module })
    const listed = readJson('lean/Golden/Ledger/Properties.registry.json') as typeof registry
    const properties = [{ module: `${module}.Properties`, covers: [module], theorems: listed.properties.map((property) => property.theorem) }]
    const result = await mutateModule({ lean, module, modules, properties, checks: [], runs: 50, seed: SEED })
    expect(result.scores.rules.killed).toBeGreaterThan(0)
    expect(result.scores.rules.invalid).toBe(0)
  },
  LEAN_TIMEOUT,
)

test(
  'a weaker check of a brand is tried on the values it newly lets through, also inside values an inputs file draws',
  async () => {
    const module = 'Golden.Decision'
    const modules = compiled(repoRoot, { 'examples/golden/src/decision.theorem.ts': module })
    const mutants = sourceMutants('decision.theorem.ts', fs.readFileSync(modules[0]?.file as string, 'utf8')).filter(
      (mutant) => mutant.fn === 'cents' && mutant.label === '> -> >=',
    )
    const ones = fc.record({ id: fc.constant(1n), amount: fc.constant(1n), waived: fc.boolean() })
    const drawn: readonly ModuleInputs[] = [{}, { [`${module}.Request`]: ones }]
    for (const inputs of drawn) {
      const properties = [{ module: `${module}.Properties`, covers: [module], theorems: ['validated_amount_positive'], inputs }]
      const result = await mutateModule({ lean, module, modules, properties, checks: [], runs: 300, seed: SEED, mutants })
      expect(result.scores.rules).toEqual({ killed: 1, survived: 0, notTested: 0, invalid: 0, rejected: 0 })
    }
  },
  LEAN_TIMEOUT,
)

const inWallet = (...names: string[]) => names.map((name) => `${WALLET}.${name}`)

test('the checks score holds the check functions and what only they reach, across modules and through closures', () => {
  const statements = [
    '∀ (i : Wallet.CycleInput), Wallet.isValid i = true → 0 ≤ (Wallet.closeCycle i).balance',
    'Rules.isValidRule r = true → 0 ≤ Rules.ruleGrant r',
  ]
  const found = checkFunctions({ modules: walletModules, checks, statements })
  // isValid reaches isValidSpend only through the closure it hands to `every`.
  const expected = [
    ...inWallet('isValid', 'isValidSpend', 'maxCycleLength', 'maxSpends'),
    `${RULES}.isValidRule`,
    `${RULES}.isValidLastDay`,
    `${MONEY}.isAmount`,
    `${MONEY}.maxAmount`,
  ]
  expect([...found]).toEqual(expect.arrayContaining(expected))
  const rules = [...inWallet('closeCycle', 'sumAmounts', 'countsAgainstCarry', 'withSpend'), `${RULES}.ruleGrant`, `${RULES}.withGrantRule`, `${MONEY}.sumBy`]
  expect(rules.filter((name) => found.has(name))).toEqual([])
})

test('a function a statement also reaches without a check is scored with the rules, a listed check never is', () => {
  const direct = checkFunctions({ modules: walletModules, checks, statements: ['Money.isAmount x = true → 0 ≤ x', 'Wallet.isValid i = true'] })
  expect(direct.has(`${MONEY}.isAmount`)).toBe(false)
  expect(direct.has(`${MONEY}.maxAmount`)).toBe(false)
  expect(direct.has(`${WALLET}.isValid`)).toBe(true)
  expect(direct.has(`${WALLET}.isValidSpend`)).toBe(true)
  expect(checkFunctions({ modules: walletModules, checks: [], statements: [] }).size).toBe(0)
  expect(() => checkFunctions({ modules: walletModules, checks: [`${WALLET}.isValif`], statements: [] })).toThrow(/isValif/)
})

const TWICE = `export function twice(n: bigint): bigint {
  return n + n
}
`
const kill = { theorem: 't', input: [{ $bigint: '1' }], conjunct: 'c', kernel: false }
const held = { status: 'survived', tested: 100 }

type Answer = {
  readonly status: string
  readonly tested?: number
  readonly kills?: readonly object[]
  readonly skipped?: readonly object[]
  readonly reason?: string
}

// The result for a small module, given what a stand-in for the Lean program answers for every mutant, per property file.
// The `sides` of its kills name the function the mutant was limited to.
async function resultOn(answers: readonly Answer[], baseline: Answer = held): Promise<MutationResult> {
  const project = fs.mkdtempSync(path.join(temporary, 'stub-'))
  const bin = path.join(project, '.lake/build/bin')
  fs.mkdirSync(bin, { recursive: true })
  fs.writeFileSync(path.join(project, 'twice.lean.ts'), TWICE)
  const modules = compiled(project, { 'twice.lean.ts': 'Shop.Twice' })
  const byModule = Object.fromEntries(answers.map((answer, k) => [`Shop${k}.Properties`, answer]))
  const described = { theorem: 't', statement: 'Shop.Twice.twice n = 0', spec: { binders: [], hypotheses: [], types: [] } }
  const script = `#!${process.execPath}
const [mode, file] = process.argv.slice(2)
if (mode === 'describe') console.log(${JSON.stringify(JSON.stringify(described))})
else {
  const job = JSON.parse(require('node:fs').readFileSync(file, 'utf8'))
  const answer = ${JSON.stringify(byModule)}[job.properties.module]
  for (const { id, fn } of job.mutants) {
    const { kills, ...rest } = id === 'unchanged' ? ${JSON.stringify(baseline)} : answer
    const sides = fn === undefined ? 'any function' : 'only ' + fn
    console.log(JSON.stringify({ mutant: id, ...rest, kills: kills?.map((kill) => ({ ...kill, sides })) }))
  }
}
`
  fs.writeFileSync(path.join(bin, 'property-run'), script, { mode: 0o755 })
  const properties = Object.keys(byModule).map((module) => ({ module, covers: ['Shop.Twice'], theorems: ['t'] }))
  return mutateModule({ lean: project, module: 'Shop.Twice', modules, properties, runs: 10, seed: 1, checks: [] })
}

const outcomeOf = async (...answers: readonly Answer[]) =>
  Object.entries((await resultOn(answers)).scores.rules).flatMap(([name, n]) => (n > 0 ? [`${name} ${n}`] : []))

test('a mutant that changes the check of a brand changes a type, one inside a function does not', () => {
  const branded = (value: boolean): AstModule => {
    const check = { param: 'n', predicate: { kind: 'bool', value } } as const
    return { version: 5, source: 'small.lean.ts', types: [{ kind: 'brand', name: 'Small', base: { kind: 'int' }, check }], functions: [] }
  }
  expect(changedTypes(branded(false), branded(true))).toEqual(['Small'])
  const small: AstFunction = { name: 'small', params: [], result: { kind: 'bool' }, body: { kind: 'bool', value: true } }
  expect(changedTypes({ ...branded(true), functions: [small] }, branded(true))).toEqual([])
})

test('30 judged inputs are enough for a survivor, 29 or an unknown number are not', async () => {
  expect(await outcomeOf({ status: 'survived', tested: 30 })).toEqual(['survived 1'])
  expect(await outcomeOf({ status: 'survived', tested: 29 })).toEqual(['notTested 1'])
  expect(await outcomeOf({ status: 'survived' })).toEqual(['notTested 1'])
  expect(await outcomeOf({ status: 'untested', tested: 100 })).toEqual(['notTested 1'])
  expect(await outcomeOf()).toEqual(['notTested 1'])
})

test('a mutant Lean could not judge is invalid, even when another property file judged it', async () => {
  expect(await outcomeOf({ status: 'invalid' })).toEqual(['invalid 1'])
  expect(await outcomeOf({ status: 'timeout', tested: 100 })).toEqual(['invalid 1'])
  expect(await outcomeOf(held, { status: 'invalid' })).toEqual(['invalid 1'])
})

test('only a kill the kernel confirmed counts, however few inputs were judged', async () => {
  expect(await outcomeOf({ status: 'killed', tested: 1, kills: [kill] })).toEqual(['killed 1'])
  expect(await outcomeOf({ status: 'timeout', tested: 1, kills: [kill] })).toEqual(['killed 1'])
  for (const [kernel, outcome] of [
    [null, 'invalid 1'],
    [true, 'survived 1'],
  ] as const) {
    const answer: Answer = { status: 'killed', tested: 100, kills: [{ ...kill, kernel }] }
    expect(await outcomeOf(answer)).toEqual([outcome])
    const result = await resultOn([answer])
    expect(result.kills).toEqual([])
    expect(result.killsByProperty).toEqual({ 'Shop0.t': 0 })
  }
})

test('a mutant a theorem newly fails to judge is invalid, and one it never judges is scored by the others', async () => {
  const skipping: Answer = { ...held, skipped: [{ theorem: 't', reason: 'why' }] }
  expect(await outcomeOf(skipping)).toEqual(['invalid 1'])
  expect(await outcomeOf({ ...skipping, status: 'killed', kills: [kill] })).toEqual(['killed 1'])
  expect((await resultOn([held])).unjudged).toEqual({})
  const never = await resultOn([skipping], skipping)
  expect(never.scores.rules.survived).toBe(1)
  expect(never.unjudged).toEqual({ 'Shop0.t': 'why' })
})

test('kills of property files that share a short theorem name are counted apart, the mutant once', async () => {
  const result = await resultOn([held, { status: 'killed', tested: 5, kills: [kill] }, { status: 'killed', tested: 5, kills: [kill] }])
  expect(result.scores.rules.killed).toBe(1)
  expect(result.killsByProperty).toEqual({ 'Shop0.t': 0, 'Shop1.t': 1, 'Shop2.t': 1 })
  const place = { file: 'twice.lean.ts', line: 2, column: 12, function: 'twice', change: '+ -> -', score: 'rules' }
  expect(result.kills).toEqual(
    ['Shop1.t', 'Shop2.t'].map((theorem) => ({ ...place, theorem, input: kill.input, conjunct: kill.conjunct, sides: 'only twice' })),
  )
  expect(result.survivors).toEqual([])
})

test('a counterexample on the unchanged module is a baseline error, confirmed or not, and a baseline that cannot run is another', async () => {
  await expect(resultOn([held], { status: 'killed', kills: [{ ...kill, kernel: null }] })).rejects.toThrow(BaselineError)
  for (const status of ['invalid', 'timeout', 'killed']) {
    const failure = await resultOn([held], { status, reason: 'why' }).catch((error: unknown) => error)
    expect(failure, status).toBeInstanceOf(Error)
    expect(failure, status).not.toBeInstanceOf(BaselineError)
    expect((failure as Error).message, status).toContain(`${status}: why`)
  }
})
