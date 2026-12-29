import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type Approval, parseRegistry, type Registry, renderRegistry, signApproval, verifyApproval } from '@zodacjs/governance'
import { beforeAll, expect, test, vi } from 'vitest'
import type { PropertyRequest } from '../src/args.ts'
import { loadConfig } from '../src/config.ts'
import { propertyFingerprint } from '../src/lock.ts'
import { propertyProject, type Session, writeAll } from '../src/property.ts'
import { saveTests } from '../src/results.ts'
import { leanProject, temporaryDir } from './lean-project.ts'

const root = resolve(import.meta.dirname, '../../..')
const main = join(root, 'packages/cli/src/main.ts')

const SMALL = `export function isLow(a: bigint): boolean {
  return a < 100n
}
export function canSpend(a: bigint): boolean {
  return isLow(a) && a > 0n
}
export function fee(a: bigint): bigint {
  return a < 10n ? 1n : a < 50n ? 2n : 3n
}
`

const SHARED = `namespace Fix

/-- Telltale: the highest balance. -/
def limit : Int := 1000 -- telltale

end Fix
`

const PROPERTIES = `import Fix.Small
import Fix.Shared
namespace Fix

/-- Telltale: spends are above zero. -/
theorem spend_positive (a : Int) (h : Small.canSpend a = true) : /- telltale -/ 0 < a := by
  simp [translation_def] at h; omega

-- Telltale: under the limit.
theorem spend_limited (a : Int) (h : a < 10) : a < limit := by
  simp only [limit]; omega

theorem fee_table (a : Int) : Small.fee a = if a < 10 then 1 else if a < 50 then 2 else 3 := by
  simp [translation_def]

end Fix
`

const MORE = `import Fix.Shared
namespace Fix

theorem limit_positive (a : Int) (h : limit ≤ a) : 0 < a := by
  simp only [limit] at h; omega

end Fix
`

const LISTED = { 'Fix.Properties': ['spend_positive', 'spend_limited', 'fee_table'], 'Fix.More': ['limit_positive'] }
const REGISTRIES = ['lean/Fix/Properties.registry.json', 'lean/Fix/More.registry.json'] as const

const config = {
  sourceRoot: '.',
  lean: 'lean',
  modules: [{ file: 'small.theorem.ts', module: 'Fix.Small', mustProve: true }],
  properties: Object.keys(LISTED).map((module) => ({ module, covers: ['Fix.Small'] })),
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
  return { file, line: `${name} namespaces="property-approval" ${readFileSync(`${file}.pub`, 'utf8').split(' ').slice(0, 2).join(' ')}` }
}

const [owner, agent] = [newKey('owner'), newKey('agent')]

/** A person who types `answer`, and what they were asked. */
function person(answer: string, options: { readonly interactive?: boolean; readonly date?: string } = {}) {
  const asked: string[] = []
  const ask = (question: string) => {
    asked.push(question)
    return answer
  }
  const session: Session = {
    terminal: { interactive: options.interactive ?? true, ask },
    now: () => new Date(`${options.date ?? '2026-12-22'}T12:00:00Z`),
  }
  return { session, asked }
}

