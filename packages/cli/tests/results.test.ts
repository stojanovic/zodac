import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import type { Registry } from '@zodacjs/governance'
import { expect, test } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { compile } from '../src/compile.ts'
import type { Config } from '../src/config.ts'
import { type ModuleReport, mutationLines, mutationReport, type NodeComparison, propertyFileReport, summary, testText } from '../src/report.ts'
import {
  coveringSource,
  loadMutation,
  loadPropertyFacts,
  loadTests,
  type PropertyFacts,
  propertySource,
  resultPath,
  type SavedMutation,
  type SavedTests,
  saveMutation,
  saveTests,
} from '../src/results.ts'

const entry = { module: 'A.Properties', covers: ['A', 'A.B'] }
const hashes = new Map([
  ['A.f', 'f1'],
  ['A.B.g', 'g1'],
  ['A.C.h', 'h1'],
])

const registry: Registry = {
  version: 1,
  module: 'A.Properties',
  checks: [],
  properties: [
    { theorem: 'holds', sentence: 'It holds.', assumptions: [], process: 'full' },
    { theorem: 'constructor', sentence: 'A name every object has.', assumptions: [], process: 'full' },
  ],
  acceptedSurvivors: [{ module: 'A', function: 'f', change: '> to >=', reason: 'the same value at the limit' }],
  approvals: [],
}

function project(): Config {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-results-'))
  mkdirSync(join(dir, 'A'))
  writeFileSync(join(dir, 'A/Properties.lean'), 'theorem holds : True := trivial\n')
  writeFileSync(join(dir, 'A/Properties.registry.json'), JSON.stringify(registry))
  return { dir, sourceRoot: dir, lean: dir, modules: [], properties: [entry] }
}

const score = { killed: 3, survived: 1, notTested: 2, invalid: 0, rejected: 4 }
const none = { killed: 0, survived: 0, notTested: 0, invalid: 0, rejected: 0 }
const about = { version: 1, tool: 't1', seed: 7, runs: 10 } as const
const facts: PropertyFacts = { entry, registry, theorems: ['A.holds', 'A.constructor'], source: 's1' }
const tests: SavedTests = { ...about, module: 'A.Properties', source: 's1', properties: { holds: { status: 'passed', cases: 10, met: 9, unreached: [] } } }
const mutation: SavedMutation = {
  ...about,
  module: 'A',
  source: 'm1',
  properties: coveringSource([facts], 'A'),
  scores: { rules: score, checks: none },
  survivors: [
    { file: 'a.theorem.ts', line: 2, column: 5, function: 'f', change: '> to >=', score: 'rules' },
    { file: 'a.theorem.ts', line: 3, column: 5, function: 'other', change: '> to >=', score: 'rules' },
  ],
  kills: [],
  killsByProperty: { 'A.holds': 3, 'A.constructor': 0 },
  unjudged: { 'A.constructor': 'no Decidable instance\n  for it' },
}

test('results read back as saved, and a missing file is undefined', async () => {
  const config = project()
  expect(await loadTests(config, 'A.Properties')).toBeUndefined()
  expect(await loadMutation(config, 'A')).toBeUndefined()
  await saveTests(config, tests)
  await saveMutation(config, mutation)
  expect(await loadTests(config, 'A.Properties')).toEqual(tests)
  expect(await loadMutation(config, 'A')).toEqual(mutation)
  expect(resultPath(config, 'A.Properties', 'properties')).toBe(join(config.lean, 'A/Properties.properties.json'))
})

test.each([
  { label: 'another version', text: JSON.stringify({ ...tests, version: 2 }) },
  { label: 'another module', text: JSON.stringify({ ...tests, module: 'B.Properties' }) },
  { label: 'a cut-off file', text: '{ "version": 1' },
  { label: 'null', text: 'null' },
])('a result file with $label throws instead of reading as not run', async ({ text }) => {
  const config = project()
  writeFileSync(resultPath(config, 'A.Properties', 'properties'), text)
  await expect(loadTests(config, 'A.Properties')).rejects.toThrow('is not a properties result for A.Properties: run zodac test --config again')
  writeFileSync(resultPath(config, 'A', 'mutation'), text)
  await expect(loadMutation(config, 'A')).rejects.toThrow('run zodac mutate --config again')
})

