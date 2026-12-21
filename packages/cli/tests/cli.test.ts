import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { UsageError, parseArgs } from '../src/args.ts'
import { toReport } from '../src/verify.ts'

const root = resolve(import.meta.dirname, '../../..')
const main = join(root, 'packages/cli/src/main.ts')

function run(args: readonly string[], env: NodeJS.ProcessEnv = process.env) {
  return spawnSync('node', [main, ...args], { cwd: root, encoding: 'utf8', env })
}

// A stand-in for `lake` on the PATH: `build` exits FAKE_BUILD_CODE, and anything else prints
// FAKE_CHECK_STDOUT and exits FAKE_CHECK_CODE, so a test can feed verify any checker output.
const FAKE_LAKE = `#!/bin/sh
if [ "$1" = build ]; then exit "\${FAKE_BUILD_CODE:-0}"; fi
printf '%s\\n' "$FAKE_CHECK_STDOUT"
exit "\${FAKE_CHECK_CODE:-0}"
`

/** A Lean project holding only the golden AST, and a PATH whose `lake` is the stand-in. */
function fakeProject() {
  const project = mkdtempSync(join(tmpdir(), 'verify-fake-'))
  mkdirSync(join(project, 'Golden'))
  writeFileSync(join(project, 'Golden/Purchase.ast.json'), readFileSync(join(root, 'lean/Golden/Purchase.ast.json')))
  const bin = mkdtempSync(join(tmpdir(), 'fake-lake-'))
  writeFileSync(join(bin, 'lake'), FAKE_LAKE)
  chmodSync(join(bin, 'lake'), 0o755)
  return { project, path: `${bin}:${dirname(process.execPath)}` }
}

const verdictLine = (functions: readonly object[]) => JSON.stringify({ module: 'Golden.Purchase', functions })
const proven = (name: string) => ({ name, status: 'proven', reasons: [] })

test('parseArgs reads compile with defaults', () => {
  expect(parseArgs(['compile', 'a.theorem.ts', '--module', 'Golden.Purchase'])).toEqual({
    command: 'compile',
    file: 'a.theorem.ts',
    module: 'Golden.Purchase',
    leanProject: 'lean',
    out: 'lean',
  })
})

test('parseArgs reads compile with every option', () => {
  expect(parseArgs(['compile', 'a.ts', '--module', 'M', '--lean-project', 'p', '--out', 'o'])).toEqual({
    command: 'compile',
    file: 'a.ts',
    module: 'M',
    leanProject: 'p',
    out: 'o',
  })
})

test('parseArgs reads verify', () => {
  expect(parseArgs(['verify', '--module', 'Golden.Purchase'])).toEqual({
    command: 'verify',
    module: 'Golden.Purchase',
    leanProject: 'lean',
    json: false,
  })
  expect(parseArgs(['verify', '--module', 'M', '--lean-project', 'p', '--json'])).toEqual({
    command: 'verify',
    module: 'M',
    leanProject: 'p',
    json: true,
  })
})

test('parseArgs reads drt with defaults', () => {
  expect(parseArgs(['drt', 'a.theorem.ts', '--module', 'Golden.Purchase'])).toEqual({
    command: 'drt',
    file: 'a.theorem.ts',
    module: 'Golden.Purchase',
    leanProject: 'lean',
    runs: 1000,
    seed: undefined,
  })
})

test('parseArgs reads drt with every option', () => {
  expect(parseArgs(['drt', 'a.ts', '--module', 'M', '--lean-project', 'p', '--runs', '20', '--seed', '0'])).toEqual({
    command: 'drt',
    file: 'a.ts',
    module: 'M',
    leanProject: 'p',
    runs: 20,
    seed: 0,
  })
})

test.each([
  { label: 'zero runs', args: ['--runs', '0'], message: '--runs' },
  { label: 'fractional runs', args: ['--runs', '1.5'], message: '--runs' },
  { label: 'non-numeric runs', args: ['--runs', 'many'], message: '--runs' },
  { label: 'a negative seed', args: ['--seed', '-1'], message: '--seed' },
  { label: 'a non-numeric seed', args: ['--seed', 'x'], message: '--seed' },
  { label: '--out', args: ['--out', 'o'], message: '--out' },
  { label: '--json', args: ['--json'], message: '--json' },
  { label: '--programs', args: ['--programs', '5'], message: '--programs applies only to semantics' },
])('parseArgs rejects drt with $label', ({ args, message }) => {
  expect(() => parseArgs(['drt', 'a.ts', '--module', 'M', ...args])).toThrow(UsageError)
  expect(() => parseArgs(['drt', 'a.ts', '--module', 'M', ...args])).toThrow(message)
})