/** A project whose files a test may change. */
function handle(dir: string) {
  const path = (file: string) => join(dir, file)
  const configFile = path('zodac.config.json')
  const edit = (file: string, from: string, to: string) => {
    const text = readFileSync(path(file), 'utf8')
    expect(text).toContain(from)
    writeFileSync(path(file), text.replace(from, to))
  }
  const registries = () => REGISTRIES.map((file) => readFileSync(path(file), 'utf8'))
  const registry = (index: 0 | 1): Registry => parseRegistry(registries()[index] ?? '')
  const cli = (command: string, ...args: readonly string[]) =>
    spawnSync('node', [main, ...command.split(' '), '--config', configFile, ...args], { cwd: dir, encoding: 'utf8', env: gitEnv, maxBuffer: 1 << 28 })
  const property = async (request: PropertyRequest, session: Session = person('').session) => {
    const [out, err] = [process.stdout, process.stderr].map((stream) => vi.spyOn(stream, 'write').mockReturnValue(true))
    const text = (spy: typeof out) => spy?.mock.calls.map(([chunk]) => String(chunk)).join('') ?? ''
    try {
      const status = await propertyProject(await loadConfig(configFile), { config: configFile, request }, session)
      return { status, stdout: text(out), stderr: text(err) }
    } finally {
      out?.mockRestore()
      err?.mockRestore()
    }
  }
  const approve = (names: readonly string[], session: Session, key = owner.file) => property({ run: 'approve', names, key }, session)
  const commit = () => {
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'change')
  }
  return { dir, path, configFile, edit, registries, registry, cli, property, approve, commit }
}

type Project = ReturnType<typeof handle>

let original: Project

beforeAll(() => {
  original = handle(leanProject('zodac-property-'))
  const { dir, path, cli, commit } = original
  writeFileSync(path('.gitignore'), '.lake\n*.report.json\n*.properties.json\n*.mutation.json\n')
  writeFileSync(path('small.theorem.ts'), SMALL)
  writeFileSync(path('lean/Fix/Shared.lean'), SHARED)
  writeFileSync(path('lean/Fix/Properties.lean'), PROPERTIES)
  writeFileSync(path('lean/Fix/More.lean'), MORE)
  writeFileSync(path('approvers'), `${owner.line}\n`)
  writeFileSync(path('zodac.config.json'), JSON.stringify(config))
  for (const [i, [module, theorems]] of Object.entries(LISTED).entries()) {
    const properties = theorems.map((theorem) => ({
      theorem,
      sentence: `Telltale sentence of ${theorem}.`,
      assumptions: ['h: telltale assumption'],
      process: 'full' as const,
    }))
    writeFileSync(path(REGISTRIES[i] ?? ''), renderRegistry({ version: 1, module, checks: [], properties, acceptedSurvivors: [], approvals: [] }))
  }
  const compiled = cli('compile')
  expect(compiled.status, compiled.stderr).toBe(0)
  const lake = spawnSync('lake', ['build', ...Object.keys(LISTED)], { cwd: path('lean'), encoding: 'utf8' })
  expect(lake.status, lake.stdout + lake.stderr).toBe(0)
  git(dir, 'init', '-q', '-b', 'main')
  commit()
}, 600_000)

/** A copy with everything already built, so a test pays only for the Lean it changes. */
function copy(): Project {
  const dir = join(temporaryDir('zodac-property-copy-'), 'project')
  cpSync(original.dir, dir, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true })
  return handle(dir)
}

function signedBy(approval: Approval | undefined, project: Project) {
  if (approval === undefined) throw new Error('there is no approval')
  return verifyApproval(approval, project.path('approvers'))
}

