import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import parser from '@typescript-eslint/parser'
import { ESLint } from 'eslint'
import { expect, test } from 'vitest'
import { compileFile } from '../../frontend/src/compile.ts'
import {
  DIAGNOSTICS,
  type Diagnostic,
  type DiagnosticCode,
  RESERVED_NAMES as FRONTEND_RESERVED,
  STDLIB_NAMES as FRONTEND_STDLIB,
} from '../../frontend/src/diagnostics.ts'
import plugin, { RESERVED_NAMES, recommended, STDLIB_NAMES } from '../src/plugin.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const repo = resolve(here, '../../..')
const pluginPath = resolve(here, '../src/plugin.mjs')
const goldenFiles = ['purchase', 'decision', 'ledger'].map((name) => join(repo, `examples/golden/src/${name}.theorem.ts`))

const SAMPLE = [
  "import { other } from './other'",
  '',
  'export function sample(a: bigint, b?: bigint): bigint {',
  '  let c = a',
  '  while (a) {}',
  '  if (a) { throw a }',
  '  c = a',
  '  const d = a == b',
  '  const f = 1',
  '  const g = `text`',
  '  const h = a.length',
  '  return c',
  '}',
  '',
].join('\n')

const LOOPS = [
  "import { elementAt, length, range } from '@zodac/stdlib'",
  '',
  'export function loops(xs: readonly bigint[], ys: readonly bigint[]): bigint {',
  '  let total = 0n',
  '  let count = 0n',
  '  for (const i of range(0n, length(xs))) {',
  '    total += elementAt(xs, i) ?? 0n',
  '    count = count + 1n',
  '  }',
  '  const doubled = xs.map((x) => x * 2n)',
  '  const kept = doubled.filter((x) => x > 0n)',
  '  return total * count + length(kept.concat(ys))',
  '}',
  '',
].join('\n')

const REJECTED_LOOPS = [
  'export function rejected(xs: readonly bigint[], i: bigint): bigint {',
  '  const n = xs.length',
  '  const first = xs[i]',
  '  let last = 0n',
  '  last = first',
  '  for (const x of xs) { if (x > n) { return x } }',
  '  return last',
  '}',
  '',
].join('\n')

const ACCEPTED = [
  "import { divide } from '@zodac/stdlib'",
  '',
  "type Figure = { readonly kind: 'circle'; readonly r: bigint } | { readonly kind: 'square'; readonly s: bigint }",
  '',
  'export function accepted(a: bigint, b: bigint, x: boolean, s: Figure): bigint | null {',
  '  const c = true && x',
  '  const d = a / b',
  "  const k = s.kind === 'circle'",
  '  return c && k ? d : divide(a, b) === null ? null : a',
  '}',
  '',
].join('\n')

function expected(atRule: string, code: DiagnosticCode, construct: string): string {
  const { reason, rewrite } = DIAGNOSTICS[code]
  return `${atRule} ${code} ${construct}: ${reason} Rewrite: ${rewrite}`
}

const EXPECTED = [
  expected('1:1 subset/no-imports', 'S113', "import { other } from './other'"),
  expected('3:35 subset/no-absent', 'S105', 'b?: bigint'),
  expected('4:3 subset/no-let', 'S102', 'let c = a'),
  expected('5:3 subset/no-loops', 'S103', 'while (a) {}'),
  expected('6:12 subset/no-throw', 'S104', 'throw a'),
  expected('7:3 subset/no-assignment', 'S109', 'c = a'),
  expected('8:13 subset/no-loose-equality', 'S107', 'a == b'),
  expected('9:13 subset/no-number', 'S101', '1'),
  expected('10:13 subset/no-string', 'S115', '`text`'),
  expected('11:13 subset/no-length-index', 'S127', 'a.length'),
]

const EXPECTED_LOOPS = [
  expected('2:13 subset/no-length-index', 'S127', 'xs.length'),
  expected('3:17 subset/no-length-index', 'S127', 'xs[i]'),
  expected('4:3 subset/no-let', 'S102', 'let last = 0n'),
  expected('5:3 subset/no-assignment', 'S109', 'last = first'),
  expected('6:3 subset/no-loops', 'S103', 'for (const x of xs) { if (x > n) { retur'),
]

