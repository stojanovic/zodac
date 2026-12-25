import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, expect, test } from 'vitest'
import { lakeBuild } from '../src/lake.ts'
import { verdicts } from '../src/verify.ts'
import { copyOf, main, type Name, twoModules } from './lean-project.ts'

const timeout = 600_000

let original: string

beforeAll(async () => {
  original = twoModules('zodac-verify-')
  // The proofs too, so that every test has the output of an earlier build that must not be used.
  const { ok, log } = await lakeBuild(join(original, 'lean'), ['Fix.Base.Equiv', 'Fix.Above.Equiv'])
  expect(ok, log).toBe(true)
}, timeout)

function copy() {
  const { dir, lean, equiv, breakProof, target } = copyOf(original)
  const breakDefinitions = (name: Name) => {
    const file = join(lean, `Fix/${name}.lean`)
    writeFileSync(file, readFileSync(file, 'utf8') + 'def broken : Int := missing_value\n')
  }
  /** What verify --config finds, which itself would stop at an edited file. */
  const judge = async () => {
    const { verdicts: found, ...rest } = await verdicts(lean, [target('Base'), target('Above')])
    const functions = [...found].flatMap(([module, own]) => own.map((v) => [`${module}.${v.name}`, [v.status, ...v.reasons].join(': ')]))
    return { ...rest, functions: Object.fromEntries(functions) as Record<string, string> }
  }
  const verifyModule = (name: Name, ...args: readonly string[]) =>
    spawnSync('node', [main, 'verify', '--module', `Fix.${name}`, '--lean-project', lean, ...args], { cwd: dir, encoding: 'utf8' })
  return { lean, equiv, breakProof, breakDefinitions, judge, verifyModule }
}

const rejected = (name: Name, line: number) => `Lean rejected the proof: broken on purpose (Fix/${name}/Equiv.lean:${line})`

const printed = (name: string, translation: string) => `${name}: translation from AST ${translation} | Node comparison: not run | properties: not tracked\n`

test('a failed proof leaves unproven what depends on it, in every module, and nothing else', { timeout }, async () => {
  const { breakProof, judge } = copy()
  const line = breakProof('Base', 'low__limit')
  expect(await judge()).toEqual({
    unbuilt: new Map(),
    firstError: undefined,
    functions: {
      'Fix.Base.low': `unproven: ${rejected('Base', line)}`,
      'Fix.Base.middle': 'unproven: depends on unproven low',
      'Fix.Base.high': 'unproven: depends on unproven low',
      'Fix.Base.sound': 'proven',
      'Fix.Above.across': 'unproven: depends on unproven Fix.Base.low',
      'Fix.Above.fine': 'proven',
    },
  })
})

test('definitions that do not build leave their module and its importer not checked', { timeout }, async () => {
  const { breakDefinitions, judge, verifyModule } = copy()
  breakDefinitions('Base')
  const { unbuilt, firstError, functions } = await judge()
  const reason = 'Fix.Base did not build'
  expect(unbuilt).toEqual(
    new Map([
      ['Fix.Base', reason],
      ['Fix.Above', reason],
    ]),
  )
  expect(new Set(Object.values(functions))).toEqual(new Set([`not-checked: ${reason}`]))
  expect(Object.keys(functions)).toHaveLength(6)
  expect(firstError).toMatch(/^error: Fix\/Base\.lean:\d+:\d+: .*missing_value/)
  expect(firstError).not.toMatch(/\n(?:error: |Some required )/)

  const own = verifyModule('Base')
  expect(own.status, own.stderr).toBe(2)
  expect(own.stdout).toBe(['low', 'middle', 'high', 'sound'].map((name) => printed(name, `not checked (${reason})`)).join(''))
  expect(own.stderr.endsWith(`The first error Lean reported:\n${firstError}\n`), own.stderr).toBe(true)
  const importer = verifyModule('Above', '--json')
  expect(importer.status, importer.stderr).toBe(2)
  expect(JSON.parse(importer.stdout)).toMatchObject({ functions: Array(2).fill({ translation: { status: 'not-checked', reasons: [reason] } }) })
})

test('definitions that do not build do not stop the module they do not touch', { timeout }, async () => {
  const { breakDefinitions, judge } = copy()
  breakDefinitions('Above')
  const { unbuilt, functions } = await judge()
  expect([...unbuilt.keys()]).toEqual(['Fix.Above'])
  expect(functions).toMatchObject({ 'Fix.Base.low': 'proven', 'Fix.Base.high': 'proven', 'Fix.Above.fine': 'not-checked: Fix.Above did not build' })
})

test("a proof only the project's Lean options reject is not proven", { timeout }, async () => {
  const { lean, equiv, breakProof, judge } = copy()
  const before = readFileSync(equiv('Base'), 'utf8').split('\n')
  const line = breakProof('Base', 'sound__limit')
  breakProof('Base', 'sound__limit', `  run_tac if Lean.warningAsError.get (← Lean.getOptions) then throwError "rejected by an option"\n${before[line - 1]}`)
  expect((await judge()).functions['Fix.Base.sound']).toBe('proven')
  const lakefile = join(lean, 'lakefile.toml')
  writeFileSync(lakefile, readFileSync(lakefile, 'utf8') + 'leanOptions = { warningAsError = true }\n')
  const { unbuilt, functions } = await judge()
  expect(unbuilt).toEqual(new Map())
  expect(functions['Fix.Base.sound']).toBe(`unproven: Lean rejected the proof: rejected by an option (Fix/Base/Equiv.lean:${line})`)
  expect(functions['Fix.Above.fine']).toBe('unproven: depends on unproven Fix.Base.sound')
  expect(functions['Fix.Base.high']).toBe('proven')
})

test('verify --module judges its own failed proofs one by one', { timeout }, () => {
  const { breakProof, verifyModule } = copy()
  const line = breakProof('Above', 'across__limit')
  const result = verifyModule('Above')
  expect(result.status, result.stderr).toBe(1)
  expect(result.stdout).toBe(printed('across', `unproven (${rejected('Above', line)})`) + printed('fine', 'proven'))
  expect(result.stderr).not.toContain('The first error Lean reported')
})

test('verify --module proves nothing over an imported module whose proofs do not build', { timeout }, () => {
  const { lean, breakProof, verifyModule } = copy()
  breakProof('Base', 'low__limit')
  const unproven = verifyModule('Above')
  expect(unproven.status, unproven.stderr).toBe(1)
  const why = 'unproven (equivalence module did not build: Fix.Base.Equiv did not build)'
  expect(unproven.stdout).toBe(printed('across', why) + printed('fine', why))

  // The output of the earlier build is still there.
  rmSync(join(lean, 'Fix/Base/Equiv.lean'))
  const missing = verifyModule('Above')
  expect(missing.status, missing.stdout + missing.stderr).toBe(1)
  expect(missing.stdout).not.toContain('AST proven')
})