test('a full round: awaiting, approved, a changed helper, one approval over two files, retired', { timeout: 600_000 }, async () => {
  const project = copy()
  const first = await project.property({ run: 'list' })
  expect(first.status, first.stderr).toBe(0)
  expect(first.stdout.match(/^ {2}Fix\.\w+: proven, awaits approval\n {4}never approved$/gm)).toHaveLength(4)

  const yes = person('yes\n')
  const all = await project.approve([], yes.session)
  expect(all.status, all.stdout + all.stderr).toBe(0)
  expect(yes.asked).toEqual(['Type yes to approve these 4 properties as written above: '])
  expect(all.stdout).toContain('Property 4 of 4: Fix.limit_positive (lean/Fix/More.lean)')
  expect(all.stdout).toContain('  Sentence: Telltale sentence of spend_positive.\n  Assumptions:\n    h: telltale assumption\n')
  const shown = await project.property({ run: 'show', name: 'Fix.spend_positive' })
  expect(shown.stdout.length).toBeGreaterThan(20)
  expect(all.stdout).toContain(shown.stdout)
  for (const file of REGISTRIES) expect(all.stdout).toContain(`\n  ${file}\n`)
  project.commit()
  const verified = project.cli('verify')
  expect(verified.status, verified.stdout + verified.stderr).toBe(0)

  // The proofs hold for the new limit, so only the approvals notice it.
  project.edit('lean/Fix/Shared.lean', '1000', '2000')
  const moved = await project.property({ run: 'list' })
  expect(moved.stdout).toContain('  Fix.spend_positive: proven, approved by owner on 2026-12-22\n')
  for (const name of ['Fix.spend_limited', 'Fix.limit_positive']) {
    expect(moved.stdout).toContain(`  ${name}: proven, awaits approval\n    Fix.limit, which the statement uses, changed\n`)
  }
  const again = await project.approve([], person('yes', { date: '2026-12-23' }).session)
  expect(again.status, again.stdout + again.stderr).toBe(0)
  expect(again.stdout).toContain('Fix.limit, which the statement uses, changed')
  expect(again.stdout).not.toContain('Fix.spend_positive')
  const [one, two] = [project.registry(0).approvals, project.registry(1).approvals]
  expect(one).toHaveLength(2)
  expect(one).toEqual(two)
  expect(one[1]?.entries.map((entry) => entry.slice(0, -65))).toEqual(['approve Fix.spend_limited', 'approve Fix.limit_positive'])
  expect(signedBy(one[1], project)).toMatchObject({ signer: 'owner' })
  project.commit()
  expect(project.cli('verify').status).toBe(0)

  const later = person('yes', { date: '2026-12-24' }).session
  const retired = await project.property({ run: 'retire', name: 'Fix.limit_positive', key: owner.file }, later)
  expect(retired.status, retired.stdout + retired.stderr).toBe(0)
  expect(project.registry(1)).toMatchObject({ properties: [], approvals: [{}, {}, { entries: [expect.stringMatching(/^retire Fix\.limit_positive /)] }] })
  expect(project.registry(0).approvals).toHaveLength(2)
  const after = project.cli('verify')
  expect(after.status, after.stdout + after.stderr).toBe(0)

  // Deleted by hand after its approval was merged: the base still asks for a retirement.
  const registry = project.registry(0)
  writeFileSync(project.path(REGISTRIES[0]), renderRegistry({ ...registry, properties: registry.properties.filter((p) => p.theorem !== 'fee_table') }))
  expect(project.cli('verify').status).toBe(1)
  const deleted = await project.property({ run: 'retire', name: 'Fix.fee_table', key: owner.file }, later)
  expect(deleted.status, deleted.stdout + deleted.stderr).toBe(0)
  expect(deleted.stdout).toContain('  Sentence: Telltale sentence of fee_table.\n  verify will no longer require this property.\n')
  expect(project.cli('verify').status).toBe(0)
  const twice = await project.property({ run: 'retire', name: 'Fix.fee_table', key: owner.file }, later)
  expect([twice.status, twice.stdout]).toEqual([1, 'Fix.fee_table is already retired. Nothing was signed.\n'])
})

const UNCONFIRMED = '  The property or its code changed after the approval, so this may not be the sentence that was approved.\n'

