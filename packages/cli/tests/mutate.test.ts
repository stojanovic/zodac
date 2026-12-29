import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'
import type { Lock } from '../src/lock.ts'
import { changedModules } from '../src/mutate.ts'
import type { Report } from '../src/report.ts'
import type { SavedMutation } from '../src/results.ts'
import { leanProject } from './lean-project.ts'

const root = resolve(import.meta.dirname, '../../..')
const main = join(root, 'packages/cli/src/main.ts')

const SMALL = `export function capped(a: bigint, cap: bigint): bigint {
  return a > cap ? cap : a
}
export function isCode(a: bigint): boolean {
  return a > 0n && a < 100n
}
`
const OTHER = 'export function inc(a: bigint): bigint {\n  return a + 1n\n}\n'

const PROPERTIES = `import Fix.Small
namespace Fix
theorem capped_le (a cap : Int) : Small.capped a cap ≤ cap := by sorry
theorem code_positive (a : Int) (h : Small.isCode a = true) : 0 < a := by sorry
theorem idle (a cap : Int) : Small.capped a cap = Small.capped a cap := by sorry
theorem excused (a cap : Int) : Small.capped a cap = Small.capped a cap := by sorry
theorem wrong (a cap : Int) : Small.capped a cap = a := by sorry
end Fix
`

function project() {
  const dir = leanProject('zodac-mutate-')
  const config = join(dir, 'zodac.config.json')
  const configure = (value: object) => writeFileSync(config, JSON.stringify({ lean: 'lean', approvals: { signers: 'approvers', branch: 'main' }, ...value }))
  const run = (command: string, ...args: readonly string[]) =>
    spawnSync('node', [main, command, '--config', config, ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  return { dir, configure, run }
}

type Listed = { readonly theorem: string; readonly killsNothing?: string }

const listed = (p: Listed) => ({ theorem: p.theorem, sentence: 'It holds.', assumptions: [], process: 'full', killsNothing: p.killsNothing })

const GOOD: readonly Listed[] = [
  { theorem: 'capped_le' },
  { theorem: 'code_positive' },
  { theorem: 'idle' },
  { theorem: 'excused', killsNothing: 'it says a value equals itself' },
]

/** Fix.Small, which the property file covers, and Fix.Other, which none does. */
function smallProject() {
  const { dir, configure, run } = project()
  writeFileSync(join(dir, 'small.theorem.ts'), SMALL)
  writeFileSync(join(dir, 'other.theorem.ts'), OTHER)
  writeFileSync(join(dir, 'lean/Fix/Properties.lean'), PROPERTIES)
  const register = (properties: readonly Listed[], acceptedSurvivors: readonly object[] = []) => {
    const registry = {
      version: 1,
      module: 'Fix.Properties',
      checks: ['Fix.Small.isCode'],
      properties: properties.map(listed),
      acceptedSurvivors,
      approvals: [],
    }
    writeFileSync(join(dir, 'lean/Fix/Properties.registry.json'), JSON.stringify(registry))
  }
  register(GOOD)
  const modules = [
    { file: 'small.theorem.ts', module: 'Fix.Small', mustProve: false },
    { file: 'other.theorem.ts', module: 'Fix.Other', mustProve: false },
  ]
  configure({ sourceRoot: '.', modules, properties: [{ module: 'Fix.Properties', covers: ['Fix.Small'] }] })
  const compile = () => {
    const compiled = run('compile')
    expect(compiled.status, compiled.stderr).toBe(0)
  }
  compile()
  const git = (...args: readonly string[]) => {
    const done = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined },
    })
    expect(done.status, done.stderr).toBe(0)
  }
  return { dir, git, run, register, compile, result: join(dir, 'lean/Fix/Small.mutation.json') }
}

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as SavedMutation

