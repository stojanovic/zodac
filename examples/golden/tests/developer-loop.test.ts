import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseRegistry, renderRegistry } from '@zodacjs/governance'
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest'
import { loadConfig } from '../../../packages/cli/src/config.ts'
import { propertyProject } from '../../../packages/cli/src/property.ts'

type Survivor = { file: string; line: number; column: number; function: string; change: string }
type Score = { killed: number; survived: number }
type Mutation = { seed: number; runs: number; scores: { rules: Score; checks: Score }; survivors: Survivor[] }
type Report = {
  modules: { module: string; proven: number; total: number; mutation: object }[]
  properties: { properties: { name: string; status: string; approval: object }[]; problems: string[] }[]
  approvals: { commit: string; approverList: string; notes: string[]; problems: string[] }
}

const TIMEOUT = 600_000
const repoRoot = path.resolve(import.meta.dirname, '../../..')
const main = path.join(repoRoot, 'packages/cli/src/main.ts')
const COPIED = [
  '.gitignore',
  'zodac.config.json',
  'zodac.lock',
  'lean',
  ...['package.json', 'src'].map((part) => `packages/stdlib/${part}`),
  ...['package.json', 'src', 'fixtures'].map((part) => `examples/golden/${part}`),
]
const WALLET = 'examples/golden/src/credit-wallet/wallet.lean.ts'
const MONEY = 'examples/golden/src/credit-wallet/money.lean.ts'
const RULES = 'examples/golden/src/credit-wallet/rules.lean.ts'
const PROPERTIES = 'lean/Golden/CreditWallet/Properties.lean'
const REGISTRY = 'lean/Golden/CreditWallet/Properties.registry.json'
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-developer-loop-'))
const project = path.join(temporary, 'project')
const at = (file: string) => path.join(project, file)
const configFile = at('zodac.config.json')
const read = (file: string) => fs.readFileSync(at(file), 'utf8')

function git(...args: readonly string[]): string {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: project, encoding: 'utf8', env: gitEnv }).trimEnd()
}

function commitAll(message: string): void {
  git('add', '-A')
  git('commit', '-q', '-m', message)
}

function newKey(name: string) {
  const file = path.join(temporary, name)
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', file])
  const publicKey = fs.readFileSync(`${file}.pub`, 'utf8').split(' ').slice(0, 2).join(' ')
  return { file, line: `${name} namespaces="property-approval" ${publicKey}\n` }
}

const [owner, intruder] = [newKey('owner'), newKey('intruder')]

function zodac(...args: readonly string[]) {
  const run = spawnSync(process.execPath, [main, ...args, '--config', configFile], { cwd: project, encoding: 'utf8', env: gitEnv, maxBuffer: 1 << 28 })
  return { status: run.status, stdout: run.stdout, stderr: run.stderr, output: `${run.stdout}\n${run.stderr}` }
}

function compile(): void {
  const run = zodac('compile')
  expect(run.status, run.output).toBe(0)
}

function verifyFails() {
  const run = zodac('verify')
  expect(run.status, run.output).toBe(1)
  return run
}

function verifiedReport(): Report {
  const run = zodac('verify', '--json')
  expect(run.status, run.output).toBe(0)
  return JSON.parse(run.stdout) as Report
}

/** What the summary says is wrong with a property or its registry, without the advice on what to do next. */
function complaints(stdout: string): string[] {
  return [...stdout.matchAll(/^ {2}(\S+: .*?)(?:\. Next: .*)?$/gm)].map((match) => match[1] ?? '')
}