test('retire takes a moved property from the file it left first, and the same text cannot be signed twice in a day', { timeout: 600_000 }, async () => {
  const project = copy()
  expect((await project.approve([], person('yes').session)).status).toBe(0)
  // Approved here and not merged yet, so only this registry holds the approval.
  const approved = project.registries()
  project.edit(REGISTRIES[0], 'Telltale sentence of fee_table.', 'Nothing needs this.')
  const unmerged = await project.property({ run: 'retire', name: 'Fix.fee_table', key: owner.file }, person('no').session)
  expect(unmerged.stdout).toContain(`  Sentence: Nothing needs this.\n${UNCONFIRMED}`)
  writeFileSync(project.path(REGISTRIES[0]), approved[0] ?? '')
  project.commit()
  const claim = MORE.slice(MORE.indexOf('theorem'), MORE.indexOf('end Fix'))
  project.edit('lean/Fix/More.lean', claim, '')
  project.edit('lean/Fix/Properties.lean', 'end Fix\n', `${claim}end Fix\n`)
  const [stays, left] = [project.registry(0), project.registry(1)]
  writeFileSync(project.path(REGISTRIES[0]), renderRegistry({ ...stays, properties: [...stays.properties, ...left.properties] }))
  writeFileSync(project.path(REGISTRIES[1]), renderRegistry({ ...left, properties: [] }))
  const signed = await project.approve(['Fix.limit_positive'], person('yes').session)
  expect(signed.status, signed.stdout + signed.stderr).toBe(0)

  const retire = { run: 'retire', name: 'Fix.limit_positive', key: owner.file } as const
  const moved = await project.property(retire, person('yes').session)
  expect(moved.status, moved.stdout + moved.stderr).toBe(0)
  expect(moved.stdout).toContain('Retire: Fix.limit_positive (lean/Fix/More.lean)\n  It moved to Fix.Properties, where it stays required.\n')
  expect(project.registry(0).properties.map((p) => p.theorem)).toContain('limit_positive')
  const verified = project.cli('verify')
  expect(verified.status, verified.stdout + verified.stderr).toBe(0)

  // What is signed away is the approved property, so its approved sentence is shown, whatever this change made of it.
  project.commit()
  const others = project.registries()
  project.edit(REGISTRIES[0], 'Telltale sentence of fee_table.', 'Nothing needs this.')
  const edited = await project.property({ ...retire, name: 'Fix.fee_table' }, person('no').session)
  expect(edited.stdout).toContain(
    '  Sentence: Telltale sentence of fee_table.\n  The registry now has another sentence, which was not approved: Nothing needs this.\n',
  )
  expect(edited.stdout).not.toContain(UNCONFIRMED)
  // Merged without an approval, the edited sentence is the base's own, and nothing says what was approved.
  project.commit()
  const merged = await project.property({ ...retire, name: 'Fix.fee_table' }, person('no').session)
  expect(merged.stdout).toContain(`  Sentence: Nothing needs this.\n${UNCONFIRMED}`)
  writeFileSync(project.path(REGISTRIES[0]), others[0] ?? '')
  project.commit()

  const now = project.registry(0)
  const own = await project.property(retire, person('yes').session)
  expect(own.stdout).toContain('Retire: Fix.limit_positive (lean/Fix/Properties.lean)\n')
  expect(own.stdout).not.toContain('It moved to')
  expect(project.registry(0).properties.map((p) => p.theorem)).not.toContain('limit_positive')
  writeFileSync(project.path(REGISTRIES[0]), renderRegistry({ ...project.registry(0), properties: now.properties }))
  const again = await project.approve(['Fix.limit_positive'], person('yes').session)
  expect(again.status).toBe(1)
  expect(again.stderr).toContain('The same text counts once a day (UTC): run the command again tomorrow.\n')
  const nextDay = await project.approve(['Fix.limit_positive'], person('yes', { date: '2026-12-23' }).session)
  expect(nextDay.status, nextDay.stderr).toBe(0)
})