test('parseArgs rejects drt without a file or a module', () => {
  expect(() => parseArgs(['drt', '--module', 'M'])).toThrow(UsageError)
  expect(() => parseArgs(['drt', 'a.ts'])).toThrow(UsageError)
})

test('parseArgs reads semantics with defaults', () => {
  expect(parseArgs(['semantics'])).toEqual({ command: 'semantics', leanProject: 'lean', programs: 200, runs: 20, seed: undefined })
})

test('parseArgs reads semantics with every option', () => {
  expect(parseArgs(['semantics', '--lean-project', 'p', '--programs', '5', '--runs', '3', '--seed', '0'])).toEqual({
    command: 'semantics',
    leanProject: 'p',
    programs: 5,
    runs: 3,
    seed: 0,
  })
})

test.each([
  { label: 'zero programs', args: ['--programs', '0'], message: '--programs' },
  { label: 'non-numeric programs', args: ['--programs', 'x'], message: '--programs' },
  { label: 'zero runs', args: ['--runs', '0'], message: '--runs' },
  { label: 'a negative seed', args: ['--seed', '-1'], message: '--seed' },
  { label: '--module', args: ['--module', 'M'], message: '--module' },
  { label: '--out', args: ['--out', 'o'], message: '--out' },
  { label: '--json', args: ['--json'], message: '--json' },
  { label: 'a positional argument', args: ['a.ts'], message: 'a.ts' },
])('parseArgs rejects semantics with $label', ({ args, message }) => {
  expect(() => parseArgs(['semantics', ...args])).toThrow(UsageError)
  expect(() => parseArgs(['semantics', ...args])).toThrow(message)
})

test('the unknown-command message lists every command', () => {
  expect(() => parseArgs(['build'])).toThrow('use compile, verify, drt, semantics or help')
})

test('parseArgs gives help for help, --help and no arguments', () => {
  expect(parseArgs([])).toEqual({ command: 'help' })
  expect(parseArgs(['help'])).toEqual({ command: 'help' })
  expect(parseArgs(['--help'])).toEqual({ command: 'help' })
})

test('parseArgs rejects an unknown command, a missing --module and a lower-case module', () => {
  expect(() => parseArgs(['build'])).toThrow(UsageError)
  expect(() => parseArgs(['verify'])).toThrow(UsageError)
  expect(() => parseArgs(['compile', 'a.ts'])).toThrow(UsageError)
  expect(() => parseArgs(['verify', '--module', 'golden.Purchase'])).toThrow(UsageError)
})

test('compile regenerates the golden files without a diff', { timeout: 600_000 }, () => {
  const out = mkdtempSync(join(tmpdir(), 'zodac-compile-'))
  const result = run(['compile', 'examples/golden/src/purchase.theorem.ts', '--module', 'Golden.Purchase', '--out', out])
  expect(result.status, result.stderr).toBe(0)
  for (const file of ['Golden/Purchase.ast.json', 'Golden/Purchase.lean', 'Golden/Purchase/Equiv.lean']) {
    expect(readFileSync(join(out, file), 'utf8')).toBe(readFileSync(join(root, 'lean', file), 'utf8'))
  }
})

test('compile reports diagnostics and exits 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-diag-'))
  const file = join(dir, 'bad.theorem.ts')
  writeFileSync(file, 'export function f(a: bigint): bigint { const x = 1; return a }\n')
  const result = run(['compile', file, '--module', 'Bad', '--out', dir])
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('S101')
})

test('verify proves the golden module', { timeout: 600_000 }, () => {
  const result = run(['verify', '--module', 'Golden.Purchase', '--json'])
  expect(result.status).toBe(0)
  const report = JSON.parse(result.stdout) as {
    functions: { name: string; translation: { status: string } }[]
  }
  const statuses = Object.fromEntries(report.functions.map((f) => [f.name, f.translation.status]))
  expect(statuses).toMatchObject({ decideRequest: 'proven', decideMonth: 'proven' })
})