/** Answers yes for the person. `branch` is the one whose approver list decides. */
async function approve(names: readonly string[], { key, branch }: { key: string; branch: string }): Promise<void> {
  const config = await loadConfig(configFile)
  if (config.approvals === undefined) throw new Error('the golden config has no approvals')
  const spies = [process.stdout, process.stderr].map((stream) => vi.spyOn(stream, 'write').mockReturnValue(true))
  let status: number
  let output: string
  try {
    status = await propertyProject(
      { ...config, approvals: { ...config.approvals, branch } },
      { config: configFile, request: { run: 'approve', names, key } },
      { terminal: { interactive: true, ask: () => 'yes' }, now: () => new Date('2026-12-22T12:00:00Z') },
    )
    output = spies.flatMap((spy) => spy.mock.calls.map(([chunk]) => String(chunk))).join('')
  } finally {
    for (const spy of spies) spy.mockRestore()
  }
  expect(status, output).toBe(0)
}

function edit(file: string, from: string, to: string): void {
  const parts = read(file).split(from)
  expect(parts, `${file} must hold this text exactly once: ${from}`).toHaveLength(2)
  fs.writeFileSync(at(file), parts.join(to))
}

beforeAll(async () => {
  for (const file of COPIED) {
    fs.cpSync(path.join(repoRoot, file), at(file), {
      recursive: true,
      verbatimSymlinks: true,
      preserveTimestamps: true,
      mode: fs.constants.COPYFILE_FICLONE,
      // A result someone saved in the repository would change the report.
      filter: (source) => !/\.(report|drt|properties|mutation)\.json$/.test(source),
    })
  }
  for (const modules of ['node_modules', 'examples/golden/node_modules']) fs.symlinkSync(path.join(repoRoot, modules), at(modules))
  fs.writeFileSync(at('approvers'), owner.line)
  // The repository's own approvals are by keys this approver list does not have.
  for (const { module } of (await loadConfig(configFile)).properties) {
    const file = `lean/${module.replaceAll('.', '/')}.registry.json`
    fs.writeFileSync(at(file), renderRegistry({ ...parseRegistry(read(file)), approvals: [] }))
  }
  git('init', '-q', '-b', 'main')
  commitAll('before approval')
  await approve([], { key: owner.file, branch: 'main' })
  commitAll('approved')
}, TIMEOUT)

afterEach(() => {
  git('switch', '-q', '-f', 'main')
  git('clean', '-q', '-fd')
})

afterAll(() => fs.rmSync(temporary, { recursive: true, force: true }))

test('the committed project verifies: 72 functions proven, 38 properties proven and approved, five through the full process', { timeout: TIMEOUT }, () => {
  const { modules, properties: files, approvals } = verifiedReport()
  const sum = (key: 'proven' | 'total') => modules.reduce((total, each) => total + each[key], 0)
  expect([sum('proven'), sum('total')]).toEqual([72, 72])
  const properties = files.flatMap((file) => file.properties)
  expect(properties).toHaveLength(38)
  const throughFullProcess = [
    'Golden.CreditWallet.credit_carries_up_to_cap',
    'Golden.CreditWallet.canSpend_iff_balance_nonneg',
    'Golden.CreditWallet.canSpend_iff_balance_within_overdraft',
    'Golden.CreditWallet.countsAgainstCarry_iff_on_or_before_last_day',
    'Golden.CreditWallet.nextCycle_starts_fresh_from_closed_balance',
  ]
  for (const { name, status, approval } of properties) {
    const process = throughFullProcess.includes(name) ? 'full' : 'before-process'
    expect({ name, status, approval }).toMatchObject({ name, status: 'proven', approval: { status: 'approved', signer: 'owner', process } })
  }
  expect(files.flatMap((file) => file.problems)).toEqual([])
  expect(approvals).toMatchObject({ commit: git('rev-parse', 'main'), approverList: 'base', notes: [], problems: [] })
})

test('an operator changed without compile fails and names the function and the generated file', { timeout: TIMEOUT }, () => {
  edit(WALLET, 'if (previousBalance <= 0n)', 'if (previousBalance < 0n)')
  const { stdout, stderr } = verifyFails()
  expect(stderr).toContain('zodac.lock: Golden.CreditWallet.Wallet.carriedOver: ')
  expect(stderr).toContain('lean/Golden/CreditWallet/Wallet.lean is out of date')
  expect(stdout, 'nothing may be reported proven about code that was not generated').toBe('')
})

