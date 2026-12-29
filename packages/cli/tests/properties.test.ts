import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type Approval, checkProperties, fullName, parseRegistry, propertyDigest, type Registry, renderRegistry, signApproval } from '@zodacjs/governance'
import { beforeAll, expect, test } from 'vitest'
import { loadConfig } from '../src/config.ts'
import { propertyFingerprint } from '../src/lock.ts'
import { buildReasons, propertyGate } from '../src/properties.ts'
import { propertyFails, propertyFileReport, type Report, summary } from '../src/report.ts'
import { loadPropertyFacts, type PropertyFacts, saveTests } from '../src/results.ts'
import { committedModules, propertyReports } from '../src/verify.ts'
import { leanProject, temporaryDir } from './lean-project.ts'

const root = resolve(import.meta.dirname, '../../..')
const main = join(root, 'packages/cli/src/main.ts')

const SMALL = `export function isLow(a: bigint): boolean {
  return a < 100n
}
export function canSpend(a: bigint): boolean {
  return isLow(a) && a > 0n
}
export function doubled(a: bigint): bigint {
  return a + a
}
`

const PROPERTIES = `import Fix.Small
namespace Fix

def limit : Int := 1000

theorem doubled_even (a : Int) : Small.doubled a % 2 = 0 := by
  simp only [translation_def]; omega

theorem doubled_sum (a : Int) : Small.doubled a = a + a := by
  simp only [translation_def] <;> omega

theorem one_doubled : Small.doubled 1 = 2 := by
  decide

theorem spend_positive (a : Int) (h : Small.canSpend a = true) : 0 < a := by
  simp [translation_def] at h; omega

theorem spend_limited (a : Int) (h : a < 10) : a < limit := by
  simp only [limit]; omega

theorem deleted (a : Int) : a ≤ a := Int.le_refl a

theorem unlisted (a : Int) : a = a := rfl

end Fix
`

const MORE = `import Fix.Small
namespace Fix

theorem more_even (a : Int) : Small.doubled (a + a) % 2 = 0 := by
  simp only [translation_def]; omega

end Fix
`

const LISTED = {
  'Fix.Properties': ['doubled_even', 'doubled_sum', 'one_doubled', 'spend_positive', 'spend_limited', 'deleted'],
  'Fix.More': ['more_even'],
}

const properties = [
  { module: 'Fix.Properties', covers: ['Fix.Small'], inputs: 'inputs.ts' },
  { module: 'Fix.More', covers: ['Fix.Small'] },
]
const config = {
  sourceRoot: '.',
  lean: 'lean',
  modules: [{ file: 'small.theorem.ts', module: 'Fix.Small', mustProve: true }],
  properties,
  approvals: { signers: 'approvers', branch: 'main' },
}

const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }

function git(dir: string, ...args: readonly string[]): string {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: dir, encoding: 'utf8', env: gitEnv }).trim()
}

const keys = temporaryDir('zodac-keys-')

function newKey(name: string) {
  const file = join(keys, name)
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', file])
  return { file, line: `${name} namespaces="property-approval" ${readFileSync(`${file}.pub`, 'utf8').split(' ').slice(0, 2).join(' ')}\n` }
}

const [owner, agent] = [newKey('owner'), newKey('agent')]

/** A project whose files a test may change. */
function handle(dir: string) {
  const path = (file: string) => join(dir, file)
  const registryFile = (module: string) => path(`lean/${module.replaceAll('.', '/')}.registry.json`)
  const edit = (file: string, ...changes: readonly (readonly [string, string])[]) => {
    let text = readFileSync(path(file), 'utf8')
    for (const [from, to] of changes) {
      expect(text).toContain(from)
      text = text.replace(from, to)
    }
    writeFileSync(path(file), text)
  }
  const editRegistry = (module: string, change: (registry: Registry) => Registry) => {
    writeFileSync(registryFile(module), renderRegistry(change(parseRegistry(readFileSync(registryFile(module), 'utf8')))))
  }
  const run = (command: string, ...args: readonly string[]) =>
    spawnSync('node', [main, command, '--config', path('zodac.config.json'), ...args], { cwd: dir, encoding: 'utf8', env: gitEnv, maxBuffer: 1 << 28 })
  return { dir, path, edit, editRegistry, registryFile, run }
}