test('nothing is written without a terminal, a yes, a signature and an approval that verify accepts', { timeout: 600_000 }, async () => {
  const project = copy()
  const before = project.registries()
  const unchanged = () => {
    expect(project.registries()).toEqual(before)
    expect(readdirSync(project.path('lean/Fix')).filter((file) => file.endsWith('.tmp'))).toEqual([])
  }
  const script = person('yes', { interactive: false })
  for (const request of [
    { run: 'approve', names: [], key: owner.file },
    { run: 'retire', name: 'Fix.spend_positive', key: owner.file },
  ] as const) {
    const refused = await project.property(request, script.session)
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain('stdin and stdout must be a terminal')
  }
  expect(script.asked).toEqual([])
  const piped = project.cli('property approve', '--key', owner.file)
  expect([piped.status, piped.stdout]).toEqual([1, ''])

  for (const answer of ['', 'y', 'YES', 'yes please', 'no']) {
    const refused = await project.approve(['Fix.spend_limited'], person(answer).session)
    expect([answer, refused.status]).toEqual([answer, 1])
    expect(refused.stdout).toContain('Nothing was signed.')
  }
  await expect(project.approve([], person('yes').session, join(keys, 'absent'))).rejects.toThrow('ssh-keygen could not sign the approval')
  unchanged()

  const untrusted = await project.approve([], person('yes').session, agent.file)
  expect(untrusted.status).toBe(1)
  expect(untrusted.stderr).toContain('the approval is by a key that is not trusted')
  unchanged()

  // A second registry that changes while the person reads must stop the first one too.
  const meddler: Session = {
    now: () => new Date('2026-12-22T12:00:00Z'),
    terminal: {
      interactive: true,
      ask: () => {
        writeFileSync(project.path(REGISTRIES[1]), before[1]?.replace('Telltale sentence', 'Another sentence') ?? '')
        return 'yes'
      },
    },
  }
  await expect(project.approve([], meddler)).rejects.toThrow('More.registry.json changed since it was shown')
  expect(project.registries()[0]).toBe(before[0])
  writeFileSync(project.path(REGISTRIES[1]), before[1] ?? '')

  await expect(project.approve(['Fix.absent'], person('yes').session)).rejects.toThrow('Fix.absent is not a listed property')

  expect((await project.approve(['Fix.spend_limited'], person('yes').session)).status).toBe(0)
  const named = await project.approve(['Fix.spend_limited'], person('yes').session)
  expect(named.status).toBe(1)
  expect(named.stderr).toContain('it is already approved')
  // An untrusted retirement stays refused when the registry already holds the same one.
  const approved = project.registry(0)
  const { date, lean, entries } = approved.approvals[0]!
  const byAgent = signApproval({ date, lean, entries: entries.map((entry) => entry.replace('approve', 'retire')) }, agent.file)
  writeFileSync(project.path(REGISTRIES[0]), renderRegistry({ ...approved, approvals: [...approved.approvals, byAgent] }))
  const forged = project.registries()
  const repeated = await project.property({ run: 'retire', name: 'Fix.spend_limited', key: agent.file }, person('yes').session)
  expect(repeated.status, repeated.stdout).toBe(1)
  expect(repeated.stderr).toContain('is not valid: the approval is by a key that is not trusted')
  expect(project.registries()).toEqual(forged)
  writeFileSync(project.path(REGISTRIES[0]), renderRegistry(approved))

  // An approval dated before the last one would never count, and it could not be taken out again.
  project.edit('lean/Fix/Shared.lean', '1000', '2000')
  const kept = project.registries()
  const early = await project.approve(['Fix.spend_limited'], person('yes', { date: '2026-12-21' }).session)
  expect(early.status).toBe(1)
  expect(early.stderr).toContain('an older approval was added after a newer one')
  expect(project.registries()).toEqual(kept)
})