test('mutate scores rules and checks apart, names survivors and idle properties, and an accepted survivor still counts', { timeout: 900_000 }, () => {
  const { git, run, register, result } = smallProject()
  const first = run('mutate', '--runs', '200')
  expect(first.status, first.stdout + first.stderr).toBe(0)
  expect(first.stdout).toContain('Fix.Other: no property covers it\n')
  const saved = read(result)
  expect(saved).toMatchObject({ version: 1, module: 'Fix.Small', seed: 20261222, runs: 200 })
  expect(saved.scores.rules.killed).toBeGreaterThan(0)
  expect(saved.scores.checks.killed).toBeGreaterThan(0)
  const [survivor] = saved.survivors.filter((s) => s.function === 'capped')
  if (survivor === undefined) throw new Error('capping at an equal value is the same function, so its mutant must survive')
  const place = `survivor small.theorem.ts:${survivor.line}:${survivor.column} ${survivor.change}`
  expect(first.stdout).toContain(`    ${place}\n`)
  expect(first.stdout).toContain('Fix.idle killed nothing')
  expect(first.stdout).not.toContain('Fix.excused killed nothing')
  expect(first.stdout).not.toContain('Fix.capped_le killed nothing')

  const { change, function: fn } = survivor
  register(GOOD, [{ module: 'Fix.Small', function: fn, change, reason: 'both sides are equal there' }])
  // The gate needs a base to compare with, and still fails: these theorems are `sorry` and nobody approved them.
  git('init', '--quiet', '-b', 'main')
  git('commit', '--quiet', '--allow-empty', '-m', 'empty')
  const verified = run('verify')
  expect(verified.status, verified.stderr).toBe(1)
  expect(verified.stdout).toMatch(/: 4 listed, 0 proven, 0 tested but not proven, 4 only stated \| tests: 4 not run \| 0 approved, 4 awaiting \|/)
  expect(verified.stdout).toContain(`    ${place} (accepted: both sides are equal there)\n`)
  const { killed, survived } = saved.scores.rules
  expect(verified.stdout).toContain(`${killed} of ${killed + survived} killed, ${survived} survived`)

  register(GOOD.slice(0, 2))
  const stale = run('verify', '--json')
  expect(stale.status, stale.stderr).toBe(1)
  const [small, other] = (JSON.parse(stale.stdout) as Report).modules
  expect(small?.mutation).toEqual({ status: 'stale', reason: 'the listed properties changed after the run' })
  expect(other?.mutation).toEqual({ status: 'not-run' })
})

test('mutate --base runs only modules whose lock entries differ, and nothing when none does', { timeout: 900_000 }, () => {
  const { git, dir, run, compile, result } = smallProject()
  git('init', '--quiet')
  git('add', 'small.theorem.ts')
  git('commit', '--quiet', '-m', 'no lock yet')
  git('add', 'zodac.lock')
  git('commit', '--quiet', '-m', 'lock')

  const same = run('mutate', '--base', 'HEAD')
  expect(same.status, same.stderr).toBe(0)
  expect(same.stdout).toBe('no module to mutate: their zodac.lock entries are the same at HEAD\n')
  expect(existsSync(result)).toBe(false)

  const unlocked = run('mutate', '--base', 'HEAD~1', '--runs', '60')
  expect(unlocked.status, unlocked.stderr).toBe(0)
  expect(unlocked.stdout).toContain('Fix.Other: no property covers it\n')
  expect(existsSync(result)).toBe(true)
  rmSync(result)

  writeFileSync(join(dir, 'other.theorem.ts'), OTHER.replace('1n', '2n'))
  compile()
  const other = run('mutate', '--base', 'HEAD')
  expect(other.status, other.stderr).toBe(0)
  expect(other.stdout).toBe('Fix.Other: no property covers it\n')
  expect(existsSync(result)).toBe(false)
  const neither = run('mutate', '--base', 'HEAD', '--module', 'Fix.Small')
  expect(neither.stdout).toMatch(/^no module to mutate/)

  const unknown = run('mutate', '--base', 'no-such-commit')
  expect(unknown.status).toBe(2)
  expect(unknown.stderr).toContain("cannot read the base 'no-such-commit'")
})

