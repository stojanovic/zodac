import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'
import type { Report } from '../src/report.ts'
import type { SavedTests } from '../src/results.ts'
import { leanProject } from './lean-project.ts'

const root = resolve(import.meta.dirname, '../../..')
const main = join(root, 'packages/cli/src/main.ts')

const SMALL = `export type Point = { readonly x: bigint; readonly y: bigint }
export function doubled(a: bigint): bigint {
  return a + a
}
export function onCurve(p: Point): boolean {
  return p.x * p.x - 2n * p.y * p.y === 1n && p.y > 100n
}
export function height(p: Point): bigint {
  return p.y
}
`

const PROPERTIES = `import Fix.Small
namespace Fix
theorem doubled_even (a : Int) : Small.doubled a % 2 = 0 := by sorry
theorem doubled_grows (a : Int) : a < Small.doubled a := by sorry
theorem curve_positive (p : Small.Point) (h : Small.onCurve p = true) : 0 < Small.height p := by sorry
end Fix
`

// Solutions of x² - 2y² = 1 are too sparse for random search to meet the assumption without this file.
const INPUTS = `import fc from 'fast-check'
export const inputs = {
  'Fix.Small.Point': fc.constantFrom({ x: 577n, y: 408n }, { x: 3363n, y: 2378n }, { x: -577n, y: 408n }),
}
`