test('the same operator change with compile fails and names the property that no longer proves', { timeout: TIMEOUT }, () => {
  edit(WALLET, 'if (previousBalance <= 0n)', 'if (previousBalance < 0n)')
  compile()
  const { stdout } = verifyFails()
  const wallet = stdout.slice(stdout.indexOf('\nGolden.CreditWallet.Wallet '))
  expect(wallet, 'the translation is still right, only the property is not').toMatch(/^\n.*\n {2}translation proven +17\/17 /)
  const rejected = complaints(stdout).filter((line) => line.includes('Lean rejected the theorem'))
  expect(rejected).toEqual([expect.stringMatching(/^Golden\.CreditWallet\.debt_carries_in_full: unproven: Lean rejected the theorem: unsolved goals /)])
  expect(stdout).toContain('28 listed, 0 proven')
})

test('a while loop fails with its code and line', { timeout: TIMEOUT }, () => {
  edit(WALLET, 'if (previousBalance <= 0n)', 'while (previousBalance <= 0n)')
  const line = read(WALLET).split('\n').indexOf('  while (previousBalance <= 0n) return previousBalance') + 1
  expect(line).toBeGreaterThan(0)
  const { stdout, stderr } = verifyFails()
  expect(stderr).toContain(`${WALLET}:${line}:3 S103 while (previousBalance <= 0n)`)
  expect(stdout).toBe('')
})

/** `=` made `≤`, with a proof that Lean accepts. */
function weakenBalanceIdentity(): void {
  edit(
    PROPERTIES,
    `(closeCycle i).balance =
      (closeCycle i).carried + (closeCycle i).grant - (closeCycle i).spent - (closeCycle i).expired := rfl`,
    `(closeCycle i).balance ≤
      (closeCycle i).carried + (closeCycle i).grant - (closeCycle i).spent - (closeCycle i).expired := Int.le_refl _`,
  )
}

test('a weakened statement with a correct proof awaits approval', { timeout: TIMEOUT }, () => {
  weakenBalanceIdentity()
  const { stdout } = verifyFails()
  expect(stdout).toContain('28 listed, 28 proven')
  expect(complaints(stdout)).toEqual(['Golden.CreditWallet.balance_identity: awaits approval: the statement changed'])
})

test('a changed helper of a statement makes that property await approval', { timeout: TIMEOUT }, () => {
  edit(PROPERTIES, 'CycleInput := nextCycle j (closeCycle j)', 'CycleInput :=\n  let closed := closeCycle j\n  nextCycle j closed')
  const { stdout } = verifyFails()
  expect(stdout).toContain('28 listed, 28 proven')
  expect(complaints(stdout)).toEqual([
    'Golden.CreditWallet.closeCycles_iterates: awaits approval: Golden.CreditWallet.openNext, which the statement uses, changed',
  ])
})

test('an amount check that accepts nothing makes every property that assumes a valid input await approval', { timeout: TIMEOUT }, () => {
  // `return false` would break the proofs, which would hide what only the approvals notice.
  edit(MONEY, 'x <= maxAmount()', 'x <= maxAmount() && x < 0n')
  compile()
  const { stdout } = verifyFails()
  expect(stdout).toContain('28 listed, 28 proven')
  expect(complaints(stdout)).toEqual(
    ['expired_le_carried', 'only_spent_carry_survives', 'order_independent', 'ruleGrant_nonneg'].map(
      (name) => `Golden.CreditWallet.${name}: awaits approval: Golden.CreditWallet.Money.isAmount, which its assumptions rely on, changed`,
    ),
  )
})

test('a hand edit in a generated Lean file fails and names the file', { timeout: TIMEOUT }, () => {
  fs.appendFileSync(at('lean/Golden/CreditWallet/Wallet.lean'), '\naxiom anything : False\n')
  const { stdout, stderr } = verifyFails()
  expect(stderr).toMatch(/^error: lean\/Golden\/CreditWallet\/Wallet\.lean is not what the source generates, .*edited by hand/m)
  expect(stdout).toBe('')
})

