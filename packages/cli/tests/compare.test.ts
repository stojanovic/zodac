import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { PortReport } from '@zodacjs/drt/port'
import { afterAll, expect, test } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { compareFailure, compareText } from '../src/compare.ts'

const root = resolve(import.meta.dirname, '../../..')
const main = join(root, 'packages/cli/src/main.ts')
const guide = readFileSync(join(root, 'docs/comparing-a-port.md'), 'utf8')

const dir = mkdtempSync(join(tmpdir(), 'zodac-compare-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
mkdirSync(join(dir, 'node_modules'))
symlinkSync(join(root, 'packages/drt/node_modules/fast-check'), join(dir, 'node_modules/fast-check'))
for (const [, name = '', text = ''] of guide.matchAll(/^```ts (\S+)\n([^]*?)^```$/gm)) writeFileSync(join(dir, name), text)

test('parseArgs reads compare, with its defaults and with every option', () => {
  const command = { command: 'compare', file: 'a.ts' }
  expect(parseArgs(['compare', 'a.ts'])).toEqual({ ...command, runs: 10_000, seed: undefined, seeds: 1, report: undefined })
  const options = ['--runs', '5', '--seed', '0', '--seeds', '3', '--report', 'r.txt']
  expect(parseArgs(['compare', 'a.ts', ...options])).toEqual({ ...command, runs: 5, seed: 0, seeds: 3, report: 'r.txt' })
  expect(() => parseArgs(['drt', '--config', 'c.json', '--seeds', '3'])).toThrow('--seeds applies only to compare')
})

test.each([
  [['compare'], 'missing <file> for compare'],
  [['compare', 'a.ts', 'b.ts'], "unexpected argument 'b.ts'"],
  [['compare', 'a.ts', '--json'], '--json does not apply to compare'],
  [['compare', 'a.ts', '--runs', '0'], '--runs'],
  [['compare', 'a.ts', '--seeds', '0'], '--seeds'],
])('parseArgs rejects %j', (args, message) => {
  expect(() => parseArgs(args)).toThrow(message)
})

function compare(...args: readonly string[]) {
  // No PATH, so that nothing can start Lean.
  return spawnSync(process.execPath, [main, 'compare', ...args], { cwd: dir, encoding: 'utf8', env: { PATH: '' } })
}

test("the guide's example prints what the guide shows, and passes once the port is corrected", () => {
  const [, command = '', output = ''] = guide.match(/^```console\n\$ zodac compare (.+)\n([^]*?)^```$/m) ?? []
  const wrong = compare(...command.split(' '))
  expect(wrong.stderr).toBe('')
  expect(wrong.stdout).toBe(output)
  expect(wrong.status).toBe(1)
  const port = join(dir, 'late-fee.theorem.ts')
  writeFileSync(port, readFileSync(port, 'utf8').replace('daysLate <= 4n', 'daysLate <= 3n'))
  const right = compare(...command.split(' '))
  expect(right.stdout).not.toContain('unexplained')
  expect(right.status).toBe(0)
})

test('without a seed it picks one and prints it, and that seed repeats the run', () => {
  const first = compare('compare-fee.ts', '--runs', '50')
  const seed = first.stdout.match(/seed (\d+)/)?.[1] ?? ''
  expect(compare('compare-fee.ts', '--runs', '50', '--seed', seed).stdout).toBe(first.stdout)
})

const LISTS = `import fc from 'fast-check'
const upTo = (n: number) => Array.from({ length: 20 }, (_, i) => i + n)
export const comparison = { inputs: fc.constant(0), original: () => upTo(0), port: () => upTo(1) }
`

test('several seeds run in order, each with its own full report, and one that fails fails them all', () => {
  writeFileSync(join(dir, 'lists.ts'), LISTS)
  const { stdout, status } = compare('lists.ts', '--runs', '5', '--seed', '7', '--seeds', '2', '--report', 'report.txt')
  expect(status).toBe(1)
  expect([...stdout.matchAll(/seed (\d+)/g)].map(([, seed]) => seed)).toEqual(['7', '8'])
  expect(stdout).toContain('0 of 2 seeds passed\n')
  expect(stdout).toContain('... 15 more items')
  const full = readFileSync(join(dir, 'report-8.txt'), 'utf8')
  expect(full).toContain('17, 18, 19, 20 ]')
  expect(full).toContain('The two sides differ')
})

test('a shortened list says how to get the full one', () => {
  writeFileSync(join(dir, 'lists.ts'), LISTS)
  expect(compare('lists.ts', '--runs', '5').stdout).toContain('--report <file> writes them in full')
  expect(compare('compare-fee.ts', '--runs', '5').stdout).not.toContain('--report')
})

test.each([
  ['absent.ts', undefined, 'there is no file absent.ts'],
  ['empty.ts', 'export {}\n', "the file has to export 'comparison'"],
  ['broken.ts', "throw new Error('no such rule')\n", 'no such rule'],
])('%s is exit 2 with the reason', (name, text, message) => {
  if (text !== undefined) writeFileSync(join(dir, name), text)
  const { status, stderr } = compare(name)
  expect(stderr).toContain(message)
  expect(status).toBe(2)
})

const example = { input: 1, original: { value: 1 }, port: { value: 1 } }
const report: PortReport = { seed: 1, inputs: 10, equal: 10, refused: undefined, named: [], unexplained: undefined, cases: [] }

test('a run fails on a case or an input without an explanation, and when both sides threw on everything', () => {
  expect(compareFailure(report)).toBeUndefined()
  expect(compareFailure({ ...report, equal: 9, unexplained: { count: 1, smallest: example } })).toContain('The two sides differ')
  expect(compareFailure({ ...report, cases: [{ name: 'a', verdict: 'unexplained', ...example }] })).toContain('The two sides differ')
  expect(compareFailure({ ...report, cases: [{ name: 'a', verdict: 'rounding', ...example }] })).toBeUndefined()
  expect(compareFailure({ ...report, equal: 0, refused: { count: 10, smallest: example } })).toContain('nothing was compared')
  expect(compareFailure({ ...report, equal: 1, refused: { count: 9, smallest: example } })).toBeUndefined()
  expect(compareFailure({ ...report, equal: 0, named: [{ name: 'x', count: 0 }], refused: { count: 10, smallest: example } })).toContain('nothing was compared')
  expect(compareFailure({ ...report, judged: { count: 3, wrong: { count: 1, smallest: example } } })).toContain("'expected' says is wrong")
  expect(compareFailure({ ...report, judged: { count: 0, wrong: undefined } })).toContain('it checked nothing')
  expect(compareFailure({ ...report, judged: { count: 3, wrong: undefined } })).toBeUndefined()
})

test('the text shows the reason of a difference, one that no input got, the right result and the first place', () => {
  const smallest = { input: 1, original: { value: [1] }, port: { value: [2] }, expected: { value: [3] } }
  const at = { path: '[0]', other: 'expected', values: [3, 2] } as const
  const named = [{ name: 'rounded', because: 'The port is right.', count: 2, smallest: example }, { name: 'zone', count: 0 }] // prettier-ignore
  const text = compareText({ ...report, equal: 7, named, judged: { count: 4, wrong: { count: 1, smallest: { ...smallest, at } } } })
  expect(text).toContain('  rounded   2\n    The port is right.\n    input     1\n')
  expect(text).toContain('  zone      0\n    no input got this name: remove it, or draw inputs that fit it and no earlier name\n')
  expect(text).toContain(
    '  wrong     1\n    input     1\n    expected  [ 3 ]\n    original  [ 1 ]\n    port      [ 2 ]\n    first at  [0]: expected 3, port 2\n',
  )
  expect(text).toContain("'expected' knew the right result of 4 of 10 random inputs\n")
  expect(compareText({ ...report, named, cases: [{ name: 'a', verdict: 'zone', ...example }] })).not.toContain('no input got this name')
})

test('the text shows an error, a bigint and nested values in full', () => {
  const smallest = { input: { days: [{ on: { day: 3n } }] }, original: { error: new RangeError('no day') }, port: { value: 2n } }
  const text = compareText({ ...report, equal: 9, unexplained: { count: 1, smallest } })
  expect(text).toContain('input     { days: [ { on: { day: 3n } } ] }')
  expect(text).toContain('original  threw RangeError: no day')
  expect(text).toContain('port      2n')
})
