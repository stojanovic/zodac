import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Value } from '@zodac/codec'
import type { AstModule } from '@zodac/frontend'
import { afterEach, beforeAll, expect, test } from 'vitest'
import { requestsFor } from '../src/inputs.ts'
import { describe, type Job, mutate, type Requests, run } from '../src/runner.ts'

const LEAN_TIMEOUT = 600_000
const lean = path.resolve(import.meta.dirname, '../../../lean')
const FIXTURES = 'PropertyRun.Fixtures'
const WALLET = 'Golden.CreditWallet.Properties'

beforeAll(() => {
  const built = spawnSync('lake', ['build', 'property-run', FIXTURES, WALLET], { cwd: lean, encoding: 'utf8' })
  if (built.status !== 0) throw new Error(`${built.stdout}\n${built.stderr}`)
}, LEAN_TIMEOUT)

const requests = (entries: Readonly<Record<string, readonly (readonly Value[])[]>>): Requests => new Map(Object.entries(entries))

test(
  'a statement that holds on every input is tested with no failure, and each gives one case per input',
  () => {
    const [result] = run({ lean, module: FIXTURES, requests: requests({ nat_binder: [[1n], [0n], [7n]] }), each: true })
    expect(result).toMatchObject({ theorem: 'nat_binder', status: 'tested', inputs: 3, held: 2, failed: 0, noPremise: 0, invalid: 0 })
    expect(result?.hypotheses).toEqual([{ text: '0 < n', firstUnmet: 1 }])
    expect(result?.cases?.map((each) => each.outcome)).toEqual(['held', 'no-premise', 'held'])
    expect(result?.counterexample).toBeUndefined()
    const [plain] = run({ lean, module: FIXTURES, requests: requests({ nat_binder: [[1n]] }) })
    expect(plain?.cases).toBeUndefined()
  },
  LEAN_TIMEOUT,
)

test(
  'an input that meets the hypotheses but the premise of no conjunct is not counted as held',
  () => {
    const inputs = [
      [1n, 0n],
      [1n, 9n],
      [-1n, 0n],
    ]
    const [result] = run({ lean, module: FIXTURES, requests: requests({ guarded_conclusion: inputs }), each: true })
    expect(result).toMatchObject({ inputs: 3, held: 1, failed: 0, noPremise: 1, invalid: 0 })
    const shown = { conjunct: 'a + b = a', sides: 'left {"$bigint":"1"}, right {"$bigint":"1"}' }
    expect(result?.cases?.map((each) => each.parts)).toEqual([[shown], undefined, undefined])
    expect(result?.hypotheses).toEqual([{ text: '0 ≤ a', firstUnmet: 1 }])
    expect(result?.conjuncts).toEqual([
      { text: 'a + b = a', reached: 1 },
      { text: 'a < a + b', reached: 0 },
    ])
  },
  LEAN_TIMEOUT,
)

test(
  'a value a brand refuses is counted as unreadable, not as an input that met nothing',
  () => {
    const [result] = run({ lean, module: FIXTURES, requests: requests({ brand_binder: [[5n], [12n]] }) })
    expect(result).toMatchObject({ held: 1, failed: 0, noPremise: 0, invalid: 1 })
    expect(result?.firstInvalid).toBeTypeOf('string')
  },
  LEAN_TIMEOUT,
)

test(
  'describe gives a spec or the reason there is none, and running a statement without one is untestable',
  () => {
    const described = new Map(describe({ lean, module: FIXTURES }).map((each) => [each.theorem, each]))
    expect(described.get('nat_binder')?.spec?.binders).toEqual([{ name: 'n', type: { kind: 'nat' } }])
    const untestable = described.get('function_binder')
    expect(untestable?.spec).toBeUndefined()
    expect(untestable?.reason).toBeTypeOf('string')
    const [result] = run({ lean, module: FIXTURES, requests: requests({ unbounded_conclusion: [[1n]] }) })
    expect(result?.status).toBe('untestable')
    expect(result?.reason).toBeTypeOf('string')
  },
  LEAN_TIMEOUT,
)

test(
  'an evaluation past the time limit is a timeout, and the theorem after it still runs in a new process',
  () => {
    const spec = describe({ lean, module: WALLET }).find((each) => each.theorem === 'closeCycles_iterates')?.spec
    if (spec === undefined) throw new Error('closeCycles_iterates has no spec')
    const [[input] = []] = requestsFor(new Map([['closeCycles_iterates', spec]]), { runs: 1, seed: 1 }).get('closeCycles_iterates') ?? []
    const results = run({
      lean,
      module: WALLET,
      requests: requests({ closeCycles_iterates: [[input as Value, 10n ** 12n]], carried_le_previous: [[5n, 3n]] }),
    })
    expect(results.map((each) => [each.theorem, each.status])).toEqual([
      ['closeCycles_iterates', 'timeout'],
      ['carried_le_previous', 'tested'],
    ])
    expect(JSON.stringify(results[0]?.input)).toContain('1000000000000')
    expect(results[1]?.held).toBe(1)
  },
  LEAN_TIMEOUT,
)