test('propertySource moves with a covered function and with the property file, and with nothing else', async () => {
  const config = project()
  const source = await propertySource(config, entry, hashes)
  const after = (key: string) => propertySource(config, entry, new Map([...hashes, [key, 'changed']]))
  expect(await after('A.f')).not.toBe(source)
  expect(await after('A.B.g')).not.toBe(source)
  expect(await after('A.C.h')).toBe(source)
  expect(await propertySource(config, entry, new Map([...hashes].toReversed()))).toBe(source)
  writeFileSync(join(config.lean, 'A/Properties.lean'), 'theorem holds : 1 = 1 := rfl\n')
  expect(await propertySource(config, entry, hashes)).not.toBe(source)
})

test('propertySource moves with every project file the property file imports, directly or through another', async () => {
  const config = project()
  const write = (file: string, text: string) => writeFileSync(join(config.lean, `A/${file}.lean`), text)
  write('Properties', 'import A.Helpers\nimport Mathlib.Order\ntheorem holds : True := trivial\n')
  write('Helpers', 'import A.Base\nimport A.C\n')
  write('Base', 'def one := 1\n')
  write('Other', 'def one := 1\n')
  const source = await propertySource(config, entry, hashes)
  write('Other', 'def one := 2\n')
  expect(await propertySource(config, entry, hashes)).toBe(source)
  expect(await propertySource(config, entry, new Map([...hashes, ['A.C.h', 'changed']]))).not.toBe(source)
  write('Base', 'def one := 2\n')
  expect(await propertySource(config, entry, hashes)).not.toBe(source)
})

test('propertySource moves with a type no function of a covered module uses', async () => {
  const config = project()
  writeFileSync(join(config.lean, 'A.lean'), 'inductive Mode where\n  | fast\n')
  const source = await propertySource(config, entry, hashes)
  writeFileSync(join(config.lean, 'A.lean'), 'inductive Mode where\n  | fast\n  | slow\n')
  expect(await propertySource(config, entry, hashes)).not.toBe(source)
})

test('propertySource moves with the inputs file and what it imports by a relative path', async () => {
  const config = project()
  const inputs = join(config.dir, 'inputs.ts')
  writeFileSync(inputs, "import fc from 'fast-check'\nimport { small } from './small.ts'\nexport const inputs = { 'A.T': small(fc) }\n")
  writeFileSync(join(config.dir, 'small.ts'), 'export const small = 1\n')
  const now = () => propertySource(config, { ...entry, inputs }, hashes)
  const seen = [await propertySource(config, entry, hashes), await now()]
  writeFileSync(join(config.dir, 'small.ts'), 'export const small = 2\n')
  seen.push(await now())
  writeFileSync(inputs, 'export const inputs = {}\n')
  seen.push(await now())
  expect(new Set(seen).size).toBe(4)
})

test('propertySource moves with a module below the srcDir of a library, and with one of a package in a directory', async () => {
  const config = project()
  const beside = mkdtempSync(join(tmpdir(), 'zodac-package-'))
  writeFileSync(join(config.lean, 'lake-manifest.json'), JSON.stringify({ packages: [{ type: 'path', name: 'beside', dir: relative(config.lean, beside) }] }))
  writeFileSync(join(config.lean, 'A/Properties.lean'), 'import Helpers.Defs\nimport Beside.Defs\ntheorem holds : True := trivial\n')
  const files = [join(config.lean, 'helpers/Helpers/Defs.lean'), join(beside, 'Beside/Defs.lean')]
  const seen: string[] = []
  for (const file of files) {
    mkdirSync(dirname(file), { recursive: true })
    for (const n of [1, 2]) {
      writeFileSync(file, `def one := ${n}\n`)
      seen.push(await propertySource(config, entry, hashes))
    }
  }
  expect(new Set(seen).size).toBe(4)
})

