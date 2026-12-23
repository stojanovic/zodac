import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Value } from '@zodac/codec'
import { compileFile, formatDiagnostic } from '@zodac/frontend'
import fc from 'fast-check'
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { ModuleInputs } from '../src/inputs.ts'
import type { SourceModule } from '../src/project.ts'
import { run } from '../src/runner.ts'
import { type PropertyResult, testProperties } from '../src/test-properties.ts'

const LEAN_TIMEOUT = 600_000
const repoRoot = path.resolve(import.meta.dirname, '../../..')
const lean = path.join(repoRoot, 'lean')
const FIXTURES = 'PropertyRun.Fixtures'
const WALLET = 'Golden.CreditWallet.Properties'

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-test-properties-'))
afterAll(() => fs.rmSync(temporary, { recursive: true, force: true }))

function sh(command: string, args: readonly string[]): void {
  const ended = spawnSync(command, args, { cwd: lean, encoding: 'utf8' })
  if (ended.status !== 0) throw new Error(`${command} ${args.join(' ')}\n${ended.stdout}\n${ended.stderr}`)
}

beforeAll(() => sh('lake', ['build', 'property-run', FIXTURES, WALLET]), LEAN_TIMEOUT)

function walletModules(): readonly SourceModule[] {
  const config = JSON.parse(fs.readFileSync(path.join(repoRoot, 'zodac.config.json'), 'utf8')) as {
    readonly modules: readonly { readonly file: string; readonly module: string }[]
  }
  const entries = config.modules.filter((entry) => entry.module.startsWith('Golden.CreditWallet.'))
  const modules = Object.fromEntries(entries.map((entry) => [entry.file, entry.module]))
  return entries.map(({ file, module }) => {
    const absolute = path.join(repoRoot, file)
    const result = compileFile(absolute, { sourceRoot: repoRoot, modules })
    if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
    return { file: absolute, module, ast: result.module }
  })
}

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
// Every day falls inside the cycle, which no generator can guess field by field.
const walletInputs: ModuleInputs = {
  'Golden.CreditWallet.Wallet.CycleInput': fc.oneof(fc.bigInt({ min: 1n, max: 31n }), fc.constantFrom(1n, 2n, 400n)).chain(cycle),
}

test(
  'every listed wallet property passes at 300 runs, with at least 90% of the inputs meeting its assumptions',
  async () => {
    const file = path.join(repoRoot, 'roadmap/zodac-phase-5.registries/Golden/CreditWallet/Properties.registry.json')
    const registry = JSON.parse(fs.readFileSync(file, 'utf8')) as { readonly properties: readonly { readonly theorem: string }[] }
    const theorems = registry.properties.map((property) => property.theorem)
    expect(theorems).toHaveLength(23)
    const results = await testProperties({ lean, module: WALLET, modules: walletModules(), theorems, runs: 300, seed: 20261222, inputs: walletInputs })
    expect(Object.keys(results)).toEqual(theorems)
    for (const [theorem, result] of Object.entries(results)) {
      expect(result, theorem).toMatchObject({ status: 'passed', cases: 300, unreached: [] })
      expect(result.met, theorem).toBeGreaterThanOrEqual(270)
    }
  },
  LEAN_TIMEOUT,
)

test(
  'statements Lean cannot evaluate are not tested, with the reason, beside one that passes',
  async () => {
    const theorems = ['function_binder', 'unbounded_conclusion', 'implemented_by_override', 'brand_binder']
    const results = await testProperties({ lean, module: FIXTURES, modules: [], theorems, runs: 100, seed: 1 })
    for (const theorem of theorems.slice(0, 3)) {
      expect(results[theorem], theorem).toMatchObject({ status: 'not-tested', met: 0 })
      expect((results[theorem] as { reason: string }).reason.length, theorem).toBeGreaterThan(0)
    }
    expect(results['brand_binder']).toEqual({ status: 'passed', cases: 100, met: 100, unreached: [] })
  },
  LEAN_TIMEOUT,
)

test(
  'a type no input can stand for leaves its property not tested, and the others still run',
  async () => {
    const theorems = ['nested_option', 'nested_nat', 'list_brand', 'remainder_brand', 'two_instances']
    const results = await testProperties({ lean, module: FIXTURES, modules: [], theorems, runs: 100, seed: 1 })
    expect(results['nested_option']).toMatchObject({ status: 'not-tested', reason: expect.stringContaining('one value in JSON') as string })
    for (const theorem of ['nested_nat', 'list_brand']) {
      expect(results[theorem], theorem).toMatchObject({ status: 'not-tested', reason: expect.stringContaining('no input could be drawn') as string })
    }
    for (const theorem of ['remainder_brand', 'two_instances']) expect(results[theorem], theorem).toMatchObject({ status: 'passed', met: 100 })
  },
  LEAN_TIMEOUT,
)

test(
  'inputs for a name no property takes are an error, not ignored',
  async () => {
    const listed = { lean, module: FIXTURES, modules: [], theorems: ['brand_binder'], runs: 10, seed: 1 }
    await expect(testProperties({ ...listed, inputs: { 'PropertyRun.Small': fc.constant(1n) } })).rejects.toThrow(/name PropertyRun\.Small/)
  },
  LEAN_TIMEOUT,
)

test(
  'a listed theorem the module does not have is an error that names it',
  async () => {
    const listed = { lean, module: FIXTURES, modules: [], theorems: ['nat_binder', 'gone'], runs: 10, seed: 1 }
    await expect(testProperties(listed)).rejects.toThrow(/PropertyRun\.Fixtures has no theorem gone/)
  },
  LEAN_TIMEOUT,
)