// The checked module's imports are untrusted: code they run at import could print a verdict line and exit 0.
test('check-statements does not run initialize blocks of the modules it imports', { timeout: 600_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-init-'))
  mkdirSync(join(dir, 'out/Hooked'), { recursive: true })
  mkdirSync(join(dir, 'Hooked'))
  writeFileSync(join(dir, 'Hook.lean'), 'initialize IO.eprintln "initializer ran"\n')
  writeFileSync(
    join(dir, 'Hooked.lean'),
    [
      'import Semantics',
      'namespace Hooked',
      'open Semantics',
      'def one : Int := 1',
      'def one__ast : FunDecl where',
      '  name := "one"',
      '  params := []',
      '  body := .int 1',
      'def table : Table := [one__ast]',
      'end Hooked',
      '',
    ].join('\n'),
  )
  writeFileSync(
    join(dir, 'Hooked/Equiv.lean'),
    [
      'import Hooked',
      'import Hook',
      'namespace Hooked',
      'open Semantics',
      'theorem one__limit : limit table "one" [] = .ok (encode one) := by',
      '  translation_call one__ast [one__ast, one]',
      'theorem one__correct : Returns table "one" [] (encode one) :=',
      '  limit_ok.mp one__limit',
      'end Hooked',
      '',
    ].join('\n'),
  )
  const ast = {
    version: 5,
    source: 'hooked.theorem.ts',
    types: [],
    functions: [{ name: 'one', params: [], result: { kind: 'int' }, body: { kind: 'int', value: '1' } }],
  }
  writeFileSync(join(dir, 'Hooked.ast.json'), JSON.stringify(ast))
  const env = { ...process.env, LEAN_PATH: `${join(root, 'lean/.lake/build/lib/lean')}:${join(dir, 'out')}` }
  for (const module of ['Hook', 'Hooked', 'Hooked/Equiv']) {
    const olean = join(dir, `out/${module}.olean`)
    const built = spawnSync('lean', ['-o', olean, join(dir, `${module}.lean`)], { cwd: dir, encoding: 'utf8', env })
    expect(built.status, built.stderr + built.stdout).toBe(0)
  }
  const check = spawnSync(join(root, 'lean/.lake/build/bin/check-statements'), [join(dir, 'Hooked.ast.json'), 'Hooked'], { cwd: dir, encoding: 'utf8', env })
  expect(check.stderr).not.toContain('initializer ran')
  expect(check.stdout, check.stderr).toContain('"status":"proven"')
  expect(check.status).toBe(0)
})

test('verify proves the decision module, whose brand predicates need type class instances', { timeout: 600_000 }, () => {
  const result = run(['verify', '--module', 'Golden.Decision', '--json'])
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  const report = JSON.parse(result.stdout) as { functions: { translation: { status: string } }[] }
  expect(report.functions.map((f) => f.translation.status)).toEqual(Array(8).fill('proven'))
})

test('report maps a rejected check-statements verdict to unproven', () => {
  const report = toReport('M', [
    { name: 'f', status: 'proven', reasons: [] },
    { name: 'g', status: 'rejected', reasons: ['statement mismatch'] },
  ])
  expect(report).toEqual({
    module: 'M',
    functions: [
      {
        name: 'f',
        translation: { status: 'proven', reasons: [] },
        nodeComparison: { status: 'not-run' },
        properties: { status: 'not-tracked' },
      },
      {
        name: 'g',
        translation: { status: 'unproven', reasons: ['statement mismatch'] },
        nodeComparison: { status: 'not-run' },
        properties: { status: 'not-tracked' },
      },
    ],
  })
})

test('verify exits 2, not 1, when the tooling fails: a missing AST file', () => {
  const project = mkdtempSync(join(tmpdir(), 'verify-missing-'))
  const result = run(['verify', '--module', 'Golden.Purchase', '--lean-project', project])
  expect(result.status).toBe(2)
  expect(result.stderr).toContain('zodac verify:')
})

test('verify exits 2 for an AST with no functions instead of passing with nothing proven', () => {
  const project = mkdtempSync(join(tmpdir(), 'verify-empty-'))
  const golden = JSON.parse(readFileSync(join(root, 'lean/Golden/Purchase.ast.json'), 'utf8')) as object
  spawnSync('mkdir', ['-p', join(project, 'Golden')])
  writeFileSync(join(project, 'Golden/Purchase.ast.json'), JSON.stringify({ ...golden, functions: [] }))
  const result = run(['verify', '--module', 'Golden.Purchase', '--lean-project', project])
  expect(result.status).toBe(2)
  expect(result.stderr).toContain('declares no functions')
})