// The frontend type-checks the sample, so it needs an ES module package that resolves @zodac/stdlib.
function writeSample(source = SAMPLE): string {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-lint-'))
  const file = join(dir, 'sample.theorem.ts')
  writeFileSync(file, source)
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }\n')
  mkdirSync(join(dir, 'node_modules/@zodac'), { recursive: true })
  symlinkSync(join(repo, 'packages/stdlib'), join(dir, 'node_modules/@zodac/stdlib'), 'dir')
  return file
}

async function eslintReports(file: string): Promise<string[]> {
  const eslint = new ESLint({
    cwd: dirname(file),
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.theorem.ts'],
        languageOptions: { parser },
        plugins: { subset: plugin },
        rules: recommended,
      },
    ],
  })
  const [result] = await eslint.lintFiles([file])
  return (result?.messages ?? []).map((m) => `${m.line}:${m.column} ${m.ruleId} ${m.message}`)
}

type OxlintOutput = {
  readonly diagnostics: readonly {
    readonly message: string
    readonly code: string
    readonly labels: readonly { readonly span: { readonly line: number; readonly column: number } }[]
  }[]
}

function oxlintReports(file: string): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-oxlint-'))
  const config = join(dir, '.oxlintrc.json')
  writeFileSync(config, JSON.stringify({ plugins: [], categories: { correctness: 'off' }, jsPlugins: [pluginPath], rules: recommended }))
  const run = spawnSync(join(repo, 'node_modules/.bin/oxlint'), ['-c', config, '--format', 'json', file], {
    encoding: 'utf8',
  })
  const output = JSON.parse(run.stdout) as OxlintOutput
  return output.diagnostics
    .map((d) => {
      const span = d.labels[0]?.span
      const rule = d.code.replace(/^subset\((.*)\)$/, 'subset/$1')
      return { line: span?.line ?? 0, column: span?.column ?? 0, text: `${rule} ${d.message}` }
    })
    .sort((x, y) => x.line - y.line || x.column - y.column)
    .map((d) => `${d.line}:${d.column} ${d.text}`)
}

test('ESLint reports one diagnostic per rule in the sample', async () => {
  expect(await eslintReports(writeSample())).toEqual(EXPECTED)
})

test('oxlint reports the same diagnostics as ESLint', () => {
  expect(oxlintReports(writeSample())).toEqual(EXPECTED)
})

test('booleans, division, null, string tags and @zodac/stdlib imports give no report in either linter', async () => {
  const file = writeSample(ACCEPTED)
  expect(await eslintReports(file)).toEqual([])
  expect(oxlintReports(file)).toEqual([])
})

test('let accumulators updated in a for...of loop, map, filter, concat, length and elementAt give no report in either linter', async () => {
  const file = writeSample(LOOPS)
  expect(await eslintReports(file)).toEqual([])
  expect(oxlintReports(file)).toEqual([])
})

test('length and index reads, a return inside a loop and a let assigned outside a loop report in both linters', async () => {
  const file = writeSample(REJECTED_LOOPS)
  expect(await eslintReports(file)).toEqual(EXPECTED_LOOPS)
  expect(oxlintReports(file)).toEqual(EXPECTED_LOOPS)
})

test('the golden theorem files give no report in either linter', async () => {
  for (const golden of goldenFiles) {
    expect(await eslintReports(golden)).toEqual([])
    expect(oxlintReports(golden)).toEqual([])
  }
})

function sequentialIfs(count: number): string {
  const ifs = Array.from({ length: count }, () => '    if (t > 1n) { s = s + t }')
  return ['export function f(ts: readonly bigint[]): bigint {', '  let s = 0n', '  for (const t of ts) {', ...ifs, '  }', '  return s', '}', ''].join('\n')
}