type Project = ReturnType<typeof handle>

let original: Project
let firstCommit: string

const entry = (theorem: string) => ({ theorem, sentence: `${theorem} holds.`, assumptions: [], process: 'full' as const })

function writeProject(): Project {
  const project = handle(leanProject('zodac-gate-'))
  const { dir, path } = project
  writeFileSync(path('.gitignore'), '.lake\n*.report.json\n*.properties.json\n')
  git(dir, 'init', '-q', '-b', 'main')
  writeFileSync(path('small.theorem.ts'), SMALL)
  writeFileSync(path('inputs.ts'), 'export const inputs = {}\n')
  writeFileSync(path('lean/Fix/Properties.lean'), PROPERTIES)
  writeFileSync(path('lean/Fix/More.lean'), MORE)
  writeFileSync(path('approvers'), owner.line)
  writeFileSync(path('zodac.config.json'), JSON.stringify(config))
  return project
}

/** What `property approve` will do: one signature over every listed property, stored in both registries. */
function approveAll({ path, registryFile }: Project): void {
  const files = Object.entries(LISTED).map(([module, theorems]) => ({ module, theorems: theorems.map((t) => fullName(module, t)), print: false }))
  const checked = checkProperties({ lean: path('lean'), files, generated: [{ module: 'Fix.Small', ast: path('lean/Fix/Small.ast.json') }] })
  const listed = checked.theorems.map(({ module, name, reasons, hashes }) => {
    if (hashes === undefined) throw new Error(`${name}: ${reasons.join('; ')}`)
    const property = { ...entry(name.replace('Fix.', '')), process: module === 'Fix.More' ? ('before-process' as const) : ('full' as const) }
    const digest = propertyDigest({ ...property, module, freeze: hashes.freeze, assumes: hashes.assumes })
    return { module, property: { ...property, frozen: hashes.frozen }, line: `approve ${name} ${digest}` }
  })
  const approval = signApproval({ date: '2026-12-22', lean: checked.lean, entries: listed.map((l) => l.line) }, owner.file)
  for (const module of Object.keys(LISTED)) {
    const own = listed.filter((l) => l.module === module).map((l) => l.property)
    writeFileSync(registryFile(module), renderRegistry({ version: 1, module, checks: [], properties: own, acceptedSurvivors: [], approvals: [approval] }))
  }
}

beforeAll(() => {
  original = writeProject()
  const { dir, path, run } = original
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'empty')
  firstCommit = git(dir, 'rev-parse', 'HEAD')
  const compiled = run('compile')
  expect(compiled.status, compiled.stderr).toBe(0)
  const built = spawnSync('lake', ['build', 'Fix.Properties', 'Fix.More'], { cwd: path('lean'), encoding: 'utf8' })
  expect(built.status, built.stdout + built.stderr).toBe(0)
  approveAll(original)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'approved')
}, 600_000)

/** A copy with everything already built, so a test pays only for the Lean it changes. */
function copy(): Project {
  const dir = join(temporaryDir('zodac-gate-copy-'), 'project')
  cpSync(original.dir, dir, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true })
  return handle(dir)
}

function verifyJson({ run }: Project, exit: number, ...args: readonly string[]) {
  const result = run('verify', '--json', ...args)
  expect(result.status, result.stdout + result.stderr).toBe(exit)
  const report = JSON.parse(result.stdout) as Report
  const all = new Map(report.properties.flatMap((file) => file.properties).map((p) => [p.name.replace('Fix.', ''), p]))
  const get = (name: string) => {
    const found = all.get(name)
    if (found === undefined) throw new Error(`the report has no ${name}`)
    return found
  }
  const waiting = (name: string) => {
    const { approval } = get(name)
    return approval.status === 'awaiting' ? approval.reasons : approval.status
  }
  return { report, get, waiting }
}