test('mutate stops with exit 1 at a property the unchanged module breaks, and saves no score', { timeout: 900_000 }, () => {
  const { run, register, result } = smallProject()
  register([...GOOD, { theorem: 'wrong' }])
  const stopped = run('mutate', '--module', 'Fix.Small', '--runs', '60')
  expect(stopped.status, stopped.stdout + stopped.stderr).toBe(1)
  expect(stopped.stderr).toContain('wrong of Fix.Properties on the unchanged Fix.Small is false')
  expect(existsSync(result)).toBe(false)
  const unlisted = run('mutate', '--module', 'Fix.Missing')
  expect(unlisted.status).toBe(2)
  expect(unlisted.stderr).toContain('Fix.Missing is not listed in the config')
})

const LIMITS = [
  {
    name: 'takes the bound from a range does not fill the memory',
    change: 'drop days <= 400n',
    source: `import { range } from '@zodacjs/stdlib'
export function isPlan(days: bigint, rate: bigint): boolean {
  return days <= 400n && range(0n, days).every((d) => d * rate <= 100000n)
}
`,
    theorem: 'theorem bounded (days rate : Int) (h : Small.isPlan days rate = true) : days ≤ 400 := by sorry',
  },
  {
    name: 'takes the bound from a range over a product does not either',
    change: 'drop nights * guests * rooms <= 400n',
    source: `import { range } from '@zodacjs/stdlib'
export function isPlan(nights: bigint, guests: bigint, rooms: bigint): boolean {
  return nights * guests * rooms <= 400n && range(0n, nights * guests * rooms).every((d) => d <= 4000n)
}
`,
    theorem: 'theorem bounded (a b c : Int) (h : Small.isPlan a b c = true) : a * b * c ≤ 400 := by sorry',
  },
  {
    name: 'does the same where the import holds a comment',
    change: 'drop a * a * a * a <= 400n',
    source: `import { range } from /* shared */ '@zodacjs/stdlib'
export function isPlan(a: bigint): boolean {
  return a * a * a * a <= 400n && range(0n, a * a * a * a).every((d) => d <= 4000n)
}
`,
    theorem: 'theorem bounded (a : Int) (h : Small.isPlan a = true) : a * a * a * a ≤ 400 := by sorry',
  },
  {
    name: 'drops a limit far above the small inputs is noticed',
    change: 'drop if (cents > 1000000n) return false',
    source: `export function isTransfer(cents: bigint, fee: bigint): boolean {
  if (cents <= 0n) return false
  if (cents > 1000000n) return false
  return fee >= 0n && fee <= cents
}
`,
    theorem: 'theorem bounded (cents fee : Int) (h : Small.isTransfer cents fee = true) : cents + fee ≤ 2000000 := by sorry',
  },
]

test.for(LIMITS)('a change that $name', { timeout: 900_000 }, ({ change, source, theorem }) => {
  const { dir, configure, run } = project()
  mkdirSync(join(dir, 'node_modules/@zodacjs'), { recursive: true })
  symlinkSync(join(root, 'packages/stdlib'), join(dir, 'node_modules/@zodacjs/stdlib'))
  writeFileSync(join(dir, 'small.theorem.ts'), source)
  writeFileSync(join(dir, 'lean/Fix/Properties.lean'), `import Fix.Small\nnamespace Fix\n${theorem}\nend Fix\n`)
  const registry = { version: 1, module: 'Fix.Properties', checks: [], acceptedSurvivors: [], approvals: [], properties: [listed({ theorem: 'bounded' })] }
  writeFileSync(join(dir, 'lean/Fix/Properties.registry.json'), JSON.stringify(registry))
  const modules = [{ file: 'small.theorem.ts', module: 'Fix.Small', mustProve: false }]
  configure({ sourceRoot: '.', modules, properties: [{ module: 'Fix.Properties', covers: ['Fix.Small'] }] })
  expect(run('compile').status).toBe(0)
  const done = run('mutate')
  expect(done.status, done.stderr.slice(-300)).toBe(0)
  const { kills } = read(join(dir, 'lean/Fix/Small.mutation.json'))
  expect(kills.map((kill) => kill.change)).toContain(change)
})