/** No committed module holds a false statement, so this builds `FalseClaim` beside links to the project's own build. */
function falseClaim(name: string, text: string): string {
  const project = path.join(temporary, name)
  const library = '.lake/build/lib/lean'
  fs.mkdirSync(path.join(project, library), { recursive: true })
  fs.symlinkSync(path.join(lean, '.lake/build/bin'), path.join(project, '.lake/build/bin'))
  fs.symlinkSync(path.join(lean, 'lean-toolchain'), path.join(project, 'lean-toolchain'))
  for (const entry of fs.readdirSync(path.join(lean, library))) fs.symlinkSync(path.join(lean, library, entry), path.join(project, library, entry))
  const source = path.join(project, 'FalseClaim.lean')
  fs.writeFileSync(source, text)
  sh('lake', ['env', 'lean', `--root=${project}`, '-o', path.join(project, library, 'FalseClaim.olean'), source])
  return project
}

test(
  'a counterexample found before the time limit is reported with the timeout',
  () => {
    const project = falseClaim('slow', 'def spin : Nat → Bool\n  | 0 => true\n  | n + 1 => spin n\ntheorem idle (n : Nat) : spin n = false := sorry\n')
    const [result] = run({ lean: project, module: 'FalseClaim', requests: new Map([['idle', [[3n], [10n ** 15n], [1n]]]]) })
    expect(result).toMatchObject({ status: 'timeout', inputs: 1, failed: 1, input: [{ $bigint: '1000000000000000' }] })
    expect(result?.counterexample?.input).toEqual([{ $bigint: '3' }])
  },
  LEAN_TIMEOUT,
)

test(
  'a false statement is failed, with an input that refutes it',
  async () => {
    const project = falseClaim('false', 'theorem below_five (n : Int) (h : 0 ≤ n) : n < 5 := sorry\n')
    const { below_five: result } = await testProperties({ lean: project, module: 'FalseClaim', modules: [], theorems: ['below_five'], runs: 100, seed: 1 })
    if (result?.status !== 'failed') throw new Error(`expected a failure, got ${JSON.stringify(result)}`)
    const [n] = result.counterexample.input as [{ readonly $bigint: string }]
    expect(BigInt(n.$bigint)).toBeGreaterThanOrEqual(5n)
    expect(result.counterexample.conjunct).toBe('n < 5')
  },
  LEAN_TIMEOUT,
)

// The verdict for one theorem, given the line a stand-in for the Lean program answers with.
async function verdictOn(line: object, exit = 0): Promise<PropertyResult | undefined> {
  const project = fs.mkdtempSync(path.join(temporary, 'stub-'))
  const bin = path.join(project, '.lake/build/bin')
  fs.mkdirSync(bin, { recursive: true })
  const described = { theorem: 't', statement: '', spec: { binders: [], hypotheses: [], types: [] } }
  const counts = { inputs: 100, held: 0, failed: 0, noPremise: 0, invalid: 0, hypotheses: [], conjuncts: [{ text: 'c', reached: 1 }] }
  const answers = { describe: described, run: { theorem: 't', status: 'tested', ...counts, ...line } }
  const script = `#!${process.execPath}
const mode = process.argv[2]
console.log(JSON.stringify(${JSON.stringify(answers)}[mode]))
process.exitCode = mode === 'run' ? ${exit} : 0
`
  fs.writeFileSync(path.join(bin, 'property-run'), script, { mode: 0o755 })
  return (await testProperties({ lean: project, module: 'M', modules: [], theorems: ['t'], runs: 100, seed: 1 }))['t']
}

const counterexample = { input: [], conjunct: 'c', sides: '' }

test('a counterexample is failed whatever else went wrong', async () => {
  const failed = { status: 'failed', cases: 100, met: 1, counterexample }
  expect(await verdictOn({ failed: 1, invalid: 99, counterexample })).toEqual(failed)
  expect(await verdictOn({ failed: 1, counterexample })).toEqual(failed)
  expect(await verdictOn({ status: 'timeout', failed: 1, counterexample }, 3)).toEqual(failed)
  await expect(verdictOn({ failed: 1, held: 99 })).rejects.toThrow(/without a counterexample/)
})

test('exactly 10% of the inputs meeting the assumptions is enough, one fewer is not', async () => {
  expect(await verdictOn({ held: 10 })).toEqual({ status: 'passed', cases: 100, met: 10, unreached: [] })
  expect(await verdictOn({ held: 9 })).toEqual({
    status: 'not-tested',
    reason: 'only 9 of 100 inputs met the assumptions, fewer than 10%',
    cases: 100,
    met: 9,
  })
})

test('one unreadable input, a timeout, no judged input or an unknown status is not tested', async () => {
  expect(await verdictOn({ held: 99, invalid: 1, firstInvalid: 'too big' })).toMatchObject({
    status: 'not-tested',
    reason: 'Lean could not read 1 of 100 inputs: too big',
  })
  expect(await verdictOn({ status: 'timeout', input: [{ $bigint: '9' }], held: 50 }, 3)).toMatchObject({
    status: 'not-tested',
    reason: 'Lean passed its time limit on the input [{"$bigint":"9"}]',
  })
  expect(await verdictOn({ status: 'untested' })).toMatchObject({ status: 'not-tested', met: 0 })
  expect(await verdictOn({ status: 'untested', inputs: 0 })).toMatchObject({ status: 'not-tested', cases: 0 })
  expect(await verdictOn({ status: 'partly', held: 100 })).toMatchObject({ status: 'not-tested', reason: 'Lean reports the status partly' })
})

test('a passed property names the conjuncts no input reached', async () => {
  const conjuncts = [
    { text: 'a', reached: 3 },
    { text: 'b', reached: 0 },
  ]
  expect(await verdictOn({ held: 100, conjuncts })).toEqual({ status: 'passed', cases: 100, met: 100, unreached: ['b'] })
})