const counterexample = { status: 'failed', cases: 9, met: 9, counterexample: { input: { a: '0' }, conjunct: '0 < a', sides: '0 < 0' } } as const

async function saveFailure(project: Project, source: string): Promise<void> {
  const loaded = await loadConfig(project.path('zodac.config.json'))
  const tool = await propertyFingerprint(loaded)
  await saveTests(loaded, { version: 1, module: 'Fix.Properties', tool, seed: 1, runs: 9, source, properties: { doubled_even: counterexample } })
}

test('proven and approved properties pass, and only a counterexample on the current source changes that', { timeout: 600_000 }, async () => {
  const project = copy()
  await saveFailure(project, 'an older source')
  const { report, get } = verifyJson(project, 0)
  const by = {
    status: 'approved',
    signer: 'owner',
    fingerprint: expect.stringMatching(/^SHA256:/) as string,
    date: '2026-12-22',
    lean: expect.any(String) as string,
  }
  expect(get('spend_positive')).toEqual({
    name: 'Fix.spend_positive',
    sentence: 'spend_positive holds.',
    status: 'proven',
    tested: { status: 'not-run' },
    proof: { status: 'proven', reasons: [] },
    approval: { ...by, process: 'full' },
  })
  expect(get('doubled_even').tested.status).toBe('stale')
  expect(get('more_even').approval).toEqual({ ...by, process: 'before-process' })
  expect(report.properties.map((f) => [f.helpers, f.problems])).toEqual([
    [['Fix.unlisted'], []],
    [[], []],
  ])
  expect(report.approvals).toEqual({ base: 'refs/heads/main', commit: git(project.dir, 'rev-parse', 'main'), approverList: 'base', notes: [], problems: [] })

  await saveFailure(project, report.properties[0]?.source ?? '')
  const failed = project.run('verify')
  expect(failed.status, failed.stderr).toBe(1)
  expect(failed.stdout).toMatch(
    /^lean\/Fix\/Properties\.lean {2}\(covers Fix\.Small, source [0-9a-f]{12}\): 6 listed, 6 proven, 0 tested but not proven, 0 only stated \| tests: 1 failed, 5 not run \| 6 approved, 0 awaiting \| helpers not listed: 1$/m,
  )
  expect(failed.stdout).toMatch(/^ {2}Fix\.doubled_even: test FAILED on 9 inputs.* Next: /m)
  expect(failed.stdout.match(/^ {2}Fix\./gm)).toHaveLength(1)
})

test('a changed check needs approval where an assumption reaches it, and a changed body elsewhere needs none', { timeout: 600_000 }, () => {
  const project = copy()
  project.edit('small.theorem.ts', ['a < 100n', 'a < 50n'], ['a + a', 'a * 2n'])
  const compiled = project.run('compile')
  expect(compiled.status, compiled.stderr).toBe(0)
  const { get, waiting } = verifyJson(project, 1)
  expect(waiting('spend_positive')).toEqual(['Fix.Small.isLow, which its assumptions rely on, changed'])
  expect(get('spend_positive').status).toBe('proven')
  for (const name of ['doubled_even', 'doubled_sum', 'one_doubled', 'more_even']) expect([name, waiting(name)]).toEqual([name, 'approved'])
})