const RULES = `import type { Checked } from '@zodacjs/stdlib'
export type Point = { readonly x: bigint; readonly y: bigint }
export type Unused = Checked<bigint, 'Unused'>
export function isTen(a: bigint, b: bigint): boolean {
  return a + b === 10n
}
export function next(a: bigint): bigint {
  return a + 1n
}
export function total(p: Point): bigint {
  return p.x + p.y
}
export function unused(n: bigint): Unused | null {
  return n > 0n ? (n as Unused) : null
}
`

test('mutate judges a changed assumption, a property that uses a helper file, and each file with its own inputs', { timeout: 900_000 }, () => {
  const { dir, configure, run } = project()
  mkdirSync(join(dir, 'node_modules/@zodacjs'), { recursive: true })
  symlinkSync(join(root, 'packages/drt/node_modules/fast-check'), join(dir, 'node_modules/fast-check'))
  symlinkSync(join(root, 'packages/stdlib'), join(dir, 'node_modules/@zodacjs/stdlib'))
  writeFileSync(join(dir, 'small.theorem.ts'), RULES)
  writeFileSync(join(dir, 'lean/Fix/Base.lean'), 'namespace Fix\ndef step : Int := 1\nend Fix\n')
  writeFileSync(
    join(dir, 'lean/Fix/Helper.lean'),
    'import Fix.Small\nimport Fix.Base\nnamespace Fix\ndef moved (a : Int) : Int := Small.next a - step\nend Fix\n',
  )
  const files = {
    One: `import Fix.Helper
namespace Fix
theorem sum_is_ten (a b : Int) (h : Small.isTen a b = true) : a + b = 10 := by sorry
theorem next_moves (a : Int) : moved a = a := by sorry
theorem left_total (p : Small.Point) : Small.total p = p.x + 1 := by sorry
end Fix
`,
    Two: `import Fix.Small
namespace Fix
theorem right_total (p : Small.Point) : Small.total p = p.y := by sorry
end Fix
`,
  }
  const theorems = { One: ['sum_is_ten', 'next_moves', 'left_total'], Two: ['right_total'] }
  // Each statement holds only for the points of its own file.
  const points = { One: 'x: fc.bigInt(), y: fc.constant(1n)', Two: 'x: fc.constant(0n), y: fc.bigInt()' }
  for (const name of ['One', 'Two'] as const) {
    writeFileSync(join(dir, `lean/Fix/${name}.lean`), files[name])
    const registry = { version: 1, module: `Fix.${name}`, checks: [], acceptedSurvivors: [], approvals: [] }
    const properties = theorems[name].map((theorem) => listed({ theorem }))
    writeFileSync(join(dir, `lean/Fix/${name}.registry.json`), JSON.stringify({ ...registry, properties }))
    const inputs = `import fc from 'fast-check'\nexport const inputs = { 'Fix.Small.Point': fc.record({ ${points[name]} }) }\n`
    writeFileSync(join(dir, `${name}.inputs.ts`), inputs)
  }
  configure({
    sourceRoot: '.',
    modules: [{ file: 'small.theorem.ts', module: 'Fix.Small', mustProve: false }],
    properties: ['One', 'Two'].map((name) => ({ module: `Fix.${name}`, covers: ['Fix.Small'], inputs: `${name}.inputs.ts` })),
  })
  const compiled = run('compile')
  expect(compiled.status, compiled.stderr).toBe(0)
  const done = run('mutate')
  expect(done.status, done.stdout + done.stderr).toBe(0)
  const { kills, survivors, scores } = read(join(dir, 'lean/Fix/Small.mutation.json'))
  const killedBy = (theorem: string) => kills.filter((kill) => kill.theorem === `Fix.${theorem}`).map((kill) => `${kill.function} ${kill.change}`)
  expect(killedBy('sum_is_ten')).toEqual(expect.arrayContaining(['isTen + -> -', 'isTen 10n -> 11n']))
  expect(killedBy('next_moves')).toContain('next + -> -')
  expect(killedBy('left_total')).toContain('total + -> -')
  expect(killedBy('right_total')).toContain('total + -> -')
  // No property says anything of this brand, so nothing was judged and nothing survived.
  expect(survivors.filter((each) => each.function === 'unused')).toEqual([])
  expect(scores.rules.notTested).toBeGreaterThan(0)
  expect(scores.rules.invalid).toBe(0)
})

