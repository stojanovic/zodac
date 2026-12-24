import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, onTestFinished, test, vi } from 'vitest'
import { parseConfig } from '../src/config.ts'
import { drt, drtProject } from '../src/drt.ts'
import { stubPathWithoutNode22 } from './lean-project.ts'

const root = resolve(import.meta.dirname, '../../..')

function captured(stream: NodeJS.WriteStream) {
  const spy = vi.spyOn(stream, 'write').mockImplementation(() => true)
  return () => {
    const printed = spy.mock.calls.map(([chunk]) => String(chunk)).join('')
    spy.mockRestore()
    return printed
  }
}

test('drt --config compares a module that imports another, which the single-file form rejects', { timeout: 600_000 }, async () => {
  const config = parseConfig(
    {
      sourceRoot: '.',
      lean: 'lean',
      modules: [
        { file: 'examples/golden/src/credit-wallet/money.lean.ts', module: 'Golden.CreditWallet.Money', mustProve: true },
        { file: 'examples/golden/src/credit-wallet/rules.lean.ts', module: 'Golden.CreditWallet.Rules', mustProve: true },
      ],
    },
    root,
  )
  const rules = join(root, 'examples/golden/src/credit-wallet/rules.lean.ts')
  const single = drt({ command: 'drt', file: rules, module: 'Golden.CreditWallet.Rules', leanProject: config.lean, runs: 5, seed: 1 })
  await expect(single).rejects.toThrow('no Lean module configured')

  const out = captured(process.stdout)
  const err = captured(process.stderr)
  const code = await drtProject(config, { runs: 5, seed: 1 })
  const printed = out()
  const errors = err()
  expect(code, printed + errors).toBe(0)
  const rulesOutput = printed.slice(printed.indexOf('module Golden.CreditWallet.Rules\n'))
  expect(printed).toMatch(/^module Golden\.CreditWallet\.Money\nseed 1\n/)
  expect(rulesOutput).toMatch(/^module Golden\.CreditWallet\.Rules\nseed 1\n(\w+: \d+ cases agree\n)+$/)
  expect(existsSync(join(root, 'lean/Golden/CreditWallet/Rules.regressions.json'))).toBe(false)
})

test('drt agrees on the golden example and writes no regression file', { timeout: 600_000 }, async () => {
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const code = await drt({
    command: 'drt',
    file: join(root, 'examples/golden/src/purchase.theorem.ts'),
    module: 'Golden.Purchase',
    leanProject: join(root, 'lean'),
    runs: 20,
    seed: 1,
  })
  const printed = stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  stdout.mockRestore()
  expect(code, printed).toBe(0)
  expect(printed).toContain('seed 1\n')
  expect(printed).toMatch(/^decideRequest: \d+ cases agree$/m)
  expect(printed).toMatch(/^decideMonth: \d+ cases agree$/m)
  expect(existsSync(join(root, 'lean/Golden/Purchase.regressions.json'))).toBe(false)
})

test('drt --config compiles an import from its current source instead of reading an AST from the Lean project', { timeout: 600_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-drt-test-'))
  writeFileSync(join(dir, 'base.lean.ts'), 'export function twice(a: bigint): bigint {\n  return a * 2n\n}\n')
  writeFileSync(join(dir, 'top.lean.ts'), "import { twice } from './base.lean.ts'\nexport function four(a: bigint): bigint {\n  return twice(twice(a))\n}\n")
  onTestFinished(() => rmSync(join(root, 'lean/Tmp'), { recursive: true, force: true }))
  // No Tmp/Base.ast.json exists in the Lean project, so only an in-memory compile of base.lean.ts can supply it.
  const modules = [
    { file: 'base.lean.ts', module: 'Tmp.Base', mustProve: true },
    { file: 'top.lean.ts', module: 'Tmp.Top', mustProve: true },
  ]
  const config = parseConfig({ sourceRoot: '.', lean: join(root, 'lean'), modules }, dir)
  const stdout = captured(process.stdout)
  const stderr = captured(process.stderr)
  const code = await drtProject(config, { runs: 5, seed: 1 })
  const printed = stdout() + stderr()
  expect(code, printed).toBe(0)
  expect(printed).toMatch(/^four: \d+ cases agree$/m)
  expect(readdirSync(join(root, 'lean/Tmp')).toSorted()).toEqual(['Base.drt.json', 'Top.drt.json'])
  expect(JSON.parse(readFileSync(join(root, 'lean/Tmp/Top.drt.json'), 'utf8'))).toMatchObject({
    version: 1,
    module: 'Tmp.Top',
    seed: 1,
    runs: 5,
    nodes: ['node', 'node22'].map((name) => execFileSync(name, ['--version'], { encoding: 'utf8' }).trim()),
    functions: { four: { disagreements: 0 } },
  })
})