test('every way a proof or an approval can fall short is named', { timeout: 600_000 }, () => {
  const project = copy()
  project.edit(
    'lean/Fix/Properties.lean',
    ['def limit : Int := 1000', 'def limit : Int := 2000\n\naxiom cheat (a : Int) : Small.doubled a = a + a'],
    ['% 2 = 0 := by\n  simp only [translation_def]; omega', '% 2 = 0 := by\n  sorry'],
    ['  simp only [translation_def] <;> omega', '  exact cheat a'],
    ['  decide', '  native_decide'],
    [': 0 < a := by', ': 0 ≤ a := by'],
    ['theorem unlisted', 'theorem fresh (a : Int) : a = a := rfl\n\ntheorem by_agent (a : Int) : a = a := rfl\n\ntheorem unlisted'],
  )
  // The working tree trusts the agent's key; the base does not.
  writeFileSync(project.path('approvers'), owner.line + agent.line)
  const byAgent = signApproval({ date: '2026-12-22', lean: '4.36.0', entries: [`approve Fix.by_agent ${'0'.repeat(64)}`] }, agent.file)
  project.editRegistry('Fix.Properties', (r) => ({
    ...r,
    properties: [...r.properties.filter((p) => p.theorem !== 'deleted'), entry('fresh'), entry('by_agent'), entry('absent')],
    approvals: [...r.approvals, byAgent],
  }))
  project.editRegistry('Fix.More', (r) => ({ ...r, properties: r.properties.map((p) => ({ ...p, sentence: 'It says more.' })) }))
  // The base's config names a file that is gone, which must not make the base unreadable.
  rmSync(project.path('inputs.ts'))
  writeFileSync(project.path('zodac.config.json'), JSON.stringify({ ...config, properties: properties.map(({ module, covers }) => ({ module, covers })) }))

  const { report, get, waiting } = verifyJson(project, 1)
  for (const [name, reason] of [
    ['doubled_even', /sorry/],
    ['doubled_sum', /cheat/],
    ['one_doubled', /native|ofReduceBool|trustCompiler/],
  ] as const) {
    expect(get(name)).toMatchObject({ status: 'stated', proof: { status: 'unproven' }, approval: { status: 'approved' } })
    expect(get(name).proof.reasons.join('\n')).toMatch(reason)
  }
  expect(waiting('spend_positive')).toEqual(['the statement changed'])
  expect(waiting('spend_limited')).toEqual(['Fix.limit, which the statement uses, changed'])
  expect(waiting('fresh')).toEqual(['never approved'])
  expect(waiting('by_agent')).toEqual(['the approval is by a key that is not trusted'])
  expect(waiting('more_even')).toEqual(['the sentence, the assumptions or the process changed'])
  expect(get('absent')).toMatchObject({ status: 'stated', proof: { status: 'unproven' }, approval: { status: 'awaiting' } })
  expect(report.properties[0]?.problems).toEqual([
    'the approval of 2026-12-22 for Fix.by_agent is not valid: the approval is by a key that is not trusted',
    'Fix.deleted was approved and is no longer listed: retire it with a signed approval',
  ])
  expect(report.properties[0]?.helpers).toEqual(expect.arrayContaining(['Fix.deleted', 'Fix.unlisted']))

  const { stdout } = project.run('verify')
  expect(stdout).toContain(
    `  Fix.fresh: awaits approval: never approved. Next: zodac property approve Fix.fresh --config ${project.path('zodac.config.json')} --key <file>\n`,
  )
  expect(stdout).toMatch(/^ {2}Fix\.doubled_even: unproven: .*sorry.* Next: /m)
  expect(stdout).toContain('  error: Fix.deleted was approved and is no longer listed')
  // There is nothing to approve in a theorem that does not exist.
  expect(stdout).not.toContain('Fix.absent: awaits approval')
})