test('a property that is unproven, has a counterexample or prints with a warning cannot be approved', { timeout: 600_000 }, async () => {
  const project = copy()
  const loaded = await loadConfig(project.configFile)
  const { stdout } = project.cli('verify', '--json')
  const { properties } = JSON.parse(stdout) as { properties: { source: string }[] }
  const counterexample = { input: { a: '0' }, conjunct: '0 < a', sides: '0 < 0' }
  await saveTests(loaded, {
    version: 1,
    module: 'Fix.Properties',
    tool: await propertyFingerprint(loaded),
    seed: 1,
    runs: 9,
    source: properties[0]?.source ?? '',
    properties: { spend_positive: { status: 'failed', cases: 9, met: 9, counterexample } },
  })
  const failed = await project.approve([], person('yes').session)
  expect(failed.status).toBe(1)
  expect(failed.stderr).toContain('Fix.spend_positive cannot be approved: zodac test found a counterexample')
  expect(failed.stderr).toContain('name them: Fix.spend_limited Fix.fee_table Fix.limit_positive')

  project.edit('lean/Fix/Properties.lean', '  simp only [limit]; omega', '  sorry')
  project.edit(
    'lean/Fix/Properties.lean',
    'theorem fee_table (a : Int) : Small.fee a = if a < 10 then 1 else if a < 50 then 2 else 3 := by\n  simp [translation_def]',
    'local instance (priority := high) flipped : LT Int := ⟨fun a b => b ≤ a⟩\n\ntheorem fee_table (a : Int) : a < a := Int.le_refl a',
  )
  const { asked, session } = person('yes')
  const both = await project.approve(['Fix.spend_limited', 'Fix.fee_table'], session)
  expect(both.status).toBe(1)
  expect(both.stderr).toMatch(/^Fix\.spend_limited cannot be approved: it is unproven; .*sorry/m)
  expect(both.stderr).toMatch(/^Fix\.fee_table cannot be approved: its printed form could mislead: /m)
  expect(asked).toEqual([])
  const warned = await project.property({ run: 'show', name: 'Fix.fee_table' })
  expect(warned.status).toBe(1)
  expect(warned.stdout).toMatch(/^warning: /)
  expect(warned.stdout).not.toMatch(/fee_table|telltale/i)
  expect(project.registry(0).approvals).toEqual([])
})

test('show prints no name, sentence or comment, and what a person approves cannot hide text', { timeout: 600_000 }, async () => {
  const project = copy()
  for (const [name, part] of [
    ['spend_positive', 'canSpend'],
    ['spend_limited', '1000'],
  ] as const) {
    const { status, stdout, stderr } = await project.property({ run: 'show', name: `Fix.${name}` })
    expect(status, stderr).toBe(0)
    expect(stdout).toContain(part)
    expect(stdout + stderr).not.toMatch(new RegExp(`telltale|${name}`, 'i'))
  }
  const registry = project.registry(0)
  const sentence = 'Fine.\u001b[2K\r\n  Process: full\u202e'
  writeFileSync(project.path(REGISTRIES[0]), renderRegistry({ ...registry, properties: registry.properties.map((p) => ({ ...p, sentence })) }))
  const { stdout } = await project.approve(['Fix.spend_positive'], person('no').session)
  expect(stdout).toContain('  Sentence: Fine.\\u{1b}[2K\\u{d}\\n  Process: full\\u{202e}\n')
})

const THREE_PARTS = `theorem fee_parts (a : Int) : 0 < Small.fee a ∧ Small.fee a ≤ 3 ∧ (a < 10 → Small.fee a = 1) := by
  refine ⟨?_, ?_, ?_⟩ <;> simp only [translation_def] <;> (repeat' split) <;> omega

`