test('a deleted registry entry fails and names the property', { timeout: TIMEOUT }, () => {
  const registry = parseRegistry(read(REGISTRY))
  const properties = registry.properties.filter((property) => property.theorem !== 'balance_identity')
  expect(properties).toHaveLength(registry.properties.length - 1)
  fs.writeFileSync(at(REGISTRY), renderRegistry({ ...registry, properties }))
  const { stdout } = verifyFails()
  expect(complaints(stdout)).toEqual(['error: Golden.CreditWallet.balance_identity was approved and is no longer listed: retire it with a signed approval'])
})

test('a key that a change adds to the approver list cannot approve that change', { timeout: TIMEOUT }, async () => {
  weakenBalanceIdentity()
  git('switch', '-q', '-C', 'feature')
  fs.appendFileSync(at('approvers'), intruder.line)
  commitAll('add an approver')
  // By the list on the change's own branch the approval counts, so only the list on main can refuse it.
  await approve(['Golden.CreditWallet.balance_identity'], { key: intruder.file, branch: 'feature' })
  commitAll('approve the change')
  expect(parseRegistry(read(REGISTRY)).approvals).toHaveLength(2)
  const { stdout } = verifyFails()
  expect(complaints(stdout)).toEqual([
    expect.stringMatching(/^error: the approval of 2026-12-22 for Golden\.CreditWallet\.balance_identity is not valid: .* key that is not trusted$/),
    expect.stringMatching(/^Golden\.CreditWallet\.balance_identity: awaits approval: .*the approval is by a key that is not trusted$/),
  ])
})

test('mutation scores and survivors reach the report, and are stale once the module changes', { timeout: TIMEOUT }, () => {
  const mutated = zodac('mutate', '--module', 'Golden.CreditWallet.Rules')
  expect(mutated.status, mutated.output).toBe(0)
  const { seed, runs, scores, survivors } = JSON.parse(read('lean/Golden/CreditWallet/Rules.mutation.json')) as Mutation
  expect(scores.rules.killed).toBeGreaterThan(0)
  expect(scores.checks.killed).toBeGreaterThan(0)
  expect(survivors.length).toBeGreaterThan(0)
  expect(survivors).toHaveLength(scores.rules.survived + scores.checks.survived)
  const lines = read(RULES).split('\n')
  for (const { file, line, column, change } of survivors) {
    expect(file).toBe(RULES)
    const original = change.startsWith('drop ') ? change.slice('drop '.length) : (change.split(' -> ')[0] ?? '')
    expect(lines[line - 1]?.slice(column - 1).startsWith(original), `${line}:${column} must hold '${original}'`).toBe(true)
    expect(mutated.stdout).toContain(`survivor ${file}:${line}:${column} ${change}\n`)
  }

  const mutationOf = ({ modules }: Report) => Object.fromEntries(modules.map((each) => [each.module, each.mutation]))
  const { 'Golden.CreditWallet.Rules': rules, ...others } = mutationOf(verifiedReport())
  expect(rules).toMatchObject({ status: 'scored', seed, runs, scores, survivors })
  for (const other of Object.values(others)) expect(other).toEqual({ status: 'not-run' })

  edit(RULES, 'min(rule.cap, ruleGrant(rule.inner))', 'min(ruleGrant(rule.inner), rule.cap)')
  compile()
  expect(mutationOf(verifiedReport())['Golden.CreditWallet.Rules']).toEqual({
    status: 'stale',
    reason: 'the module, or a function it calls, changed after the run',
  })
})

test('a comment-only change verifies without compile and without a new approval', { timeout: TIMEOUT }, () => {
  edit(WALLET, '// The last day is inclusive.\n', '// Inclusive: a spend on the last day still counts.\n// The day after does not.\n')
  const run = zodac('verify')
  expect(run.status, run.output).toBe(0)
  expect(complaints(run.stdout)).toEqual([])
  expect(git('status', '--porcelain')).toBe(` M ${WALLET}`)
})