test('a property file that does not build leaves its properties unproven and the other file judged', { timeout: 600_000 }, () => {
  const project = copy()
  project.edit('lean/Fix/Properties.lean', ['  simp [translation_def] at h; omega', '  exact missing_lemma'])
  const { report, get, waiting } = verifyJson(project, 1)
  expect(get('spend_positive').proof).toEqual({
    status: 'unproven',
    reasons: [expect.stringMatching(/^Lean rejected the theorem: .*missing_lemma.*\(Fix\/Properties\.lean:16\)$/)],
  })
  const others = ['the property file did not build: Fix.spend_positive failed']
  expect(get('doubled_even')).toMatchObject({ status: 'stated', proof: { status: 'unproven', reasons: others } })
  expect(waiting('doubled_even')).toEqual(others)
  expect(report.properties.map((f) => f.helpers)).toEqual([null, []])
  expect(get('more_even')).toMatchObject({ status: 'proven', approval: { status: 'approved' } })
})

test('a property file that covers a module that did not build is not judged, and its approvals are not called awaiting', { timeout: 600_000 }, async () => {
  const project = copy()
  const configFile = project.path('zodac.config.json')
  const loaded = await loadConfig(configFile)
  const current = await committedModules(loaded)
  if (current === undefined) throw new Error('the generated files are out of date')
  const files = await loadPropertyFacts(loaded, current.hashes)
  const input = { configFile, base: undefined, modules: current.modules, helpers: true }
  const reason = 'Fix.Small did not build'

  const gate = await propertyGate(loaded, { ...input, files, unbuilt: new Map([['Fix.Small', reason]]) })
  const unjudged = { proofs: new Map(), approvals: new Map(), helpers: null, problems: [], notChecked: reason }
  expect([...gate.judged]).toEqual([
    ['Fix.Properties', unjudged],
    ['Fix.More', unjudged],
  ])
  expect(gate.checked).toEqual([])
  expect(gate.approvals).toMatchObject({ commit: git(project.dir, 'rev-parse', 'main'), approverList: 'base', problems: [] })

  const reports = await propertyReports(loaded, files, { tool: 't', judged: gate.judged })
  expect(reports.flatMap((file) => file.properties)).toHaveLength(7)
  for (const property of reports.flatMap((file) => file.properties)) {
    expect(property).toMatchObject({ status: 'stated', proof: { status: 'not-checked', reasons: [reason] }, approval: { status: 'not-checked' } })
    expect(propertyFails(property)).toBe(true)
  }
  const text = summary({ version: 1, lean: '', zodac: '', modules: [], properties: reports, approvals: gate.approvals }, 'c.json')
  expect(text).toContain('| 0 approved, 0 awaiting, 6 not checked | helpers not listed: unknown\n')
  expect(text).toContain(`  Fix.more_even: not checked: ${reason}. Next: correct what does not build, then run zodac verify --config c.json\n`)
  expect(text).not.toContain('awaits approval')

  // Only the file that covers the broken module is left out, with the reason of the first such module it covers.
  const more = files.map((file) =>
    file.entry.module === 'Fix.More' ? { ...file, entry: { ...file.entry, covers: ['Fix.Small', 'Fix.Second', 'Fix.First'] } } : file,
  )
  const unbuilt = new Map([
    ['Fix.First', 'first'],
    ['Fix.Second', 'second'],
  ])
  const partly = await propertyGate(loaded, { ...input, files: more, unbuilt })
  expect(partly.judged.get('Fix.More')).toEqual({ ...unjudged, notChecked: 'second' })
  const judged = partly.judged.get('Fix.Properties')
  expect(judged).toMatchObject({ helpers: ['Fix.unlisted'], problems: [] })
  expect(judged?.notChecked).toBeUndefined()
  expect([...(judged?.proofs.values() ?? [])]).toEqual(Array(6).fill([]))
  expect([...(judged?.approvals.values() ?? [])].map((a) => a.state)).toEqual(Array(6).fill('approved'))
})