test('a loop body passing 8 ifs gives no report, and a ninth is S128 in both linters', async () => {
  const eight = writeSample(sequentialIfs(8))
  expect(await eslintReports(eight)).toEqual([])
  expect(oxlintReports(eight)).toEqual([])
  const nine = writeSample(sequentialIfs(9))
  const ninth = [expected('12:5 subset/max-loop-branches', 'S128', 'if (t > 1n) { s = s + t }')]
  expect(await eslintReports(nine)).toEqual(ninth)
  expect(oxlintReports(nine)).toEqual(ninth)
})

const NAMES = [
  "import { sortBy } from '@zodac/stdlib'",
  '',
  "export type Two__parts = { readonly kind: 'two words'; readonly match: bigint }",
  '',
  'export function encode(x_: bigint, xs: readonly bigint[]): bigint {',
  '  let total = 0n',
  '  for (const none of xs) {',
  '    total = total + none',
  '  }',
  '  const rfl = sortBy(xs, (some) => some)',
  '  return rfl.reduce((Option, item) => Option + item, total) + x_',
  '}',
  '',
]

const READONLY = [
  'export type Point = { x: bigint; readonly ys: bigint[] }',
  '',
  'export function sum(p: Point, zs: Array<bigint>, ws: bigint[] | null, vs: bigint[] | null | boolean): bigint {',
  '  return p.x',
  '}',
  '',
  'export type Untagged = { x: bigint } | { y: bigint }',
  '',
]

const UNTYPED = ['export type Box = { readonly v }', '', 'export function untyped(a, b: bigint) {', '  return b', '}', '']

const RETURNS = [
  "export type Figure = { readonly kind: 'circle'; readonly r: bigint } | { readonly kind: 'square'; readonly s: bigint }",
  '',
  'export function after(a: bigint): bigint {',
  '  if (a > 0n) {',
  '    return a',
  '  } else {',
  '    return 0n',
  '  }',
  '  return 1n',
  '}',
  '',
  'export function branch(a: bigint, xs: readonly bigint[]) {',
  '  if (a > 0n) {',
  '    const b = a',
  '  }',
  '  const ys = xs.map((x) => {',
  '    const y = x',
  '  })',
  '  return a',
  '}',
  '',
  'export function area(figure: Figure): bigint {',
  '  switch (figure.kind) {',
  "    case 'circle':",
  "    case 'square':",
  '      return 1n',
  '  }',
  '}',
  '',
  'export function twice(figure: Figure): bigint {',
  '  switch (figure.kind) {',
  "    case 'circle':",
  '      return 1n',
  "    case 'circle':",
  '      return 2n',
  '    default:',
  '      return 3n',
  '  }',
  '  return 0n',
  '}',
  '',
  'export function label(figure: Figure, other: Figure): bigint {',
  '  switch (figure.kind) {',
  '    case other.kind:',
  '      return 1n',
  '    default:',
  '      return 2n',
  '  }',
  '}',
  '',
  'export function wrapped(figure: Figure): bigint {',
  '  switch ((figure).kind) {',
  "    case 'circle':",
  '    default:',
  '      return 2n',
  '  }',
  '}',
  '',
]

const CALLS = [
  "import { type Checked, length } from '@zodac/stdlib'",
  '',
  'export function early(xs: readonly bigint[]): bigint {',
  '  return later(xs) + early(xs) + (length)(xs)',
  '}',
  '',
  'export function later(xs: readonly bigint[]): bigint {',
  '  const found = xs.some((x) => later(xs) > x)',
  '  const mapped = xs.map((x) => x, xs)',
  '  const kept = xs.filter(function (x) { return x > 0n })',
  '  return early(xs) + length(xs.concat(kept)) + mapped.reduce((a, b) => a + b, 0n)',
  '}',
  '',
  "export type Positive = Checked<bigint, 'Positive'>",
  '',
  'export function positive(n: bigint): Positive | null {',
  '  return positive(n) !== null ? (n as Positive) : null',
  '}',
  '',
]