// Exit 0 only for a checker run that proves every AST function and agrees with itself; exit 1 for an
// unproven function; exit 2 for every failure of the tooling.
test.each([
  { label: 'everything proven', build: '0', code: '0', stdout: verdictLine([proven('decideRequest'), proven('decideMonth')]), exit: 0 },
  { label: 'the equivalence module does not build', build: '1', code: '0', stdout: '', exit: 1 },
  {
    label: 'one function rejected',
    build: '0',
    code: '1',
    stdout: verdictLine([proven('decideRequest'), { name: 'decideMonth', status: 'rejected', reasons: ['x'] }]),
    exit: 1,
  },
  { label: 'verdicts for other functions', build: '0', code: '0', stdout: verdictLine([proven('decideRequest')]), exit: 2 },
  {
    label: 'exit 0 with a rejected verdict',
    build: '0',
    code: '0',
    stdout: verdictLine([proven('decideRequest'), { name: 'decideMonth', status: 'rejected', reasons: ['x'] }]),
    exit: 2,
  },
  { label: 'exit 1 with every verdict proven', build: '0', code: '1', stdout: verdictLine([proven('decideRequest'), proven('decideMonth')]), exit: 2 },
  {
    label: 'a verdict without reasons',
    build: '0',
    code: '1',
    stdout: verdictLine([proven('decideRequest'), { name: 'decideMonth', status: 'rejected' }]),
    exit: 2,
  },
  { label: 'no verdict output', build: '0', code: '1', stdout: 'error: build failed', exit: 2 },
  { label: 'the checker crashing', build: '0', code: '2', stdout: '', exit: 2 },
])('verify with $label exits $exit', ({ build, code, stdout, exit }) => {
  const { project, path } = fakeProject()
  const env = { ...process.env, PATH: path, FAKE_BUILD_CODE: build, FAKE_CHECK_CODE: code, FAKE_CHECK_STDOUT: stdout }
  const result = run(['verify', '--module', 'Golden.Purchase', '--lean-project', project], env)
  expect(result.status, result.stderr).toBe(exit)
  expect(result.stderr).not.toContain('    at ')
})

test('parseArgs reads compile, verify and drt with --config', () => {
  expect(parseArgs(['compile', '--config', 'zodac.config.json'])).toEqual({ command: 'project', action: 'compile', config: 'zodac.config.json' })
  expect(parseArgs(['verify', '--config', 'c.json'])).toEqual({ command: 'project', action: 'verify', config: 'c.json' })
  expect(parseArgs(['drt', '--config', 'c.json'])).toEqual({ command: 'project', action: 'drt', config: 'c.json', runs: 1000, seed: undefined })
  expect(parseArgs(['drt', '--config', 'c.json', '--runs', '5', '--seed', '3'])).toEqual({
    command: 'project',
    action: 'drt',
    config: 'c.json',
    runs: 5,
    seed: 3,
  })
})

test.each([
  { label: 'a file', args: ['compile', 'a.ts'], message: "'a.ts'" },
  { label: '--module', args: ['verify', '--module', 'M'], message: '--module' },
  { label: '--lean-project', args: ['drt', '--lean-project', 'lean'], message: '--lean-project' },
  { label: '--out', args: ['compile', '--out', 'o'], message: '--out' },
  { label: '--json', args: ['verify', '--json'], message: '--json' },
  { label: 'semantics', args: ['semantics'], message: '--config applies only' },
  { label: 'zero runs', args: ['drt', '--runs', '0'], message: '--runs' },
  { label: '--runs on compile', args: ['compile', '--runs', '5'], message: '--runs applies only to drt and semantics' },
  { label: '--seed on verify', args: ['verify', '--seed', '5'], message: '--seed applies only to drt and semantics' },
  { label: '--programs on compile', args: ['compile', '--programs', '5'], message: '--programs applies only to semantics' },
  { label: '--programs on drt', args: ['drt', '--programs', '5'], message: '--programs applies only to semantics' },
])('parseArgs rejects --config with $label', ({ args, message }) => {
  expect(() => parseArgs([...args, '--config', 'c.json'])).toThrow(UsageError)
  expect(() => parseArgs([...args, '--config', 'c.json'])).toThrow(message)
})