function project() {
  const dir = leanProject('zodac-test-')
  const config = join(dir, 'zodac.config.json')
  const configure = (value: object) => writeFileSync(config, JSON.stringify({ lean: 'lean', approvals: { signers: 'approvers', branch: 'main' }, ...value }))
  const run = (command: string, ...args: readonly string[]) =>
    spawnSync('node', [main, command, '--config', config, ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  return { dir, configure, run }
}

/** An empty commit on main: the gate compares with a base, and this one has no registry and no approver list. */
function commitBase(dir: string): void {
  const env = { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined }
  const identity = ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false']
  for (const args of [
    ['init', '--quiet', '-b', 'main'],
    [...identity, 'commit', '--quiet', '--allow-empty', '-m', 'empty'],
  ]) {
    const done = spawnSync('git', args, { cwd: dir, encoding: 'utf8', env })
    expect(done.status, done.stderr).toBe(0)
  }
}

const listed = (theorem: string) => ({ theorem, sentence: `${theorem} holds.`, assumptions: [], process: 'full' })

const saved = (dir: string, path: string) => JSON.parse(readFileSync(join(dir, 'lean', path), 'utf8')) as SavedTests

test('test reports each listed property, uses an inputs file, and verify shows the result until its source changes', { timeout: 600_000 }, () => {
  const { dir, configure, run } = project()
  writeFileSync(join(dir, 'small.theorem.ts'), SMALL)
  writeFileSync(join(dir, 'lean/Fix/Properties.lean'), PROPERTIES)
  const registry = { version: 1, module: 'Fix.Properties', checks: [], acceptedSurvivors: [], approvals: [] }
  const list = (...theorems: readonly string[]) =>
    writeFileSync(join(dir, 'lean/Fix/Properties.registry.json'), JSON.stringify({ ...registry, properties: theorems.map(listed) }))
  list('doubled_even', 'doubled_grows', 'curve_positive')
  const modules = [{ file: 'small.theorem.ts', module: 'Fix.Small', mustProve: false }]
  const properties = { module: 'Fix.Properties', covers: ['Fix.Small'] }
  configure({ sourceRoot: '.', modules, properties: [properties] })
  const compiled = run('compile')
  expect(compiled.status, compiled.stderr).toBe(0)

  const first = run('test', '--runs', '200')
  expect(first.status, first.stderr).toBe(1)
  expect(first.stdout).toMatch(/^Fix\.doubled_even: passed on 200 inputs, 200 met the assumptions$/m)
  expect(first.stdout).toMatch(/^Fix\.doubled_grows: FAILED on \d+ inputs, \d+ met the assumptions, counterexample .+$/m)
  expect(first.stdout).toMatch(/^Fix\.curve_positive: not tested: only \d+ of \d+ inputs met the assumptions, fewer than 10%$/m)
  const before = saved(dir, 'Fix/Properties.properties.json')
  expect(before).toMatchObject({ version: 1, module: 'Fix.Properties', seed: 20261222, runs: 200, properties: { doubled_grows: { status: 'failed' } } })

  mkdirSync(join(dir, 'node_modules'))
  symlinkSync(join(root, 'packages/drt/node_modules/fast-check'), join(dir, 'node_modules/fast-check'))
  writeFileSync(join(dir, 'inputs.ts'), INPUTS)
  configure({ sourceRoot: '.', modules, properties: [{ ...properties, inputs: 'inputs.ts' }] })
  list('doubled_even', 'curve_positive')
  const second = run('test', '--runs', '200', '--seed', '3')
  expect(second.status, second.stdout + second.stderr).toBe(0)
  expect(second.stdout).toMatch(/^Fix\.curve_positive: passed on 200 inputs, 200 met the assumptions$/m)
  const after = saved(dir, 'Fix/Properties.properties.json')
  expect(after).toMatchObject({ seed: 3, tool: before.tool })
  expect(after.source, 'the inputs file is part of what the result rests on').not.toBe(before.source)

  const outside = run('verify', '--json')
  expect(outside.status, outside.stdout).toBe(2)
  expect(outside.stderr).toContain('there is no git repository at')
  expect(outside.stdout).toBe('')
  commitBase(dir)

  // Passed tests do not make up for a proof by `sorry` or a missing approval.
  const verified = run('verify', '--json')
  expect(verified.status, verified.stderr).toBe(1)
  const [file] = (JSON.parse(verified.stdout) as Report).properties
  expect(file).toMatchObject({ file: 'lean/Fix/Properties.lean', modules: ['Fix.Small'], source: after.source, problems: [] })
  expect(file?.properties.map((p) => [p.name, p.status, p.tested.status, p.proof.status])).toEqual([
    ['Fix.doubled_even', 'tested', 'passed', 'unproven'],
    ['Fix.curve_positive', 'tested', 'passed', 'unproven'],
  ])
  for (const { proof, approval } of file?.properties ?? []) {
    expect(proof.reasons.join('\n')).toMatch(/sorry/)
    expect(approval).toEqual({ status: 'awaiting', reasons: ['there is no approver list'] })
  }

  writeFileSync(join(dir, 'lean/Fix/Properties.lean'), PROPERTIES + '-- edited\n')
  const stale = run('verify', '--json')
  expect(stale.status, stale.stderr).toBe(1)
  const tested = { status: 'stale', reason: 'the property file, its inputs, or a module it covers or imports, changed after the run' }
  expect((JSON.parse(stale.stdout) as Report).properties[0]?.properties.map((p) => [p.name, p.status, p.tested])).toEqual([
    ['Fix.doubled_even', 'stated', tested],
    ['Fix.curve_positive', 'stated', tested],
  ])
  expect(run('verify').stdout).toMatch(/: 2 listed, 0 proven, 0 tested but not proven, 2 only stated \| tests: 2 stale \| 0 approved, 2 awaiting \|/)

  // The committed Lean is now about another program than the source.
  writeFileSync(join(dir, 'small.theorem.ts'), SMALL.replace('a + a', 'a * 3n'))
  const kept = readFileSync(join(dir, 'lean/Fix/Properties.properties.json'), 'utf8')
  const refused = run('test', '--runs', '200')
  expect(refused.status).toBe(1)
  expect(refused.stderr).toContain('Fix/Small.lean is out of date: Fix.Small changed')
  expect(refused.stdout).toBe('')
  expect(readFileSync(join(dir, 'lean/Fix/Properties.properties.json'), 'utf8')).toBe(kept)
})

test("a project's own programs never run in place of Zodac's", { timeout: 600_000 }, () => {
  const { dir, configure, run } = project()
  const lakefile = join(dir, 'lean/lakefile.toml')
  const programs = ['translate', 'check-statements', 'drt-eval', 'check-properties', 'property-run']
  const executables = programs.map((name, i) => `\n[[lean_exe]]\nname = "${name}"\nroot = "Own${i}"\n`)
  writeFileSync(lakefile, readFileSync(lakefile, 'utf8') + executables.join(''))
  for (const i of programs.keys()) writeFileSync(join(dir, `lean/Own${i}.lean`), 'this does not build\n')
  writeFileSync(join(dir, 'small.theorem.ts'), 'export function doubled(a: bigint): bigint {\n  return a + a\n}\n')
  writeFileSync(
    join(dir, 'lean/Fix/Properties.lean'),
    'import Fix.Small.Equiv\ntheorem Fix.even (a : Int) : Fix.Small.doubled a % 2 = 0 := by unfold Fix.Small.doubled; omega\n',
  )
  const registry = { version: 1, module: 'Fix.Properties', checks: [], properties: [listed('even')], acceptedSurvivors: [], approvals: [] }
  writeFileSync(join(dir, 'lean/Fix/Properties.registry.json'), JSON.stringify(registry))
  configure({
    sourceRoot: '.',
    modules: [{ file: 'small.theorem.ts', module: 'Fix.Small', mustProve: true }],
    properties: [{ module: 'Fix.Properties', covers: ['Fix.Small'] }],
  })
  commitBase(dir)
  for (const [command, ...args] of [['compile'], ['drt', '--runs', '5'], ['test', '--runs', '5']] as const) {
    const done = run(command, ...args)
    expect(done.status, `${command}: ${done.stdout}${done.stderr}`).toBe(0)
  }
  const verified = run('verify')
  expect(verified.stdout, verified.stderr).toMatch(/translation proven +1\/1/)
  expect(verified.stdout).toContain('1 listed, 1 proven')
  const single = ['small.theorem.ts', '--module', 'Fix.Single', '--lean-project', 'lean', '--out', 'lean']
  const compiled = spawnSync('node', [main, 'compile', ...single], { cwd: dir, encoding: 'utf8' })
  expect(compiled.status, compiled.stderr).toBe(0)
})

test('test exits 2 for a listed theorem that does not exist, for a file that does not build, and without property files', { timeout: 600_000 }, () => {
  const { dir, configure, run } = project()
  writeFileSync(join(dir, 'small.theorem.ts'), SMALL)
  writeFileSync(join(dir, 'lean/Fix/Properties.lean'), PROPERTIES)
  const registry = { version: 1, module: 'Fix.Properties', checks: [], properties: [listed('missing')], acceptedSurvivors: [], approvals: [] }
  writeFileSync(join(dir, 'lean/Fix/Properties.registry.json'), JSON.stringify(registry))
  const modules = [{ file: 'small.theorem.ts', module: 'Fix.Small', mustProve: false }]
  configure({ sourceRoot: '.', modules, properties: [{ module: 'Fix.Properties', covers: ['Fix.Small'] }] })
  expect(run('compile').status).toBe(0)
  const missing = run('test')
  expect(missing.status, missing.stdout).toBe(2)
  expect(missing.stderr).toContain('Fix.Properties has no theorem missing')
  writeFileSync(join(dir, 'lean/Fix/Properties.lean'), PROPERTIES.replace('Small.doubled a % 2', 'Small.tripled a % 2'))
  const broken = run('test')
  expect(broken.status, broken.stdout).toBe(2)
  expect(broken.stderr).toContain('the property files did not build')
  configure({ sourceRoot: '.', modules })
  const none = run('test')
  expect(none.status).toBe(2)
  expect(none.stderr).toContain("lists no 'properties'")
})

test('no listed property of the golden modules has a counterexample, and every one gets a result', { timeout: 600_000 }, () => {
  const { dir, configure, run } = project()
  const golden = JSON.parse(readFileSync(join(root, 'zodac.config.json'), 'utf8')) as { modules: { file: string }[]; properties: { module: string }[] }
  const paths = golden.properties.map((p) => p.module.replaceAll('.', '/'))
  for (const path of paths) {
    mkdirSync(join(dir, 'lean', path, '..'), { recursive: true })
    for (const suffix of ['.lean', '.registry.json']) copyFileSync(join(root, 'lean', path + suffix), join(dir, 'lean', path + suffix))
  }
  configure({ sourceRoot: root, modules: golden.modules.map((m) => ({ ...m, file: join(root, m.file) })), properties: golden.properties })
  const compiled = run('compile')
  expect(compiled.status, compiled.stderr).toBe(0)
  const result = run('test', '--runs', '200')
  expect(result.status, result.stdout + result.stderr).toBe(0)
  for (const path of paths) {
    const registry = JSON.parse(readFileSync(join(root, 'lean', `${path}.registry.json`), 'utf8')) as { properties: { theorem: string }[] }
    const { properties } = saved(dir, `${path}.properties.json`)
    expect(Object.keys(properties)).toEqual(registry.properties.map((p) => p.theorem))
    const untested = Object.entries(properties).filter(([, p]) => p.status !== 'passed')
    expect(untested, path).toEqual([])
  }
})