const ORDER = [
  'export type Order = { readonly line: Line; readonly lines: readonly Line[]; readonly pos: { x: bigint } }',
  '',
  'export type Line = { readonly qty: bigint; readonly next: Line | null }',
  '',
  'export function first(order: Order, extra: Later): bigint {',
  '  return order.line.qty',
  '}',
  '',
  'export type Later = { readonly y: bigint }',
  '',
]

const DECLARATIONS = [
  "import { type Result, length, ok, sortBy } from '@zodac/stdlib'",
  '',
  "export type Item = { readonly kind: 'small'; readonly amount: bigint } | { readonly kind: 'large'; readonly weight: bigint }",
  '',
  'export type Basket = { readonly items: ReadonlyArray<Item>; readonly best: readonly bigint[] | null }',
  '',
  'export function weigh(item: Item): bigint {',
  '  switch (item.kind) {',
  "    case 'small': {",
  '      return item.amount',
  '    }',
  "    case 'large':",
  '      return item.weight',
  '  }',
  '}',
  '',
  'export function total(basket: Basket): Result<bigint, bigint> {',
  '  const weights = (basket.items).map((item) => weigh(item))',
  '  const sorted = sortBy(weights, (w) => {',
  '    return w',
  '  })',
  '  if (length(sorted) > 0n) {',
  '    return ok(sorted.reduce<bigint>((sum, w) => sum + w, 0n))',
  '  }',
  '  return ok(0n)',
  '}',
  '',
]

type Sample = { readonly name: string; readonly source: readonly string[]; readonly expected: readonly string[]; readonly typeChecks: boolean }

const SAMPLES: readonly Sample[] = [
  {
    name: 'S116 at an invalid or reserved type, field, tag, function, parameter, const, loop item and callback parameter name',
    source: NAMES,
    typeChecks: true,
    expected: [
      expected('3:13 subset/lean-names', 'S116', 'Two__parts'),
      expected('3:43 subset/lean-names', 'S116', "'two words'"),
      expected('3:65 subset/lean-names', 'S116', 'match'),
      expected('5:17 subset/lean-names', 'S116', 'encode'),
      expected('5:24 subset/lean-names', 'S116', 'x_'),
      expected('7:14 subset/lean-names', 'S116', 'none'),
      expected('10:9 subset/lean-names', 'S116', 'rfl'),
      expected('10:27 subset/lean-names', 'S116', 'some'),
      expected('11:22 subset/lean-names', 'S116', 'Option'),
    ],
  },
  {
    name: "S111 at a field without readonly and at a mutable array type the frontend reaches, not in an untagged union's fields",
    source: READONLY,
    typeChecks: true,
    expected: [
      expected('1:23 subset/readonly-data', 'S111', 'x: bigint;'),
      expected('1:47 subset/readonly-data', 'S111', 'bigint[]'),
      expected('3:35 subset/readonly-data', 'S111', 'Array<bigint>'),
      expected('3:54 subset/readonly-data', 'S111', 'bigint[]'),
    ],
  },
  {
    name: 'S118 at a field, a parameter and a function without a type',
    source: UNTYPED,
    typeChecks: false,
    expected: [
      expected('1:21 subset/typed-signatures', 'S118', 'readonly v'),
      expected('3:17 subset/typed-signatures', 'S118', 'untyped'),
      expected('3:25 subset/typed-signatures', 'S118', 'a'),
    ],
  },
  {
    name: 'S120 after a return and at a branch without one, S125 at a case without return and after a switch, S126 at a repeated or non-literal case, none in a switch on (x).tag',
    source: RETURNS,
    typeChecks: true,
    expected: [
      expected('9:3 subset/single-return', 'S120', 'return 1n'),
      expected('12:17 subset/typed-signatures', 'S118', 'branch'),
      expected('13:15 subset/single-return', 'S120', '{\n    const b = a\n  }'),
      expected('16:28 subset/single-return', 'S120', '{\n    const y = x\n  }'),
      expected('24:5 subset/case-returns', 'S125', "case 'circle':"),
      expected('34:5 subset/distinct-cases', 'S126', "case 'circle':\n      return 2n"),
      expected('39:3 subset/case-returns', 'S125', 'return 0n'),
      expected('44:5 subset/distinct-cases', 'S126', 'case other.kind:\n      return 1n'),
    ],
  },
  {
    name: "S108 at a call to a later function, to itself, through parentheses, and at a method or callback the frontend rejects, not inside a rejected callback or a checked brand's constructor",
    source: CALLS,
    typeChecks: true,
    expected: [
      expected('4:10 subset/earlier-calls', 'S108', 'later(xs)'),
      expected('4:22 subset/earlier-calls', 'S108', 'early(xs)'),
      expected('4:34 subset/earlier-calls', 'S108', '(length)(xs)'),
      expected('8:17 subset/earlier-calls', 'S108', 'xs.some((x) => later(xs) > x)'),
      expected('9:18 subset/earlier-calls', 'S108', 'xs.map((x) => x, xs)'),
      expected('10:16 subset/earlier-calls', 'S108', 'xs.filter(function (x) { return x > 0n }'),
    ],
  },
  {
    name: 'S119 at a type used before its declaration, at a self-reference and at an inline record type, whose fields are not checked',
    source: ORDER,
    typeChecks: true,
    expected: [
      expected('1:38 subset/declaration-order', 'S119', 'Line'),
      expected('1:69 subset/declaration-order', 'S119', 'Line'),
      expected('1:91 subset/declaration-order', 'S119', '{ x: bigint }'),
      expected('3:59 subset/declaration-order', 'S119', 'Line'),
      expected('5:44 subset/declaration-order', 'S119', 'Later'),
    ],
  },
  {
    name: 'no report for earlier calls, callbacks, readonly data, declared types and switches that return in every case',
    source: DECLARATIONS,
    typeChecks: true,
    expected: [],
  },
]