test(
  'a theorem or a module that does not exist is an error',
  () => {
    expect(() => run({ lean, module: FIXTURES, requests: requests({ nat_binder: [[1n]], no_such_theorem: [[1n]] }) })).toThrow(
      /exited with 2:[\s\S]*no_such_theorem/,
    )
    expect(() => describe({ lean, module: 'PropertyRun.NoSuchModule' })).toThrow(/exited with 2:[\s\S]*NoSuchModule/)
  },
  LEAN_TIMEOUT,
)

test('no requests give no results, and a project without the binary is an error', () => {
  expect(run({ lean, module: FIXTURES, requests: new Map() })).toEqual([])
  expect(() => describe({ lean: os.tmpdir(), module: FIXTURES })).toThrow(/property-run/)
})

const leanFile = (module: string) => path.join(lean, `${module.replaceAll('.', '/')}.lean`)
const astOf = (module: string) => JSON.parse(fs.readFileSync(path.join(lean, `${module.replaceAll('.', '/')}.ast.json`), 'utf8')) as AstModule

test(
  'a mutant that breaks a property is killed by a counterexample the kernel confirms, and the unchanged module survives',
  async () => {
    const covered = ['Money', 'Rules', 'Wallet', 'Cycles'].map((name) => `Golden.CreditWallet.${name}`)
    const module = 'Golden.CreditWallet.Wallet'
    const ast = astOf(module)
    const uncapped: AstModule = {
      ...ast,
      functions: ast.functions.map((fn) => (fn.name === 'carriedOver' ? { ...fn, body: { kind: 'var', name: fn.params[0]?.name ?? '' } } : fn)),
    }
    const results = await mutate({
      lean,
      modules: covered.map((name) => ({ module: name, file: leanFile(name) })),
      properties: { module: WALLET, file: leanFile(WALLET) },
      requests: requests({
        carried_le_cap: [
          [1n, 5n],
          [9n, 5n],
        ],
      }),
      mutants: [
        { id: 'uncapped', module, fn: 'carriedOver', ast: uncapped },
        { id: 'unchanged', module, fn: 'carriedOver', ast },
      ],
    })
    expect(results.map((each) => [each.mutant, each.status])).toEqual([
      ['uncapped', 'killed'],
      ['unchanged', 'survived'],
    ])
    expect(results[0]?.kills?.[0]).toMatchObject({ theorem: 'carried_le_cap', input: [{ $bigint: '9' }, { $bigint: '5' }], kernel: false })
  },
  LEAN_TIMEOUT,
)

// A stand-in for the Lean program: call number k of it runs the k-th reply, so exits Lean only takes when it breaks can be tested.
type Reply = { readonly out: string; readonly code: number }
const stubs: string[] = []

/** `tool` is the directory the program is built in, relative to the project. */
function stubProject(replies: readonly Reply[], tool = '.'): { readonly lean: string; readonly seen: () => readonly string[] } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-stub-lean-'))
  stubs.push(root)
  const bin = path.join(root, tool, '.lake/build/bin')
  fs.mkdirSync(bin, { recursive: true })
  fs.writeFileSync(path.join(root, 'replies.json'), JSON.stringify(replies))
  const script = `#!${process.execPath}
const fs = require('node:fs')
const log = 'seen.jsonl'
const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\\n').length - 1 : 0
const file = process.argv.at(-1)
fs.appendFileSync(log, JSON.stringify({ file, text: fs.readFileSync(file, 'utf8'), leanPath: process.env.LEAN_PATH }) + '\\n')
const reply = JSON.parse(fs.readFileSync('replies.json', 'utf8'))[calls]
fs.writeSync(1, reply.out)
fs.writeSync(2, 'stub stderr')
process.exit(reply.code)
`
  fs.writeFileSync(path.join(bin, 'property-run'), script, { mode: 0o755 })
  const seen = () =>
    fs
      .readFileSync(path.join(root, 'seen.jsonl'), 'utf8')
      .split('\n')
      .filter((line) => line !== '')
  return { lean: root, seen }
}

afterEach(() => {
  for (const root of stubs.splice(0)) fs.rmSync(root, { recursive: true, force: true })
})

const jsonl = (...values: readonly object[]) => values.map((value) => `${JSON.stringify(value)}\n`).join('')
const tested = (theorem: string) => ({ theorem, status: 'tested' })
const three = requests({ a: [[1n]], b: [[2n]], c: [[3n]] })

test('after a timeout only the theorems not yet answered are sent again, and no temporary file is left', () => {
  const stub = stubProject([
    { out: jsonl(tested('a'), { theorem: 'b', status: 'timeout' }), code: 3 },
    { out: jsonl(tested('c')), code: 0 },
  ])
  expect(run({ lean: stub.lean, module: 'M', requests: three }).map((each) => each.status)).toEqual(['tested', 'timeout', 'tested'])
  const calls = stub.seen().map((line) => JSON.parse(line) as { file: string; text: string })
  expect(calls[1]?.text).toBe('{"theorem":"c","inputs":[[{"$bigint":"3"}]]}\n')
  for (const { file } of calls) expect(fs.existsSync(path.dirname(file))).toBe(false)
})