test('examples hide which cases are mutants, and --answers prints only what differs', { timeout: 600_000 }, async () => {
  const project = copy()
  project.edit('lean/Fix/Properties.lean', 'end Fix\n', `${THREE_PARTS}end Fix\n`)
  const registry = project.registry(0)
  const added = { theorem: 'fee_parts', sentence: 'A fee is from 1 to 3, and 1 below 10.', assumptions: [], process: 'full' as const }
  writeFileSync(project.path(REGISTRIES[0]), renderRegistry({ ...registry, properties: [...registry.properties, added] }))
  const request = { run: 'examples', name: 'Fix.fee_table', answers: undefined, seed: 1 } as const
  await expect(project.property(request)).rejects.toThrow('the mutation result for Fix.Small is missing: run zodac mutate')
  const mutated = project.cli('mutate', '--runs', '200')
  expect(mutated.status, mutated.stdout + mutated.stderr).toBe(0)
  const { kills } = JSON.parse(readFileSync(project.path('lean/Fix/Small.mutation.json'), 'utf8')) as { kills: { theorem: string; input: unknown }[] }
  const killing = new Set(kills.filter((kill) => kill.theorem === 'Fix.fee_table').map(({ input }) => JSON.stringify(input)))
  expect(killing.size).toBeGreaterThanOrEqual(3)

  const printed = project.cli('property examples', 'Fix.fee_table', '--seed', '1')
  expect(printed.status, printed.stderr).toBe(0)
  expect(project.cli('property examples', 'Fix.fee_table', '--seed', '1').stdout).toBe(printed.stdout)
  const { theorem, cases, ...rest } = JSON.parse(printed.stdout) as { theorem: string; cases: { id: string; input: object; part: string; sides: string }[] }
  expect([theorem, cases.length, rest]).toEqual(['Fix.fee_table', 6, {}])
  expect(new Set(cases.map(({ part }) => part)).size).toBe(1)
  for (const example of cases) {
    expect(Object.keys(example)).toEqual(['id', 'input', 'part', 'sides'])
    expect(example.input).toEqual([expect.any(Number)])
    expect(example.sides).toMatch(/^left \{"\$bigint":"-?\d+"\}, right \{"\$bigint":"-?\d+"\}$/)
  }
  expect(printed.stdout + printed.stderr).not.toMatch(/mutant|kill|held|origin|change/i)

  const answers = project.path('answers.json')
  const judged = (given: object) => {
    writeFileSync(answers, JSON.stringify(given))
    const result = project.cli('property examples', 'Fix.fee_table', '--seed', '1', '--answers', answers)
    return { ...result, differences: result.status === 2 ? [] : (JSON.parse(result.stdout) as { differences: { id: string }[] }).differences }
  }
  const allRight = judged(Object.fromEntries(cases.map(({ id }) => [id, 'right'])))
  expect(allRight.status).toBe(1)
  const mutants = new Set(allRight.differences.map(({ id }) => id))
  expect(mutants.size).toBe(3)
  // The sides differ exactly where the statement `left = right` is false.
  for (const { id, sides } of cases) {
    const [left, right] = sides.replace('left ', '').split(', right ')
    expect([id, left !== right]).toEqual([id, mutants.has(id)])
  }
  const correct = Object.fromEntries(cases.map(({ id }) => [id, mutants.has(id) ? 'wrong' : 'right']))
  expect(judged(correct)).toMatchObject({ status: 0, differences: [] })
  const [skipped, ...others] = Object.entries(correct)
  expect(judged(Object.fromEntries(others))).toMatchObject({ status: 1, differences: [{ id: skipped?.[0] }] })
  expect(judged({ ...correct, [cases[0]?.id ?? '']: 'maybe' }).status).toBe(2)

  let later = 0
  for (const seed of [1, 2, 3]) {
    const several = { run: 'examples', name: 'Fix.fee_parts', seed } as const
    const shown = JSON.parse((await project.property({ ...several, answers: undefined })).stdout) as { cases: { id: string; part: string }[] }
    writeFileSync(answers, JSON.stringify(Object.fromEntries(shown.cases.map(({ id }) => [id, 'right']))))
    const { differences } = JSON.parse((await project.property({ ...several, answers })).stdout) as { differences: { id: string }[] }
    const broken = new Set(differences.map(({ id }) => id))
    const parts = (isBroken: boolean) => new Set(shown.cases.flatMap(({ id, part }) => (broken.has(id) === isBroken ? [part] : [])))
    expect([shown.cases.length, broken.size, parts(false).size]).toEqual([6, 3, 3])
    expect([...parts(false)]).toEqual(expect.arrayContaining([...parts(true)]))
    if ([...parts(true)].some((part) => !part.startsWith('0 <'))) later += 1
  }
  // Otherwise real cases that only ever show the first part would pass as well.
  expect(later).toBeGreaterThan(0)

  const saved = project.path('lean/Fix/Small.mutation.json')
  const result = readFileSync(saved, 'utf8')
  const isStale = () => expect(project.property(request)).rejects.toThrow('the mutation result for Fix.Small is stale: run zodac mutate')
  writeFileSync(saved, result.replace(/"properties": "\w+"/, '"properties": "older"'))
  await isStale()
  // From before the property was listed: without this, every case would be a real one.
  const earlier = JSON.parse(result) as { killsByProperty: Record<string, number> }
  delete earlier.killsByProperty['Fix.fee_table']
  writeFileSync(saved, JSON.stringify(earlier))
  await isStale()
})