const FRONTEND_CODES: ReadonlySet<string> = new Set(['S108', 'S111', 'S116', 'S118', 'S119', 'S120', 'S125', 'S126'])

function frontendDiagnostics(file: string): readonly Diagnostic[] {
  const result = compileFile(file, { sourceRoot: dirname(file) })
  return result.ok ? [] : result.diagnostics
}

function frontendCodes(diagnostics: readonly Diagnostic[]): string[] {
  return diagnostics
    .filter((d) => FRONTEND_CODES.has(d.code))
    .map((d) => `${d.line}:${d.column} ${d.code}`)
    .sort()
}

function lintCodes(reports: readonly string[]): string[] {
  return reports
    .flatMap((report) => {
      const [at, , code] = report.split(' ')
      return code !== undefined && FRONTEND_CODES.has(code) ? [`${at} ${code}`] : []
    })
    .sort()
}

for (const sample of SAMPLES) {
  test(`${sample.name}, in both linters and as the frontend reports it`, async () => {
    const file = writeSample(sample.source.join('\n'))
    const reports = await eslintReports(file)
    expect(reports).toEqual(sample.expected)
    expect(oxlintReports(file)).toEqual(sample.expected)
    if (!sample.typeChecks) return
    const diagnostics = frontendDiagnostics(file)
    expect(diagnostics.filter((d) => d.code === 'S100')).toEqual([])
    expect(lintCodes(reports)).toEqual(frontendCodes(diagnostics))
    if (sample.expected.length === 0) expect(diagnostics).toEqual([])
  }, 30_000)
}

test('the reserved and @zodac/stdlib names are the frontend names exactly, each listed once', () => {
  expect(RESERVED_NAMES).toEqual(FRONTEND_RESERVED)
  expect(STDLIB_NAMES).toEqual(FRONTEND_STDLIB)
  const listed: unknown = JSON.parse(readFileSync(resolve(here, '../src/reserved-names.json'), 'utf8'))
  expect(Array.isArray(listed) && listed.length).toBe(RESERVED_NAMES.size)
})

test('recommended turns on every rule as an error', () => {
  expect(Object.keys(recommended).sort()).toEqual(
    Object.keys(plugin.rules ?? {})
      .map((id) => `subset/${id}`)
      .sort(),
  )
  expect(new Set(Object.values(recommended))).toEqual(new Set(['error']))
})