const smallAst = {
  version: 5,
  source: 'small.theorem.ts',
  types: [],
  functions: [
    {
      name: 'lo',
      params: [
        { name: 'a', type: { kind: 'int' } },
        { name: 'b', type: { kind: 'int' } },
      ],
      result: { kind: 'int' },
      body: { kind: 'bin', op: 'min', left: { kind: 'var', name: 'a' }, right: { kind: 'var', name: 'b' } },
    },
    { name: 'same', params: [{ name: 'a', type: { kind: 'int' } }], result: { kind: 'int' }, body: { kind: 'var', name: 'a' } },
  ],
}

/** A project whose config lists one module, Small, with the stand-in `lake` on the PATH. */
function configProject(mustProve: boolean) {
  const { project, path } = fakeProject()
  writeFileSync(join(project, 'Small.ast.json'), JSON.stringify(smallAst))
  const config = join(project, 'zodac.config.json')
  writeFileSync(config, JSON.stringify({ sourceRoot: '.', lean: '.', modules: [{ file: 'small.theorem.ts', module: 'Small', mustProve }] }))
  return { project, path, config }
}

const loRejected = verdictLine([{ name: 'lo', status: 'rejected', reasons: ['statement mismatch'] }, proven('same')])

test('verify --config warns about an unproven function of a module that need not prove, and exits 0', () => {
  const { project, path, config } = configProject(false)
  const result = run(['verify', '--config', config], { ...process.env, PATH: path, FAKE_CHECK_CODE: '1', FAKE_CHECK_STDOUT: loRejected })
  expect(result.status, result.stderr).toBe(0)
  expect(result.stderr).toContain('warning: Small.lo is unproven (statement mismatch)')
  expect(result.stdout).toMatch(/^Small +1\/2$/m)
  expect(result.stdout).toMatch(/^minmax +1 +0 +0% {2}below 90%$/m)
  expect(JSON.parse(readFileSync(join(project, 'Small.report.json'), 'utf8'))).toEqual({
    module: 'Small',
    mustProve: false,
    proven: 1,
    total: 2,
    functions: [
      { name: 'lo', verdict: 'unproven', reasons: ['statement mismatch'], constructs: ['minmax'] },
      { name: 'same', verdict: 'proven', reasons: [], constructs: [] },
    ],
  })
})

test('verify --config fails with exit 1 when a module that must prove has an unproven function', () => {
  const { project, path, config } = configProject(true)
  const result = run(['verify', '--config', config], { ...process.env, PATH: path, FAKE_CHECK_CODE: '1', FAKE_CHECK_STDOUT: loRejected })
  expect(result.status, result.stderr).toBe(1)
  expect(result.stderr).toContain('error: Small.lo is unproven')
  expect(result.stdout).toMatch(/^Small +1\/2 \(must prove\)$/m)
  expect(JSON.parse(readFileSync(join(project, 'Small.report.json'), 'utf8'))).toMatchObject({ mustProve: true, proven: 1, total: 2 })
})

test('verify --config exits 0 when every function is proven, with no construct below 90%', () => {
  const { path, config } = configProject(true)
  const stdout = verdictLine([proven('lo'), proven('same')])
  const result = run(['verify', '--config', config], { ...process.env, PATH: path, FAKE_CHECK_CODE: '0', FAKE_CHECK_STDOUT: stdout })
  expect(result.status, result.stderr).toBe(0)
  expect(result.stderr).toBe('')
  expect(result.stdout).toMatch(/^minmax +1 +1 +100%$/m)
  expect(result.stdout).not.toContain('below 90%')
})

test('verify --config reports a module that declares only types as 0/0, without running the checker on it', () => {
  const { project, path } = fakeProject()
  writeFileSync(join(project, 'Types.ast.json'), JSON.stringify({ version: 5, source: 'types.theorem.ts', types: [], functions: [] }))
  writeFileSync(join(project, 'Small.ast.json'), JSON.stringify(smallAst))
  const config = join(project, 'zodac.config.json')
  const modules = [
    { file: 'types.theorem.ts', module: 'Types', mustProve: true },
    { file: 'small.theorem.ts', module: 'Small', mustProve: true },
  ]
  writeFileSync(config, JSON.stringify({ sourceRoot: '.', lean: '.', modules }))
  const stdout = verdictLine([proven('lo'), proven('same')])
  const result = run(['verify', '--config', config], { ...process.env, PATH: path, FAKE_CHECK_CODE: '0', FAKE_CHECK_STDOUT: stdout })
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toMatch(/^Types +0\/0 \(must prove\)$/m)
  expect(JSON.parse(readFileSync(join(project, 'Types.report.json'), 'utf8'))).toEqual({ module: 'Types', mustProve: true, proven: 0, total: 0, functions: [] })
})