test('verify exits 2 and judges no property when the module they cover does not build', { timeout: 600_000 }, () => {
  const project = copy()
  // Verify stops at an edited generated file, so an option Lean rejects breaks the build instead.
  project.edit('lean/lakefile.toml', ['globs = ["Fix.+"]', 'globs = ["Fix.+"]\nmoreLeanArgs = ["-DnoSuchOption=true"]'])
  const { report, get, waiting } = verifyJson(project, 2)
  const proof = { status: 'not-checked', reasons: ['Fix.Small did not build'] }
  expect(report.modules[0]?.functions.map((f) => f.translation)).toEqual(Array(3).fill(proof))
  expect(report.properties.map((f) => f.properties.length)).toEqual([6, 1])
  for (const name of ['doubled_even', 'more_even']) {
    expect(get(name).proof).toEqual(proof)
    expect(waiting(name)).toBe('not-checked')
  }

  const { status, stderr } = project.run('verify', '--base', '0'.repeat(40))
  expect(status, stderr).toBe(2)
  expect(stderr).toContain('error: Fix.Small was not checked (Fix.Small did not build)\n')
  expect(stderr).toMatch(/\nzodac verify: cannot read the base [^]+\nThe first error Lean reported:\nerror: Fix\/Small\.lean:[^]+$/)
})

test('an approver list the base lacks is used and noted, and with none anywhere the summary says so once', { timeout: 600_000 }, () => {
  const project = copy()
  const { report, waiting } = verifyJson(project, 0, '--base', firstCommit)
  expect(waiting('doubled_even')).toBe('approved')
  expect(report.approvals).toMatchObject({ base: firstCommit, commit: firstCommit, approverList: 'working-tree', problems: [] })
  expect(report.approvals?.notes).toContain('the approver list is not on main yet')
  expect(report.approvals?.notes.join('\n')).not.toContain('approved under Lean')

  const resign = (r: Registry) => ({ ...r, approvals: r.approvals.map((approval) => signApproval({ ...approval, lean: '4.0.0' }, owner.file)) })
  for (const module of Object.keys(LISTED)) project.editRegistry(module, resign)
  const upgraded = verifyJson(project, 0, '--base', firstCommit)
  expect(upgraded.waiting('doubled_even')).toBe('approved')
  expect(upgraded.report.approvals?.notes).toContainEqual(
    expect.stringMatching(/^7 properties were approved under Lean 4\.0\.0, and this is Lean 4\.[1-9][0-9]*\.\d+: /),
  )

  rmSync(project.path('approvers'))
  for (const module of Object.keys(LISTED)) project.editRegistry(module, (r) => ({ ...r, approvals: [] }))
  const none = project.run('verify', '--base', firstCommit)
  expect(none.status, none.stderr).toBe(1)
  expect(none.stdout.match(/there is no approver list/g)).toHaveLength(1)
  expect(none.stdout).toContain('| 0 approved, 6 awaiting |')
  expect(none.stdout).not.toContain('Next: zodac property approve')
})

test('the gate stops with exit 2 when it cannot read the base, and fails when the config drops property files', { timeout: 600_000 }, () => {
  const project = copy()
  const unknown = project.run('verify', '--base', '0'.repeat(40))
  expect(unknown.status, unknown.stdout).toBe(2)
  expect(unknown.stderr).toContain("cannot read the base '0000")
  expect(unknown.stderr).toContain('git fetch --unshallow origin')
  expect(unknown.stdout).toBe('')
  // A base that is there but makes no sense is not a base that says nothing.
  for (const [file, message] of [
    ['zodac.config.json', "cannot use zodac.config.json at the base 'HEAD'"],
    ['lean/Fix/More.registry.json', "lean/Fix/More.registry.json at the base 'HEAD': the registry is not JSON"],
  ] as const) {
    const kept = readFileSync(project.path(file), 'utf8')
    writeFileSync(project.path(file), '{')
    git(project.dir, 'checkout', '-q', '-B', 'broken', 'main')
    git(project.dir, 'commit', '-q', '-m', 'broken', '--', file)
    writeFileSync(project.path(file), kept)
    const broken = project.run('verify', '--base', 'HEAD')
    expect(broken.status, broken.stdout).toBe(2)
    expect(broken.stderr).toContain(message)
    // Back to main's version, so that the next round breaks one file only.
    git(project.dir, 'commit', '-q', '-m', 'whole', '--', file)
  }

  const { properties: _properties, ...without } = config
  writeFileSync(project.path('zodac.config.json'), JSON.stringify(without))
  const { report } = verifyJson(project, 1)
  expect(report.properties).toEqual([])
  expect(report.approvals?.problems).toContain('Fix.Properties is no longer configured, but Fix.doubled_even was not retired')
  expect(report.approvals?.problems).toContain('Fix.More is no longer configured, but Fix.more_even was not retired')

  // With neither key left, only an explicit base shows what was dropped.
  const { approvals: _approvals, ...bare } = without
  writeFileSync(project.path('zodac.config.json'), JSON.stringify(bare))
  expect(verifyJson(project, 1, '--base', 'main').report.approvals?.problems).toHaveLength(7)
})