test('propertySource moves with what the inputs file imports through a package.json, but not with an installed package', async () => {
  const config = project()
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(config.dir, file)), { recursive: true })
    writeFileSync(join(config.dir, file), text)
  }
  write('package.json', JSON.stringify({ name: 'a', type: 'module', imports: { '#shared': './shared.ts' } }))
  write('inputs.ts', "import fs from 'node:fs'\nimport { a } from '#shared'\nimport { b } from 'workspace-b'\nimport { c } from 'installed'\n")
  write('shared.ts', 'export const a = 1\n')
  write('packages/b/package.json', JSON.stringify({ name: 'workspace-b', type: 'module', exports: './index.ts' }))
  write('packages/b/index.ts', 'export const b = 1\n')
  write('node_modules/installed/index.js', 'export const c = 1\n')
  symlinkSync(join(config.dir, 'packages/b'), join(config.dir, 'node_modules/workspace-b'))
  const now = () => propertySource(config, { ...entry, inputs: join(config.dir, 'inputs.ts') }, hashes)
  const source = await now()
  write('node_modules/installed/index.js', 'export const c = 2\n')
  expect(await now()).toBe(source)
  write('shared.ts', 'export const a = 2\n')
  const shared = await now()
  expect(shared).not.toBe(source)
  write('packages/b/index.ts', 'export const b = 2\n')
  expect(await now()).not.toBe(shared)
})

test.each([
  { label: 'only an import condition', imported: 'shared', manifest: { exports: { '.': { import: './src/file.ts' } } } },
  { label: 'conditions without a path', imported: 'shared', manifest: { exports: { custom: './src/other.ts', default: ['./src/file.ts'] } } },
  { label: 'a path with a star', imported: 'shared/file', manifest: { exports: { './*': { types: './src/*.d.ts', import: './src/*.ts' } } } },
  { label: 'a main without an ending', imported: 'shared', manifest: { main: 'src/plain' } },
  { label: 'neither exports nor main', imported: 'shared/src/file.ts', manifest: {} },
])('propertySource follows a workspace package with $label', async ({ imported, manifest }) => {
  const config = project()
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(config.dir, file)), { recursive: true })
    writeFileSync(join(config.dir, file), text)
  }
  write('inputs.ts', `import { a } from '${imported}'\n`)
  write('packages/shared/package.json', JSON.stringify({ name: 'shared', type: 'module', ...manifest }))
  for (const file of ['file.ts', 'plain.js']) write(`packages/shared/src/${file}`, "export * from './deep.ts'\n")
  mkdirSync(join(config.dir, 'node_modules'))
  symlinkSync(join(config.dir, 'packages/shared'), join(config.dir, 'node_modules/shared'))
  const now = () => propertySource(config, { ...entry, inputs: join(config.dir, 'inputs.ts') }, hashes)
  const missing = await now()
  write('packages/shared/src/deep.ts', 'export const a = 1\n')
  const source = await now()
  expect(source).not.toBe(missing)
  write('packages/shared/src/deep.ts', 'export const a = 2\n')
  expect(await now()).not.toBe(source)
})

test.each([
  'import «A».Helpers',
  'import A.Helpers-- why',
  'import A.Helpers/- why -/',
  'import /- why -/ A.Helpers',
  'import\n-- why\nA.Helpers',
  '-- /-\nimport A.Helpers\n/- -/',
])('propertySource follows %j', async (header) => {
  const config = project()
  const write = (file: string, text: string) => writeFileSync(join(config.lean, `A/${file}.lean`), text)
  write('Properties', `${header}\ntheorem holds : True := trivial\n`)
  write('Helpers', 'def one := 1\n')
  const source = await propertySource(config, entry, hashes)
  write('Helpers', 'def one := 2\n')
  expect(await propertySource(config, entry, hashes)).not.toBe(source)
})

test('the summary says why tests are stale, once, and why a property was not tested', () => {
  const text = (saved: SavedTests) => {
    const properties = [propertyFileReport(facts, { file: 'lean/A/Properties.lean', saved, tool: 't1' })]
    return summary({ version: 1, lean: 'v1', zodac: 'z', modules: [], properties }, 'zodac.config.json')
  }
  const passed = { status: 'passed', cases: 10, met: 9, unreached: [] } as const
  const stale = text({ ...tests, tool: 't0', properties: { holds: passed, constructor: passed } })
  expect(text({ ...tests, properties: { holds: passed, constructor: { ...passed, met: 1 } } })).toContain('tests: 2 passed on 1 inputs or more |')
  expect(stale.split('tests are stale: zodac changed after the run. Next: zodac test --config zodac.config.json')).toHaveLength(2)
  const reason = 'only 1 of 10 inputs met the assumptions'
  expect(text({ ...tests, properties: { holds: { status: 'not-tested', reason, cases: 10, met: 1 } } })).toContain(`  A.holds: not tested: ${reason}\n`)
})