test('without node22, drt --config says so once and saves only the version it compared with', { timeout: 600_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-drt-test-'))
  writeFileSync(join(dir, 'one.lean.ts'), 'export function twice(a: bigint): bigint {\n  return a * 2n\n}\n')
  writeFileSync(join(dir, 'two.lean.ts'), 'export function thrice(a: bigint): bigint {\n  return a * 3n\n}\n')
  onTestFinished(() => rmSync(join(root, 'lean/TmpOneNode'), { recursive: true, force: true }))
  const modules = [
    { file: 'one.lean.ts', module: 'TmpOneNode.One', mustProve: true },
    { file: 'two.lean.ts', module: 'TmpOneNode.Two', mustProve: true },
  ]
  const config = parseConfig({ sourceRoot: '.', lean: join(root, 'lean'), modules }, dir)
  stubPathWithoutNode22()
  const version = execFileSync('node', ['--version'], { encoding: 'utf8' }).trim()
  const note = `note: compared with Node ${version} only, because there is no node22 on the PATH\n`
  const stdout = captured(process.stdout)
  const stderr = captured(process.stderr)
  const code = await drtProject(config, { runs: 5, seed: 1 })
  const printed = stdout()
  expect(code, printed + stderr()).toBe(0)
  expect(printed.startsWith(`${note}module TmpOneNode.One\nseed 1\n`), printed).toBe(true)
  expect(printed.split(note)).toHaveLength(2)
  for (const name of ['One', 'Two']) {
    expect(JSON.parse(readFileSync(join(root, `lean/TmpOneNode/${name}.drt.json`), 'utf8'))).toMatchObject({ nodes: [version] })
  }
})

test('without node22, drt on a single file says so before the comparison', { timeout: 600_000 }, async () => {
  stubPathWithoutNode22()
  const stdout = captured(process.stdout)
  const file = join(root, 'examples/golden/src/purchase.theorem.ts')
  const code = await drt({ command: 'drt', file, module: 'Golden.Purchase', leanProject: join(root, 'lean'), runs: 5, seed: 1 })
  const printed = stdout()
  expect(code, printed).toBe(0)
  expect(printed).toMatch(/^note: compared with Node v\S+ only, because there is no node22 on the PATH\nseed 1\n(\w+: \d+ cases agree\n)+$/)
})

test('drt --config skips a module that declares only types and exits 0 for it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-drt-test-'))
  writeFileSync(join(dir, 'pair.theorem.ts'), 'export type Pair = { readonly left: bigint; readonly right: bigint }\n')
  const config = parseConfig({ sourceRoot: '.', lean: join(root, 'lean'), modules: [{ file: 'pair.theorem.ts', module: 'Pair', mustProve: true }] }, dir)
  const stdout = captured(process.stdout)
  const code = await drtProject(config, { runs: 5, seed: 1 })
  const printed = stdout()
  expect(code, printed).toBe(0)
  expect(printed).toContain('Pair declares no functions, so there is nothing to compare')
})

test('drt refuses a file with no functions instead of reporting agreement on nothing', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'zodac-drt-test-')), 'empty.theorem.ts')
  writeFileSync(file, 'export type Pair = { readonly left: bigint; readonly right: bigint }\n')
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  const code = await drt({ command: 'drt', file, module: 'Empty', leanProject: join(root, 'lean'), runs: 20, seed: 1 })
  const printed = stderr.mock.calls.map(([chunk]) => String(chunk)).join('')
  stderr.mockRestore()
  expect(code, printed).toBe(2)
  expect(printed).toContain('declares no functions')
})