test('the golden properties kill mutants, and a file that covers more modules is not judged idle after one of them', { timeout: 900_000 }, () => {
  const { dir, configure, run } = project()
  const golden = JSON.parse(readFileSync(join(root, 'zodac.config.json'), 'utf8')) as { modules: { file: string }[]; properties: { module: string }[] }
  for (const { module } of golden.properties) {
    const path = module.replaceAll('.', '/')
    mkdirSync(join(dir, 'lean', path, '..'), { recursive: true })
    for (const suffix of ['.lean', '.registry.json']) copyFileSync(join(root, 'lean', path + suffix), join(dir, 'lean', path + suffix))
  }
  configure({ sourceRoot: root, modules: golden.modules.map((m) => ({ ...m, file: join(root, m.file) })), properties: golden.properties })
  const compiled = run('compile')
  expect(compiled.status, compiled.stderr).toBe(0)

  const purchase = run('mutate', '--module', 'Golden.Purchase', '--runs', '100')
  expect(purchase.status, purchase.stdout + purchase.stderr).toBe(0)
  const saved = read(join(dir, 'lean/Golden/Purchase.mutation.json'))
  expect(saved.scores.rules.killed).toBeGreaterThan(0)
  expect(saved.kills.every((kill) => kill.theorem.startsWith('Golden.Purchase.'))).toBe(true)
  expect(existsSync(join(dir, 'lean/Golden/Decision.mutation.json'))).toBe(false)

  const rules = run('mutate', '--module', 'Golden.CreditWallet.Rules', '--runs', '60')
  expect(rules.status, rules.stdout + rules.stderr).toBe(0)
  expect(read(join(dir, 'lean/Golden/CreditWallet/Rules.mutation.json')).scores.rules.killed).toBeGreaterThan(0)
  const others = ['Money', 'Wallet', 'Cycles'].map((name) => `Golden.CreditWallet.${name}`).join(', ')
  expect(rules.stdout).toContain(`Golden.CreditWallet.Properties: no current result for ${others}, so`)
  expect(rules.stdout).not.toContain('killed nothing')
})

const entry = { ast: 'a'.repeat(32), definition: 'b'.repeat(32), statement: 'c'.repeat(32) }
const lock = (entries: Record<string, typeof entry>): Lock => ({ lean: 'v1', zodac: 'z', entries: new Map(Object.entries(entries)) })

test('changedModules finds a changed, an added and a removed entry, and keeps a module apart from one named under it', () => {
  const base = lock({ 'A.f': entry, 'A.B.f': entry, 'C.f': entry, 'D.f': entry })
  expect(changedModules(base, base)).toEqual(new Set())
  const current = lock({ 'A.f': entry, 'A.B.f': { ...entry, statement: '0'.repeat(32) }, 'C.f': entry, 'C.g': entry })
  expect(changedModules(base, current)).toEqual(new Set(['A.B', 'C', 'D']))
})