const facts: PropertyFacts = {
  entry: { module: 'A.Properties', covers: ['A'] },
  registry: { version: 1, module: 'A.Properties', checks: [], properties: ['x', 'y', 'B.x'].map(entry), acceptedSurvivors: [], approvals: [] as Approval[] },
  theorems: ['A.x', 'A.y', 'A.B.x'],
  source: 's1',
}

test('a property fails unless its proof is accepted and it is approved', () => {
  const approved = { state: 'approved', signer: 'o', fingerprint: 'f', date: '2026-12-22', lean: '4.36.0', process: 'full' } as const
  const judge = (proofs: [string, string[]][], approvals: [string, typeof approved][]) => {
    const judged = { proofs: new Map(proofs), approvals: new Map(approvals), helpers: [], problems: [] }
    return propertyFileReport(facts, { file: 'f', saved: undefined, tool: 't', judged }).properties[0]!
  }
  expect(propertyFails(judge([['A.x', []]], [['A.x', approved]]))).toBe(false)
  expect(propertyFails(judge([['A.x', ['uses sorry']]], [['A.x', approved]]))).toBe(true)
  expect(propertyFails(judge([['A.x', []]], []))).toBe(true)
  expect(propertyFails(judge([], [['A.x', approved]]))).toBe(true)
  expect(propertyFails(propertyFileReport(facts, { file: 'f', saved: undefined, tool: 't' }).properties[0]!)).toBe(true)
})

test('an error is blamed on a theorem only when it is certain which one it is in', async () => {
  const lean = temporaryDir('zodac-reasons-')
  mkdirSync(join(lean, 'A'))
  const text = 'theorem x : P := by\n  bad\n@[simp] protected theorem y (a : Int) :\n  Q := by\n  bad\ndef z : Nat :=\n  bad\n'
  writeFileSync(join(lean, 'A/Properties.lean'), text)
  const reasons = async (log: string) => Object.fromEntries(await buildReasons(lean, facts, log))
  const at = (line: number) => `error: A/Properties.lean:${line}:2: broken`

  const inY = await reasons(at(5))
  expect(inY['A.y']).toEqual(['Lean rejected the theorem: broken (A/Properties.lean:5)'])
  expect(inY['A.x']).toEqual(['the property file did not build: A.y failed'])
  // `x` is both A.x and A.B.x, and the error on line 7 is in no theorem.
  for (const line of [2, 7]) {
    const reason = [`the property file did not build: broken (A/Properties.lean:${line})`]
    expect(await reasons(at(line))).toEqual({ 'A.x': reason, 'A.y': reason, 'A.B.x': reason })
  }
  expect((await reasons('error: A.lean:1:0: broken\nSome required targets logged failures:\n- A'))['A.x']).toEqual([
    'the property file did not build: A did not build',
  ])
  expect((await reasons("error: unknown target 'A.Properties'"))['A.x']).toEqual(["the property file did not build: unknown target 'A.Properties'"])
  expect((await reasons(''))['A.x']).toEqual(['the property file did not build: lake gave no error'])
})