function comparisonText(comparisons: readonly NodeComparison[]): string {
  const functions = comparisons.map((nodeComparison, i) => {
    return { name: `f${i}`, line: 1, source: 's', translation: { status: 'proven', reasons: [] }, nodeComparison, constructs: [] } as const
  })
  const counts = { mustProve: true, proven: functions.length, total: functions.length }
  const module: ModuleReport = { module: 'A', file: 'a.theorem.ts', source: 'm1', ...counts, functions, mutation: { status: 'not-run' } }
  return summary({ version: 1, lean: 'v1', zodac: 'z', modules: [module, { ...module, module: 'B' }], properties: [] }, 'zodac.config.json')
}

const comparisonLine = (comparisons: readonly NodeComparison[]): string | undefined =>
  comparisonText(comparisons)
    .split('\n')
    .find((line) => line.startsWith('  Node comparison'))

test('a comparison made with another version of zodac is said once, with the command, and another reason per function', () => {
  const stale = (reason: string) => ({ status: 'stale', reason, cases: 10, seed: 7, nodes: ['v24.24.0'] }) as const
  const text = comparisonText([stale('zodac changed after the run'), stale('zodac changed after the run'), stale('the function changed')])
  expect(text.split('zodac changed after the run')).toHaveLength(2)
  expect(text).toContain('\nNode comparison is out of date for A, B: zodac changed after the run. Next: zodac drt --config zodac.config.json\n')
  expect(text).toContain('    f2: Node comparison STALE: the function changed (was 10 cases')
  expect(comparisonLine([stale('zodac changed after the run')])).toBe('  Node comparison out of date')
})

test('a module name of a wrong form is left to compile, which looks for the Lean project first', async () => {
  const command = parseArgs(['compile', 'a.theorem.ts', '--module', 'shop.total'])
  if (command.command !== 'compile') throw new Error(command.command)
  await expect(compile(command)).rejects.toThrow("invalid module name 'shop.total'")
  expect(() => parseArgs(['compile', 'a.theorem.ts'])).toThrow('missing --module')
})

test('the summary names exactly the Node versions of the saved run', () => {
  const compared = { cases: 1000, seed: 7 }
  const one = { status: 'passed', ...compared, nodes: ['v24.24.0'] } as const
  const two = { status: 'passed', ...compared, nodes: ['v24.24.0', 'v22.23.1'] } as const
  const failed = { ...two, status: 'failed', disagreements: 1 } as const
  expect(comparisonLine([one])).toBe('  Node comparison passed 1/1, 1000 cases, Node v24.24.0')
  expect(comparisonLine([two])).toBe('  Node comparison passed 1/1, 1000 cases, Node v24.24.0 and v22.23.1')
  expect(comparisonLine([failed, two])).toBe('  Node comparison passed 1/2, 1000 cases, Node v24.24.0 and v22.23.1')
  expect(comparisonLine([failed])).toBe('  Node comparison passed 0/1, 0 cases')
  expect(comparisonLine([{ status: 'not-run' }])).toBe('  Node comparison not run')
})

test('loadPropertyFacts names the file of a registry it cannot use', async () => {
  const config = project()
  expect((await loadPropertyFacts(config, hashes))[0]?.theorems).toEqual(['A.holds', 'A.constructor'])
  const file = join(config.lean, 'A/Properties.registry.json')
  writeFileSync(file, JSON.stringify({ ...registry, module: 'B.Properties' }))
  await expect(loadPropertyFacts(config, hashes)).rejects.toThrow(`${file} is the registry of B.Properties`)
  writeFileSync(file, '{')
  await expect(loadPropertyFacts(config, hashes)).rejects.toThrow(`${file}: the registry is not JSON`)
})

test('coveringSource changes with a second file that covers the module and with the checks, not with other files', () => {
  const second: PropertyFacts = { ...facts, entry: { module: 'A.More', covers: ['A'] }, source: 's2' }
  const one = coveringSource([facts], 'A')
  expect(coveringSource([facts, second], 'A.B')).toBe(one)
  expect(coveringSource([facts, second], 'A')).not.toBe(one)
  expect(coveringSource([facts], 'A.C')).not.toBe(one)
  expect(coveringSource([{ ...facts, registry: { ...registry, checks: ['A.f'] } }], 'A')).not.toBe(one)
})