test('a program built in the zodac package of the project is found, and runs in the project with the modules of both', async () => {
  const tool = '.lake/packages/zodac/lean'
  const stub = stubProject(
    [
      { out: jsonl(tested('a')), code: 0 },
      { out: jsonl(survived('m')), code: 0 },
    ],
    tool,
  )
  const zodac = { type: 'git', name: 'zodac', subDir: 'lean', url: 'https://example.com/zodac', rev: 'abc', inherited: false }
  fs.writeFileSync(path.join(stub.lean, 'lake-manifest.json'), JSON.stringify({ packagesDir: '.lake/packages', packages: [zodac] }))
  expect(run({ lean: stub.lean, module: 'M', requests: requests({ a: [[1n]] }) }).map((each) => each.status)).toEqual(['tested'])
  expect((await mutate(job(stub.lean, ['m', 'M']))).map((each) => each.status)).toEqual(['survived'])
  const leanPath = [path.join(stub.lean, tool), stub.lean].map((dir) => path.join(dir, '.lake/build/lib/lean')).join(path.delimiter)
  expect(stub.seen().map((line) => (JSON.parse(line) as { leanPath: string }).leanPath)).toEqual([leanPath, leanPath])
})

test('a theorem that crashes Lean is untestable, and the theorems after it still run', () => {
  const stub = stubProject([
    { out: jsonl(tested('a')) + '{"theorem":"b"', code: 134 },
    { out: jsonl(tested('c')), code: 0 },
  ])
  const results = run({ lean: stub.lean, module: 'M', requests: three })
  expect(results.map((each) => [each.theorem, each.status])).toEqual([
    ['a', 'tested'],
    ['b', 'untestable'],
    ['c', 'tested'],
  ])
  expect(results[1]?.reason).toMatch(/134.*stub stderr/)
})

test.each([
  ['a missing result', jsonl(tested('a'), tested('b')), 0],
  ['an exit that is no crash', jsonl(tested('a')), 1],
  ['results in another order', jsonl(tested('a'), tested('c'), tested('b')), 0],
  ['a last line that was cut off', jsonl(tested('a'), tested('b')) + '{"theorem":"c"', 0],
  ['a timeout exit without the timeout line', jsonl(tested('a')), 3],
  ['a timeout exit without any line', '', 3],
  ['a crash after every line', jsonl(tested('a'), tested('b'), tested('c')), 134],
])('%s is an error, never a shorter answer', (_, out, code) => {
  const stub = stubProject([{ out, code }])
  expect(() => run({ lean: stub.lean, module: 'M', requests: three })).toThrow(/property-run run M/)
})

const ast: AstModule = { version: 5, source: 'm.theorem.ts', types: [], functions: [] }
const job = (project: string, ...mutants: readonly (readonly [string, string])[]): Job => ({
  lean: project,
  modules: [],
  properties: { module: 'P', file: 'P.lean' },
  requests: new Map(),
  mutants: mutants.map(([id, module]) => ({ id, module, ast })),
})
const survived = (mutant: string) => ({ mutant, status: 'survived' })

test('each changed module gets a process of its own, and a mutant that hangs or crashes one is a timeout while the rest still run', async () => {
  const stub = stubProject([
    { out: jsonl(survived('a'), { mutant: 'b', status: 'timeout' }), code: 3 },
    { out: '{"mutant":"c","sta', code: 134 },
    { out: jsonl(survived('d')), code: 0 },
    { out: jsonl(survived('e')), code: 0 },
  ])
  const results = await mutate(job(stub.lean, ['a', 'M'], ['b', 'M'], ['c', 'M'], ['d', 'M'], ['e', 'N']))
  expect(results.map((each) => [each.mutant, each.status])).toEqual([
    ['a', 'survived'],
    ['b', 'timeout'],
    ['c', 'timeout'],
    ['d', 'survived'],
    ['e', 'survived'],
  ])
  expect(results[2]?.reason).toMatch(/134.*stub stderr/)
})

test('a crash after the last mutant of a process was answered is not blamed on the next one', async () => {
  const stub = stubProject([
    { out: jsonl(survived('a')), code: 134 },
    { out: jsonl(survived('b')), code: 0 },
  ])
  expect((await mutate(job(stub.lean, ['a', 'M'], ['b', 'N']))).map((each) => each.status)).toEqual(['survived', 'survived'])
})

test.each([
  ['a load error', '', 2],
  ['a missing result', jsonl(survived('a')), 0],
  ['a result for another mutant', jsonl(survived('b'), survived('a')), 0],
  ['a timeout exit without the timeout line', '', 3],
])('mutate: %s is an error', async (_, out, code) => {
  const stub = stubProject([{ out, code }])
  await expect(mutate(job(stub.lean, ['a', 'M'], ['b', 'M']))).rejects.toThrow(/property-run mutate/)
})