test('without an approver list approve prints the line to add, and stops', { timeout: 600_000 }, async () => {
  const project = copy()
  rmSync(project.path('approvers'))
  project.commit()
  const before = project.registries()
  const { asked, session } = person('yes')
  const { status, stdout } = await project.approve([], session)
  expect(status).toBe(1)
  expect(stdout).toContain(`add this line to approvers and merge it to main:\n\n${owner.line}\n`)
  expect(asked).toEqual([])
  expect(project.registries()).toEqual(before)
  expect(existsSync(project.path('approvers'))).toBe(false)
})

test('every command stops at generated files that do not match the source, and at a property file that does not build', { timeout: 600_000 }, async () => {
  const project = copy()
  project.edit('lean/Fix/Properties.lean', '0 < a := by', '0 < a := by\n  exact missing_lemma')
  const requests: readonly PropertyRequest[] = [
    { run: 'list' },
    { run: 'show', name: 'Fix.spend_positive' },
    { run: 'approve', names: [], key: owner.file },
    { run: 'retire', name: 'Fix.spend_positive', key: owner.file },
  ]
  for (const request of requests) await expect(project.property(request, person('yes').session)).rejects.toThrow('the property files did not build')
  project.edit('small.theorem.ts', 'a < 100n', 'a < 50n')
  for (const request of [...requests, { run: 'examples', name: 'Fix.spend_positive', answers: undefined, seed: 1 } as const]) {
    const { status, stdout, stderr } = await project.property(request, person('yes').session)
    expect([request.run, status, stdout]).toEqual([request.run, 1, ''])
    expect(stderr).toContain('run zodac compile --config')
  }
})

test('the command line asks on the terminal itself', { timeout: 600_000 }, () => {
  const project = copy()
  const command = ['node', main, 'property', 'approve', 'Fix.spend_limited', '--config', project.configFile, '--key', owner.file]
    .map((part) => `'${part}'`)
    .join(' ')
  const inTerminal = (answer: string) =>
    spawnSync('script', ['-qec', command, '/dev/null'], { cwd: project.dir, encoding: 'utf8', env: gitEnv, input: `${answer}\n` })
  const refused = inTerminal('no')
  expect([refused.status, project.registry(0).approvals], refused.stdout).toEqual([1, []])
  const signed = inTerminal('yes')
  expect(signed.status, signed.stdout).toBe(0)
  expect(signed.stdout).toContain('Type yes to approve this property as written above: ')
  expect(signedBy(project.registry(0).approvals[0], project)).toMatchObject({ signer: 'owner' })
})

test('writeAll restores what it replaced when a later file cannot be written', async () => {
  const dir = temporaryDir('zodac-write-')
  const [first, second] = [join(dir, 'first'), join(dir, 'second')]
  writeFileSync(first, 'old')
  // A file cannot replace a directory.
  mkdirSync(second)
  await expect(
    writeAll([
      { path: first, before: 'old', text: 'new' },
      { path: second, before: '', text: 'new' },
    ]),
  ).rejects.toThrow()
  expect(readFileSync(first, 'utf8')).toBe('old')
  expect(readdirSync(dir)).toEqual(['first', 'second'])
})