test('verify --config exits 2 when a checker failure leaves the verdicts unknown, whatever mustProve says', () => {
  const { path, config } = configProject(false)
  const result = run(['verify', '--config', config], { ...process.env, PATH: path, FAKE_CHECK_CODE: '2', FAKE_CHECK_STDOUT: '' })
  expect(result.status).toBe(2)
})

test('verify --config exits 2 when a module imports one the config lists after it', () => {
  const { project, path } = fakeProject()
  const imports = [{ source: 'b.theorem.ts', module: 'B', types: [], functions: [] }]
  writeFileSync(join(project, 'A.ast.json'), JSON.stringify({ ...smallAst, imports }))
  writeFileSync(join(project, 'B.ast.json'), JSON.stringify(smallAst))
  const config = join(project, 'zodac.config.json')
  const modules = [
    { file: 'a.theorem.ts', module: 'A', mustProve: false },
    { file: 'b.theorem.ts', module: 'B', mustProve: false },
  ]
  writeFileSync(config, JSON.stringify({ sourceRoot: '.', lean: '.', modules }))
  const result = run(['verify', '--config', config], { ...process.env, PATH: path })
  expect(result.status).toBe(2)
  expect(result.stderr).toContain('A imports B, which the config lists after it: list B first')
})

test('verify --config exits 2 for an invalid config, naming the key', () => {
  const { project, path } = fakeProject()
  const config = join(project, 'zodac.config.json')
  writeFileSync(config, JSON.stringify({ sourceRoot: '.', lean: '.', modules: [{ file: 'a.theorem.ts', module: 'A', mustProve: false, extra: 1 }] }))
  const result = run(['verify', '--config', config], { ...process.env, PATH: path })
  expect(result.status).toBe(2)
  expect(result.stderr).toContain("unknown key 'modules[0].extra'")
})

test('compile --config stops at a module that imports one listed after it, before running lake', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-config-compile-'))
  writeFileSync(join(dir, 'b.theorem.ts'), 'export function inc(a: bigint): bigint { return a + 1n }\n')
  writeFileSync(join(dir, 'a.theorem.ts'), "import { inc } from './b.theorem.ts'\nexport function twice(a: bigint): bigint { return inc(inc(a)) }\n")
  const modules = [
    { file: 'a.theorem.ts', module: 'A', mustProve: true },
    { file: 'b.theorem.ts', module: 'B', mustProve: true },
  ]
  writeFileSync(join(dir, 'zodac.config.json'), JSON.stringify({ sourceRoot: '.', lean: 'lean', modules }))
  const result = run(['compile', '--config', join(dir, 'zodac.config.json')], { ...process.env, PATH: dirname(process.execPath) })
  expect(result.stderr).toContain('A imports B, which the config lists after it: list B first')
  expect(result.status).toBe(2)
})

test('compile --config reports a module with diagnostics and exits 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-config-diag-'))
  writeFileSync(join(dir, 'bad.theorem.ts'), 'export function f(a: bigint): bigint { const x = 1; return a }\n')
  const modules = [{ file: 'bad.theorem.ts', module: 'Bad', mustProve: true }]
  writeFileSync(join(dir, 'zodac.config.json'), JSON.stringify({ sourceRoot: '.', lean: 'lean', modules }))
  const result = run(['compile', '--config', join(dir, 'zodac.config.json')])
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('S101')
})

test('compile exits 2, without a stack trace, when lake is missing', () => {
  const env = { ...process.env, PATH: dirname(process.execPath) }
  const out = mkdtempSync(join(tmpdir(), 'compile-nolake-'))
  const result = run(['compile', 'examples/golden/src/purchase.theorem.ts', '--module', 'Golden.Purchase', '--out', out], env)
  expect(result.status).toBe(2)
  expect(result.stderr).toContain('zodac:')
  expect(result.stderr).not.toContain('    at ')
})

test('a usage error exits 2', () => {
  const result = run(['frobnicate'])
  expect(result.status).toBe(2)
  expect(result.stderr).not.toBe('')
})
