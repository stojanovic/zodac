import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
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

// A stand-in for `lake` on the PATH: `build` exits FAKE_BUILD_CODE, `exe translate --json` prints a text per
// function that depends only on its AST, and anything else prints FAKE_CHECK_STDOUT and exits FAKE_CHECK_CODE,
// so a test can feed verify any checker output.
const FAKE_LAKE = `#!/usr/bin/env node
const { readFileSync } = require('node:fs')
const { FAKE_BUILD_CODE = '0', FAKE_CHECK_CODE = '0', FAKE_CHECK_STDOUT = '' } = process.env
const [command, exe, flag, ...targets] = process.argv.slice(2)
if (command === 'build') process.exitCode = Number(FAKE_BUILD_CODE)
else if (exe === '@zodac/translate' && flag === '--json') {
  for (let i = 0; i < targets.length; i += 2) {
    const functions = JSON.parse(readFileSync(targets[i], 'utf8')).functions.map((fn) => ({
      name: fn.name,
      definition: 'def ' + fn.name + ' ' + JSON.stringify(fn.body),
      statement: 'theorem ' + fn.name + '__correct',
    }))
    const lines = (part) => functions.map((fn) => fn[part] + '\\n').join('')
    console.log(JSON.stringify({ module: targets[i + 1], definitions: lines('definition'), equivalence: lines('statement'), functions }))
  }
} else {
  console.log(FAKE_CHECK_STDOUT)
  process.exitCode = Number(FAKE_CHECK_CODE)
}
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

const verdictLine = (functions: readonly object[], module = 'Golden.Purchase') => JSON.stringify({ module, functions })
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

test('parseArgs reads init', () => {
  expect(parseArgs(['init'])).toEqual({ command: 'init' })
})

test.each([
  { label: 'an argument', args: ['shop'], message: "unexpected argument 'shop'" },
  { label: '--config', args: ['--config', 'c.json'], message: '--config does not apply to init' },
  { label: '--lean-project', args: ['--lean-project', 'p'], message: '--lean-project does not apply to init' },
  { label: '--json', args: ['--json'], message: '--json does not apply to init' },
  { label: '--check', args: ['--check'], message: '--check does not apply to init' },
  { label: '--key', args: ['--key', 'k'], message: '--key does not apply to init' },
  { label: 'an unknown option', args: ['--force'], message: '--force' },
])('parseArgs rejects init with $label', ({ args, message }) => {
  expect(() => parseArgs(['init', ...args])).toThrow(UsageError)
  expect(() => parseArgs(['init', ...args])).toThrow(message)
})

test('init from source exits 2 and writes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-init-'))
  const result = spawnSync('node', [main, 'init'], { cwd: dir, encoding: 'utf8' })
  expect(result.stderr).toBe('zodac: zodac init works only from an installed copy of Zodac\n')
  expect(result.status).toBe(2)
  expect(readdirSync(dir)).toEqual([])
})

test('the unknown-command message lists every command', () => {
  expect(() => parseArgs(['build'])).toThrow('use compile, verify, drt, test, mutate, property, watch, init, semantics or help')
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

test('parseArgs reads compile, verify, drt and watch with --config', () => {
  expect(parseArgs(['compile', '--config', 'zodac.config.json'])).toEqual({
    command: 'project',
    action: 'compile',
    config: 'zodac.config.json',
    check: false,
  })
  expect(parseArgs(['compile', '--config', 'c.json', '--check'])).toEqual({ command: 'project', action: 'compile', config: 'c.json', check: true })
  expect(parseArgs(['verify', '--config', 'c.json'])).toEqual({ command: 'project', action: 'verify', config: 'c.json', json: false })
  expect(parseArgs(['verify', '--config', 'c.json', '--json'])).toEqual({ command: 'project', action: 'verify', config: 'c.json', json: true })
  expect(parseArgs(['verify', '--config', 'c.json', '--base', 'main'])).toMatchObject({ action: 'verify', base: 'main', json: false })
  expect(parseArgs(['watch', '--config', 'c.json'])).toEqual({ command: 'project', action: 'watch', config: 'c.json' })
  expect(parseArgs(['drt', '--config', 'c.json'])).toEqual({ command: 'project', action: 'drt', config: 'c.json', runs: 1000, seed: undefined })
  expect(parseArgs(['drt', '--config', 'c.json', '--runs', '5', '--seed', '3'])).toEqual({
    command: 'project',
    action: 'drt',
    config: 'c.json',
    runs: 5,
    seed: 3,
  })
})

test('parseArgs reads test and mutate, with a fixed seed unless one is given', () => {
  const project = { command: 'project', config: 'c.json' }
  expect(parseArgs(['test', '--config', 'c.json'])).toEqual({ ...project, action: 'test', runs: 1000, seed: 20261222 })
  expect(parseArgs(['test', '--config', 'c.json', '--runs', '5', '--seed', '0'])).toEqual({ ...project, action: 'test', runs: 5, seed: 0 })
  const mutate = { ...project, action: 'mutate', base: undefined, module: undefined }
  expect(parseArgs(['mutate', '--config', 'c.json'])).toEqual({ ...mutate, runs: 300, seed: 20261222 })
  expect(parseArgs(['mutate', '--config', 'c.json', '--base', 'main', '--module', 'A.B', '--runs', '5', '--seed', '3'])).toEqual({
    ...mutate,
    base: 'main',
    module: 'A.B',
    runs: 5,
    seed: 3,
  })
})

test('parseArgs reads the property commands', () => {
  const read = (...args: readonly string[]) => parseArgs(['property', ...args, '--config', 'c.json'])
  const property = (request: object) => ({ command: 'project', action: 'property', config: 'c.json', request })
  expect(read('list')).toEqual(property({ run: 'list' }))
  expect(read('show', 'A.x')).toEqual(property({ run: 'show', name: 'A.x' }))
  expect(read('examples', 'A.x')).toEqual(property({ run: 'examples', name: 'A.x', answers: undefined, seed: 20261222 }))
  expect(read('examples', 'A.x', '--answers', 'a.json', '--seed', '0')).toEqual(property({ run: 'examples', name: 'A.x', answers: 'a.json', seed: 0 }))
  expect(read('approve', '--key', 'k')).toEqual(property({ run: 'approve', names: [], key: 'k' }))
  expect(read('approve', 'A.x', 'A.y', '--key', 'k')).toEqual(property({ run: 'approve', names: ['A.x', 'A.y'], key: 'k' }))
  expect(read('retire', 'A.x', '--key', 'k')).toEqual(property({ run: 'retire', name: 'A.x', key: 'k' }))
})

test.each([
  { label: 'no subcommand', args: [], message: 'missing property command: use list, show, examples, approve or retire' },
  { label: 'an unknown subcommand', args: ['sign'], message: "unknown property command 'sign': use list, show, examples, approve or retire" },
  { label: 'a name on list', args: ['list', 'A.x'], message: "unexpected argument 'A.x'" },
  { label: 'show without a name', args: ['show'], message: 'missing <Full.Name> for property show' },
  { label: 'show with two names', args: ['show', 'A.x', 'A.y'], message: "unexpected argument 'A.y'" },
  { label: 'approve without a key', args: ['approve'], message: 'missing --key <file> for property approve' },
  { label: 'approve with an empty key', args: ['approve', '--key', ''], message: 'missing --key <file> for property approve' },
  { label: 'retire without a key', args: ['retire', 'A.x'], message: 'missing --key <file> for property retire' },
  { label: 'retire without a name', args: ['retire', '--key', 'k'], message: 'missing <Full.Name> for property retire' },
  { label: '--key on show', args: ['show', 'A.x', '--key', 'k'], message: '--key applies only to property approve and property retire' },
  { label: '--answers on list', args: ['list', '--answers', 'a'], message: '--answers applies only to property examples' },
  { label: '--seed on approve', args: ['approve', '--key', 'k', '--seed', '1'], message: '--seed applies only to' },
  { label: 'a negative seed', args: ['examples', 'A.x', '--seed=-1'], message: '--seed' },
  { label: '--runs', args: ['examples', 'A.x', '--runs', '5'], message: '--runs does not apply to property' },
  { label: '--json', args: ['list', '--json'], message: '--json applies only to verify' },
  { label: '--base', args: ['list', '--base', 'main'], message: '--base applies only to verify --config and mutate' },
  { label: 'a flag that would skip the question', args: ['approve', '--key', 'k', '--yes'], message: '--yes' },
])('parseArgs rejects property with $label', ({ args, message }) => {
  expect(() => parseArgs(['property', ...args, '--config', 'c.json'])).toThrow(UsageError)
  expect(() => parseArgs(['property', ...args, '--config', 'c.json'])).toThrow(message)
})

test('parseArgs rejects --key and --answers on the other commands', () => {
  expect(() => parseArgs(['verify', '--config', 'c.json', '--key', 'k'])).toThrow('--key applies only to property approve and property retire')
  expect(() => parseArgs(['semantics', '--answers', 'a'])).toThrow('--answers applies only to property examples')
})

test.each(['watch', 'test', 'mutate', 'property'])('parseArgs rejects %s without --config', (command) => {
  expect(() => parseArgs([command])).toThrow(`missing --config <zodac.config.json> for ${command}`)
})

test('parseArgs rejects --base on verify without --config', () => {
  expect(() => parseArgs(['verify', '--module', 'M', '--base', 'main'])).toThrow('--base applies only to verify --config and mutate')
})

test('help names every command', () => {
  const { stdout, status } = run(['help'])
  expect(status).toBe(0)
  const commands = ['init', 'compile', 'verify', 'drt', 'test', 'mutate', 'property', 'watch', 'semantics', 'help']
  for (const command of commands) expect(stdout).toContain(`  zodac ${command}`)
})

test.each([
  { label: 'a file', args: ['compile', 'a.ts'], message: "'a.ts'" },
  { label: '--module', args: ['verify', '--module', 'M'], message: '--module' },
  { label: '--lean-project', args: ['drt', '--lean-project', 'lean'], message: '--lean-project' },
  { label: '--out', args: ['compile', '--out', 'o'], message: '--out' },
  { label: '--json on compile', args: ['compile', '--json'], message: '--json applies only to verify' },
  { label: '--json on drt', args: ['drt', '--json'], message: '--json applies only to verify' },
  { label: '--json on watch', args: ['watch', '--json'], message: '--json applies only to verify' },
  { label: 'semantics', args: ['semantics'], message: '--config applies only' },
  { label: 'zero runs', args: ['drt', '--runs', '0'], message: '--runs' },
  { label: '--runs on compile', args: ['compile', '--runs', '5'], message: '--runs applies only to drt, test, mutate and semantics' },
  { label: '--seed on verify', args: ['verify', '--seed', '5'], message: '--seed applies only to drt, test, mutate, property examples and semantics' },
  { label: '--module on test', args: ['test', '--module', 'M'], message: '--module does not apply' },
  { label: '--base on test', args: ['test', '--base', 'main'], message: '--base applies only to verify --config and mutate' },
  { label: '--lean-project on mutate', args: ['mutate', '--lean-project', 'lean'], message: '--lean-project' },
  { label: 'a lower-case module on mutate', args: ['mutate', '--module', 'm'], message: "invalid module name 'm'" },
  { label: 'zero runs on mutate', args: ['mutate', '--runs', '0'], message: '--runs' },
  { label: 'a negative seed on test', args: ['test', '--seed=-1'], message: '--seed' },
  { label: '--json on mutate', args: ['mutate', '--json'], message: '--json applies only to verify' },
  { label: '--programs on compile', args: ['compile', '--programs', '5'], message: '--programs applies only to semantics' },
  { label: '--programs on drt', args: ['drt', '--programs', '5'], message: '--programs applies only to semantics' },
])('parseArgs rejects --config with $label', ({ args, message }) => {
  expect(() => parseArgs([...args, '--config', 'c.json'])).toThrow(UsageError)
  expect(() => parseArgs([...args, '--config', 'c.json'])).toThrow(message)
})

const SMALL = `export type Point = { readonly x: bigint; readonly y: bigint }
export function moved(p: Point, x: bigint): Point {
  return { ...p, x: x }
}
export function unchanged(a: bigint): bigint {
  return a
}
`

type Source = { readonly file: string; readonly module: string; readonly mustProve: boolean; readonly text: string }

const small = (mustProve: boolean): Source => ({ file: 'small.theorem.ts', module: 'Small', mustProve, text: SMALL })

function writeConfig(project: string, sources: readonly Source[]): string {
  const config = join(project, 'zodac.config.json')
  const modules = sources.map(({ file, module, mustProve }) => ({ file, module, mustProve }))
  writeFileSync(config, JSON.stringify({ sourceRoot: '.', lean: '.', modules }))
  return config
}

/** A project of real theorem files whose generated files and lock `compile --config` wrote with the stand-in `lake`. */
function configProject(sources: readonly Source[]) {
  const { project, path } = fakeProject()
  // The lock hashes the tool's own Lean sources.
  for (const part of ['Ast', 'Codec', 'Drt', 'Semantics', 'StatementCheck', 'Translate', 'lean-toolchain']) {
    symlinkSync(join(root, 'lean', part), join(project, part))
  }
  for (const { file, text } of sources) writeFileSync(join(project, file), text)
  const config = writeConfig(project, sources)
  const env = { ...process.env, PATH: path }
  const compiled = run(['compile', '--config', config], env)
  expect(compiled.status, compiled.stderr).toBe(0)
  return { project, env, config }
}

const movedRejected = verdictLine([{ name: 'moved', status: 'rejected', reasons: ['statement mismatch'] }, proven('unchanged')], 'Small')
const smallProven = verdictLine([proven('moved'), proven('unchanged')], 'Small')
const hash = expect.stringMatching(/^[0-9a-f]{32}$/) as string

test('verify --config warns about an unproven function of a module that need not prove, and exits 0', { timeout: 60_000 }, () => {
  const { project, env, config } = configProject([small(false)])
  const result = run(['verify', '--config', config], { ...env, FAKE_CHECK_CODE: '1', FAKE_CHECK_STDOUT: movedRejected })
  expect(result.status, result.stderr).toBe(0)
  expect(result.stderr).toContain('warning: Small.moved is unproven (statement mismatch)')
  expect(result.stdout).toMatch(/^Small {2}\(small\.theorem\.ts, source [0-9a-f]{12}\)\n {2}translation proven +1\/2$/m)
  expect(result.stdout).toMatch(/^update +1 +0 +0% {2}below 90%$/m)
  expect(JSON.parse(readFileSync(join(project, 'Small.report.json'), 'utf8'))).toEqual({
    module: 'Small',
    file: 'small.theorem.ts',
    source: hash,
    mustProve: false,
    proven: 1,
    total: 2,
    functions: [
      {
        name: 'moved',
        source: hash,
        translation: { status: 'unproven', reasons: ['statement mismatch'] },
        nodeComparison: { status: 'not-run' },
        constructs: ['update'],
      },
      { name: 'unchanged', source: hash, translation: { status: 'proven', reasons: [] }, nodeComparison: { status: 'not-run' }, constructs: [] },
    ],
    mutation: { status: 'not-run' },
  })
})

test('verify --config fails with exit 1 when a module that must prove has an unproven function', { timeout: 60_000 }, () => {
  const { project, env, config } = configProject([small(true)])
  const result = run(['verify', '--config', config], { ...env, FAKE_CHECK_CODE: '1', FAKE_CHECK_STDOUT: movedRejected })
  expect(result.status, result.stderr).toBe(1)
  expect(result.stderr).toContain('error: Small.moved is unproven')
  expect(result.stdout).toMatch(/^ {2}translation proven +1\/2 \(must prove\)$/m)
  expect(JSON.parse(readFileSync(join(project, 'Small.report.json'), 'utf8'))).toMatchObject({ mustProve: true, proven: 1, total: 2 })
})

test('verify --config exits 0 when every function is proven, with no construct below 90%', { timeout: 60_000 }, () => {
  const { env, config } = configProject([small(true)])
  const result = run(['verify', '--config', config], { ...env, FAKE_CHECK_CODE: '0', FAKE_CHECK_STDOUT: smallProven })
  expect(result.status, result.stderr).toBe(0)
  expect(result.stderr).toBe('')
  expect(result.stdout).toMatch(/^update +1 +1 +100%$/m)
  expect(result.stdout).not.toContain('below 90%')
})

test('verify --config reports a module that declares only types as 0/0, without running the checker on it', { timeout: 60_000 }, () => {
  const types = { file: 'types.theorem.ts', module: 'Types', mustProve: true, text: 'export type Pair = { readonly left: bigint; readonly right: bigint }\n' }
  const { project, env, config } = configProject([types, small(true)])
  const result = run(['verify', '--config', config], { ...env, FAKE_CHECK_CODE: '0', FAKE_CHECK_STDOUT: smallProven })
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toMatch(/^Types {2}\(.*\)\n {2}translation proven +0\/0 \(must prove\)$/m)
  expect(JSON.parse(readFileSync(join(project, 'Types.report.json'), 'utf8'))).toEqual({
    module: 'Types',
    file: 'types.theorem.ts',
    source: hash,
    mustProve: true,
    proven: 0,
    total: 0,
    functions: [],
    mutation: { status: 'not-run' },
  })
})

test('verify --config exits 2 when a checker failure leaves the verdicts unknown, whatever mustProve says', { timeout: 60_000 }, () => {
  const { env, config } = configProject([small(false)])
  const result = run(['verify', '--config', config], { ...env, FAKE_CHECK_CODE: '2', FAKE_CHECK_STDOUT: '' })
  expect(result.status).toBe(2)
  expect(result.stderr).toContain('check-statements failed (exit 2)')
})

test('verify --config exits 2 when a module imports one the config lists after it', { timeout: 60_000 }, () => {
  const b = { file: 'b.theorem.ts', module: 'B', mustProve: false, text: 'export function inc(a: bigint): bigint {\n  return a + 1n\n}\n' }
  const text = "import { inc } from './b.theorem.ts'\nexport function twice(a: bigint): bigint {\n  return inc(inc(a))\n}\n"
  const a = { file: 'a.theorem.ts', module: 'A', mustProve: false, text }
  const { project, env } = configProject([b, a])
  const result = run(['verify', '--config', writeConfig(project, [a, b])], env)
  expect(result.status).toBe(2)
  expect(result.stderr).toContain('A imports B, which the config lists after it: list B first')
})

test.each([
  {
    label: 'a hand-edited generated file',
    file: 'Small.lean',
    edit: (text: string) => text + '-- edited\n',
    message: 'error: Small.lean is not what the source generates',
  },
  {
    label: 'a stale AST',
    file: 'small.theorem.ts',
    edit: (text: string) => text.replace('return a\n', 'return a + 1n\n'),
    message: 'error: Small.ast.json is out of date: Small changed',
  },
  {
    label: 'a removed function',
    file: 'small.theorem.ts',
    edit: (text: string) => text.replace(/export function unchanged[\s\S]*?\n}\n/, ''),
    message: 'error: Small.ast.json is out of date: Small changed',
  },
  {
    label: 'a lock with conflict markers, which says nothing of what changed',
    file: 'zodac.lock',
    edit: (text: string) => `<<<<<<< ours\n${text}`,
    message: 'zodac.lock line 1 is not valid',
  },
  {
    label: 'an edited lock line',
    file: 'zodac.lock',
    edit: (text: string) => text.replace(/^(Small\.unchanged .*definition:)\w{32}/m, `$1${'0'.repeat(32)}`),
    message: 'error: zodac.lock: Small.unchanged: the definition changed since the lock was written',
  },
])('verify --config stops at $label with exit 1, before it proves anything', { timeout: 60_000 }, ({ file, edit, message }) => {
  const { project, env, config } = configProject([small(false)])
  const before = readFileSync(join(project, file), 'utf8')
  const edited = edit(before)
  expect(edited).not.toBe(before)
  writeFileSync(join(project, file), edited)
  const result = run(['verify', '--config', config], { ...env, FAKE_CHECK_CODE: '0', FAKE_CHECK_STDOUT: smallProven })
  expect(result.status, result.stderr).toBe(1)
  expect(result.stderr).toContain(message)
  expect(result.stdout).toBe('')
  expect(existsSync(join(project, 'Small.report.json'))).toBe(false)
  const check = run(['compile', '--config', config, '--check'], env)
  expect(check.status, check.stderr).toBe(1)
  expect(check.stderr).toContain(message)
  expect(readFileSync(join(project, file), 'utf8')).toBe(edited)
})

test('verify --config --json prints one JSON report', { timeout: 60_000 }, () => {
  const { project, env, config } = configProject([small(true)])
  const result = run(['verify', '--json', '--config', config], { ...env, FAKE_CHECK_CODE: '0', FAKE_CHECK_STDOUT: smallProven })
  expect(result.status, result.stderr).toBe(0)
  expect(JSON.parse(result.stdout)).toEqual({
    version: 1,
    lean: readFileSync(join(root, 'lean/lean-toolchain'), 'utf8').trim(),
    zodac: hash,
    modules: [JSON.parse(readFileSync(join(project, 'Small.report.json'), 'utf8'))],
    properties: [],
  })
})

test('verify --config without properties calls git only when a base is given', { timeout: 60_000 }, () => {
  const { project, env, config } = configProject([small(true)])
  const bin = env.PATH.split(':')[0] ?? ''
  writeFileSync(join(bin, 'git'), `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(join(project, 'git-ran'))}, '')\nprocess.exit(1)\n`)
  chmodSync(join(bin, 'git'), 0o755)
  const checked = { ...env, FAKE_CHECK_CODE: '0', FAKE_CHECK_STDOUT: smallProven }
  const plain = run(['verify', '--config', config], checked)
  expect(plain.status, plain.stderr).toBe(0)
  expect(existsSync(join(project, 'git-ran'))).toBe(false)
  const based = run(['verify', '--config', config, '--base', 'main'], checked)
  expect(based.status, based.stderr).toBe(2)
  expect(based.stderr).toContain('there is no git repository at')
  expect(existsSync(join(project, 'git-ran'))).toBe(true)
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