test('a passed test makes a property tested, and one the run did not list is not run', () => {
  const run = { file: 'lean/A/Properties.lean', saved: tests, tool: 't1' }
  expect(propertyFileReport(facts, run).properties).toMatchObject([
    { name: 'A.holds', status: 'tested', tested: { status: 'passed', cases: 10, met: 9, seed: 7 }, proof: { status: 'not-checked' } },
    { name: 'A.constructor', status: 'stated', tested: { status: 'not-run' } },
  ])
  expect(propertyFileReport(facts, { ...run, saved: undefined }).properties[0]).toMatchObject({ status: 'stated', tested: { status: 'not-run' } })
})

test.each([
  { label: 'the source', change: { source: 's0' }, reason: 'the property file, its inputs, or a module it covers or imports, changed after the run' },
  { label: 'the tool', change: { tool: 't0' }, reason: 'zodac changed after the run' },
])('a passed test on another version of $label is stale and only stated', ({ change, reason }) => {
  const report = propertyFileReport(facts, { file: 'f', saved: { ...tests, ...change }, tool: 't1' })
  expect(report.properties[0]).toMatchObject({ status: 'stated', tested: { status: 'stale', reason } })
})

test.each([
  { status: 'not-tested', reason: 'only 1 of 10 inputs met the assumptions', cases: 10, met: 1 } as const,
  { status: 'failed', cases: 10, met: 9, counterexample: { input: { a: '0' }, conjunct: '0 < a', sides: '0 < 0' } } as const,
])('a $status property is never tested', (result) => {
  const report = propertyFileReport(facts, { file: 'f', saved: { ...tests, properties: { holds: result } }, tool: 't1' })
  expect(report.properties[0]).toMatchObject({ status: 'stated', tested: { status: result.status } })
})

test('testText is one line for each outcome', () => {
  expect(testText({ status: 'passed', cases: 10, met: 9, unreached: [] })).toBe('passed on 10 inputs, 9 met the assumptions')
  expect(testText({ status: 'passed', cases: 10, met: 9, unreached: ['a <\n  b'] })).toBe('passed on 10 inputs, 9 met the assumptions, never reached: a < b')
  expect(testText({ status: 'not-tested', reason: 'a timeout', cases: 0, met: 0 })).toBe('not tested: a timeout')
  expect(testText({ status: 'failed', cases: 10, met: 9, counterexample: { input: { a: '0' }, conjunct: '0 < a', sides: '0 < 0' } })).toBe(
    'FAILED on 10 inputs, 9 met the assumptions, counterexample {"a":"0"}: 0 < a: 0 < 0',
  )
})

const now = { module: 'A', source: 'm1', tool: 't1', files: [facts] }

test('a current mutation result keeps both scores, and an accepted survivor still counts', () => {
  const report = mutationReport(mutation, now)
  expect(report).toMatchObject({ status: 'scored', scores: { rules: score, checks: none }, seed: 7 })
  expect(mutationLines(report)).toEqual([
    '  mutation of rules      3 of 4 killed, 1 survived, 2 not tested, 0 invalid, 4 rejected (seed 7, 10 runs)',
    '  mutation of checks     0 of 0 killed, 0 survived, 0 not tested, 0 invalid, 0 rejected',
    '    survivor a.theorem.ts:2:5 > to >= (accepted: the same value at the limit)',
    '    survivor a.theorem.ts:3:5 > to >=',
    '    A.constructor judged no change: no Decidable instance for it',
  ])
  expect(mutationReport(undefined, now)).toEqual({ status: 'not-run' })
})

test.each([
  { label: 'the module', saved: { ...mutation, source: 'm0' }, reason: 'the module, or a function it calls, changed after the run' },
  {
    label: 'the property file',
    saved: { ...mutation, properties: 's0' },
    reason: 'a property file, its checks, its inputs, or a module it covers or imports, changed after the run',
  },
  { label: 'the tool', saved: { ...mutation, tool: 't0' }, reason: 'zodac changed after the run' },
  { label: 'the listed properties', saved: { ...mutation, killsByProperty: { 'A.holds': 3 } }, reason: 'the listed properties changed after the run' },
])('a mutation result is stale once $label changed', ({ saved, reason }) => {
  expect(mutationReport(saved, now)).toEqual({ status: 'stale', reason })
})

test('a mutation result is stale once no property file covers the module', () => {
  expect(mutationReport(mutation, { ...now, files: [] }).status).toBe('stale')
})
