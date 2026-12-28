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
  LEAN_TOKENS as FRONTEND_TOKENS,
  type DiagnosticCode,
  RESERVED_NAMES as FRONTEND_RESERVED,
  STDLIB_NAMES as FRONTEND_STDLIB,
} from '../../frontend/src/diagnostics.ts'
import { CALENDAR_NAMES as FRONTEND_CALENDAR } from '../../frontend/src/calendar.ts'
import plugin, { CALENDAR_NAMES, LEAN_TOKENS, RESERVED_NAMES, recommended, STDLIB_NAMES, THEOREM_SUFFIXES } from '../src/plugin.mjs'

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

type SampleFiles = { readonly name?: string; readonly others?: Readonly<Record<string, string>> }

// The frontend type-checks the sample, so it needs an ES module package that resolves @zodac/stdlib.
function writeSample(source = SAMPLE, { name = 'sample.theorem.ts', others = {} }: SampleFiles = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-lint-'))
  const file = join(dir, name)
  writeFileSync(file, source)
  for (const [other, text] of Object.entries(others)) writeFileSync(join(dir, other), text)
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
        files: THEOREM_SUFFIXES.map((suffix) => `**/*${suffix}`),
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

test('a .theorem.ts, .zodac.ts or .lean.ts file is a theorem file, and the configuration lints all three', async () => {
  expect(THEOREM_SUFFIXES).toEqual(['.theorem.ts', '.zodac.ts', '.lean.ts'])
  for (const suffix of THEOREM_SUFFIXES) {
    const file = writeSample(SAMPLE, { name: `sample${suffix}` })
    expect(await eslintReports(file)).toEqual(EXPECTED)
    expect(oxlintReports(file)).toEqual(EXPECTED)
  }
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

test('a loop body with twelve ifs gives no report in either linter, and the frontend compiles it', async () => {
  const twelve = writeSample(sequentialIfs(12))
  expect(await eslintReports(twelve)).toEqual([])
  expect(oxlintReports(twelve)).toEqual([])
  expect(frontendDiagnostics(twelve)).toEqual([])
}, 30_000)

const NAMES = [
  "import { sortBy } from '@zodac/stdlib'",
  '',
  "export type Two__parts = { readonly kind: 'two words'; readonly match: bigint; readonly rec: bigint }",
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

const TEXTS = [
  // oxlint counts a column in bytes, so the value with » is the last.
  "export type State = 'open' | 'in-progress' | 'rec' | 'encode__x' | 'a»b'",
  "export type Kind = { readonly kind: 'people:read' } | { readonly kind: 'ofNat_ctorIdx' }",
  "export type Step = 'first' | 'last'",
  '',
  'export function next(step: Step, id: string, ids: readonly string[]): Step {',
  '  switch (step) {',
  "    case 'first':",
  "      return ids.includes(id) ? 'last' : step",
  "    case 'first':",
  "      return 'first'",
  '    default:',
  '      return step',
  '  }',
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
  '  return later(xs) + (length)(xs)',
  '}',
  '',
  'export function later(xs: readonly bigint[]): bigint {',
  '  const found = xs.find((x) => later(xs) > x)',
  '  const mapped = xs.map((x) => x, xs)',
  '  const kept = xs.filter(function (x) { return x > 0n })',
  '  return (early)(xs) + length(xs.concat(kept)) + mapped.reduce((a, b) => a + b, 0n)',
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

const RECURSIVE_UNION = [
  "export type Tree = { readonly kind: 'leaf'; readonly amount: bigint } | { readonly kind: 'node'; readonly left: Tree; readonly right: Tree }",
  '',
  'export function weight(tree: Tree): bigint {',
  '  switch (tree.kind) {',
  "    case 'leaf':",
  '      return tree.amount',
  "    case 'node':",
  '      return 1n',
  '  }',
  '}',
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
  'export function isHeavy(w: bigint): boolean {',
  '  return w > 10n',
  '}',
  '',
  'export function total(basket: Basket): Result<bigint, bigint> {',
  '  const weights = (basket.items).map((item) => weigh(item))',
  '  const sorted = sortBy(weights.filter(isHeavy), (w) => {',
  '    return w',
  '  })',
  '  if (length(sorted) > 0n) {',
  '    return ok(sorted.reduce<bigint>((sum, w) => sum + w, 0n))',
  '  }',
  '  return ok(0n)',
  '}',
  '',
]

const OTHERS = {
  'pick.theorem.ts': 'export type Pair = { readonly a: bigint; readonly b: bigint }\n\nexport function pick(p: Pair): bigint {\n  return p.a\n}\n',
  'twice.zodac.ts': 'export function twice(x: bigint): bigint {\n  return x * 2n\n}\n',
  'unit.lean.ts': 'export type Unit = { readonly v: bigint }\n',
  'halve.theorem.ts': 'export default function halve(x: bigint): bigint {\n  return x\n}\n',
  'third.ts': 'export function third(x: bigint): bigint {\n  return x\n}\n',
}

const IMPORTS = [
  "import { type Pair, pick } from './pick.theorem.ts'",
  "import { twice } from './twice.zodac.ts'",
  "import type { Unit } from './unit.lean.ts'",
  "import { length } from '@zodac/stdlib'",
  "import halve from './halve.theorem.ts'",
  "import * as both from './twice.zodac.ts'",
  "import './unit.lean.ts'",
  "import { third } from './third.ts'",
  "export { pick } from './pick.theorem.ts'",
  "export * from './unit.lean.ts'",
  '',
  'export function use(p: Pair, u: Unit, xs: readonly bigint[]): bigint {',
  '  return pick(p) + twice(length(xs)) + u.v',
  '}',
  '',
]

const STDLIB_IMPORTS = [
  "import * as lib from '@zodac/stdlib'",
  "import '@zodac/stdlib'",
  "import {} from '@zodac/stdlib'",
  "import { addMonths, type Day, length } from '@zodac/stdlib'",
  '',
  'export function count(xs: readonly bigint[]): bigint {',
  '  return length(xs)',
  '}',
  '',
  'export function next(day: Day): Day {',
  '  return addMonths(day, 1n)',
  '}',
  '',
]

const FUNCTION_VALUES = [
  "import { twice } from './twice.zodac.ts'",
  '',
  'export type Op = { readonly stepOf: (x: bigint) => bigint; readonly topValue: bigint }',
  '',
  'export function runOp(op: Op, f: (x: bigint) => bigint, xs: readonly bigint[]): bigint {',
  '  const g = f',
  '  const allAbove = xs.every((x) => g(x) > op.stepOf(x))',
  '  const anyAbove = xs.some((x) => f(x) > twice(x))',
  '  const found = xs.find((x) => x > op.topValue)',
  '  return allAbove && anyAbove ? op.stepOf(op.topValue) : runOp(op, f, xs)',
  '}',
  '',
]

const RECORDS = [
  'export type Point = { readonly x: bigint; readonly y: bigint }',
  '',
  'export function shift(p: Point): Point {',
  '  const q: Point = { x: p.x, y: p.y + 1n }',
  '  return { x: q.y, y: q.x }',
  '}',
  '',
]

const SPREADS = [
  'export type Point = { readonly x: bigint; readonly y: bigint }',
  '',
  'export type Lift = { readonly y: bigint }',
  '',
  'export function spread(p: Point, l: Lift): Point {',
  '  const q: Point = { ...p }',
  '  const r: Point = { x: 1n, ...l }',
  '  const s: Point = { ...l, ...p }',
  '  return { ...s, y: r.y + q.y }',
  '}',
  '',
]

const CAPTURES = [
  'export type Pair = { readonly total: bigint; readonly y: bigint }',
  '',
  'export function capture(xs: readonly bigint[]): bigint {',
  '  let total = 0n',
  '  const base = 1n',
  '  for (const x of xs) {',
  '    total += xs.reduce((sum, y) => sum + y + total + base, x)',
  '  }',
  '  const f = function (y: bigint): bigint {',
  '    return y + total',
  '  }',
  '  const h = (y: bigint): Pair => ({ total, y })',
  '  const above = xs.filter(function (y) { return y > total })',
  '  return f(total) + h(base).y + above.reduce((sum, y) => sum + y, total)',
  '}',
  '',
]

const GENERICS = [
  'export type Pair<A> = { readonly first: A; readonly second: A }',
  '',
  'export function swap<T>(pair: Pair<T>): Pair<T> {',
  '  const second: T = pair.second',
  '  return { first: second, second: pair.first }',
  '}',
  '',
  'export function both(pair: Pair<bigint>, xs: readonly bigint[]): bigint {',
  '  return swap(pair).first + xs.map((x) => x).reduce<bigint>((sum, x) => sum + x, 0n)',
  '}',
  '',
  'export type Loose<A> = { value: A }',
  '',
]

const BOUNDED = [
  'export type Box<T extends bigint> = { readonly value: T }',
  '',
  'export function first<T, U = bigint>(pair: readonly T[], u: U): readonly T[] {',
  '  return pair',
  '}',
  '',
  'export function values(boxes: readonly Box<bigint>[]): readonly bigint[] {',
  '  return boxes.map((box) => box.value)',
  '}',
  '',
]

const TAKEN_APART = [
  "export type State = 'open' | 'closed'",
  'export type Line = { readonly price: bigint; readonly count: bigint; readonly until: bigint }',
  'const MOST = 12n',
  "export const START: State = 'open'",
  '',
  'export function each({ price, count: many }: Line, state: State): bigint {',
  '  return state === START && price < MOST ? price * many : 0n',
  '}',
  '',
  'export function total(lines: readonly Line[]): bigint {',
  '  let sum = 0n',
  '  for (const { price, until: end1 } of lines) {',
  '    sum += price * end1',
  '  }',
  '  for (const line of lines) {',
  '    const { count } = line',
  '    sum += count',
  '  }',
  '  return lines.map(({ price }) => price).reduce((acc, one) => acc + one, sum)',
  '}',
  '',
  'export function wrong({ until }: Line, line: Line): bigint {',
  '  const { count: rec } = line',
  '  return rec',
  '}',
  '',
  'const some = 1n',
  '',
]

// matchesFrontend is false only where the sample fails tsc, which the frontend reports as S100 before anything else.
type Sample = {
  readonly name: string
  readonly source: readonly string[]
  readonly expected: readonly string[]
  readonly matchesFrontend: boolean
  readonly others?: Readonly<Record<string, string>>
}

const SAMPLES: readonly Sample[] = [
  {
    name: 'S116 at a name a pattern or a top-level const gives, and no report for patterns and constants that compile',
    source: TAKEN_APART,
    matchesFrontend: true,
    expected: [
      expected('22:25 subset/lean-names', 'S116', 'until'),
      expected('23:18 subset/lean-names', 'S116', 'rec'),
      expected('27:7 subset/lean-names', 'S116', 'some'),
    ],
  },
  {
    name: 'S116 at an invalid or reserved type, field, function, parameter, const, loop item and callback parameter name, not at a tag',
    source: NAMES,
    matchesFrontend: true,
    expected: [
      expected('3:13 subset/lean-names', 'S116', 'Two__parts'),
      expected('3:89 subset/lean-names', 'S116', 'rec'),
      expected('5:17 subset/lean-names', 'S116', 'encode'),
      expected('5:24 subset/lean-names', 'S116', 'x_'),
      expected('7:14 subset/lean-names', 'S116', 'none'),
      expected('10:9 subset/lean-names', 'S116', 'rfl'),
      expected('10:27 subset/lean-names', 'S116', 'some'),
      expected('11:22 subset/lean-names', 'S116', 'Option'),
    ],
  },
  {
    name: 'S139 at a tag or fixed value Lean cannot name, and S126 at a repeated case of a switch on fixed text',
    source: TEXTS,
    matchesFrontend: true,
    expected: [
      expected('1:46 subset/lean-values', 'S139', "'rec'"),
      expected('1:54 subset/lean-values', 'S139', "'encode__x'"),
      expected('1:68 subset/lean-values', 'S139', "'a»b'"),
      expected('2:72 subset/lean-values', 'S139', "'ofNat_ctorIdx'"),
      expected('9:5 subset/distinct-cases', 'S126', "case 'first':\n      return 'first'"),
    ],
  },
  {
    name: "S111 at a field without readonly and at a mutable array type the frontend reaches, not in an untagged union's fields",
    source: READONLY,
    matchesFrontend: true,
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
    matchesFrontend: false,
    expected: [
      expected('1:21 subset/typed-signatures', 'S118', 'readonly v'),
      expected('3:17 subset/typed-signatures', 'S118', 'untyped'),
      expected('3:25 subset/typed-signatures', 'S118', 'a'),
    ],
  },
  {
    name: 'S118 at a function without a return type, which passes tsc',
    source: ['export function untyped(b: bigint) {', '  return b', '}', ''],
    matchesFrontend: true,
    expected: [expected('1:17 subset/typed-signatures', 'S118', 'untyped')],
  },
  {
    name: 'S120 after a return and at a branch without one, S125 at a case without return and after a switch, S126 at a repeated or non-literal case, none in a switch on (x).tag',
    source: RETURNS,
    matchesFrontend: true,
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
    name: "S108 at a call to a later function, through parentheses, and at a method or callback the frontend rejects, not at a function expression callback, inside a rejected callback or in a checked brand's constructor",
    source: CALLS,
    matchesFrontend: true,
    expected: [
      expected('4:10 subset/earlier-calls', 'S108', 'later(xs)'),
      expected('4:22 subset/earlier-calls', 'S108', '(length)(xs)'),
      expected('8:17 subset/earlier-calls', 'S108', 'xs.find((x) => later(xs) > x)'),
      expected('9:18 subset/earlier-calls', 'S108', 'xs.map((x) => x, xs)'),
      expected('11:10 subset/earlier-calls', 'S108', '(early)(xs)'),
    ],
  },
  {
    name: 'S113 at a namespace or side-effect import of @zodac/stdlib, not at a named or empty named one',
    source: STDLIB_IMPORTS,
    matchesFrontend: true,
    expected: [
      expected('1:1 subset/no-imports', 'S113', "import * as lib from '@zodac/stdlib'"),
      expected('2:1 subset/no-imports', 'S113', "import '@zodac/stdlib'"),
    ],
  },
  {
    name: 'S113 at a default, namespace or side-effect import, a path without a theorem suffix and a re-export, not at named imports from theorem files of each suffix',
    source: IMPORTS,
    others: OTHERS,
    matchesFrontend: true,
    expected: [
      expected('5:1 subset/no-imports', 'S113', "import halve from './halve.theorem.ts'"),
      expected('6:1 subset/no-imports', 'S113', "import * as both from './twice.zodac.ts'"),
      expected('7:1 subset/no-imports', 'S113', "import './unit.lean.ts'"),
      expected('8:1 subset/no-imports', 'S113', "import { third } from './third.ts'"),
      expected('9:1 subset/no-imports', 'S113', "export { pick } from './pick.theorem.ts'"),
      expected('10:1 subset/no-imports', 'S113', "export * from './unit.lean.ts'"),
    ],
  },
  {
    name: 'S108 at a method other than reduce, map, filter, concat, every and some, not at an imported function, a parameter, a const, a field or a self call',
    source: FUNCTION_VALUES,
    others: OTHERS,
    matchesFrontend: true,
    expected: [expected('9:17 subset/earlier-calls', 'S108', 'xs.find((x) => x > op.topValue)')],
  },
  {
    name: 'no S114 at a record literal listing its fields',
    source: RECORDS,
    matchesFrontend: true,
    expected: [],
  },
  {
    name: 'S114 at a record literal whose spread is not the single first property, not at one leading spread',
    source: SPREADS,
    matchesFrontend: true,
    expected: [expected('7:20 subset/leading-spread', 'S114', '{ x: 1n, ...l }'), expected('8:20 subset/leading-spread', 'S114', '{ ...l, ...p }')],
  },
  {
    name: 'S132 at a read of an outer let inside a function value, not inside an inline callback or outside every function',
    source: CAPTURES,
    matchesFrontend: true,
    expected: [
      expected('10:16 subset/no-let-capture', 'S132', 'total'),
      expected('12:37 subset/no-let-capture', 'S132', 'total'),
      expected('13:53 subset/no-let-capture', 'S132', 'total'),
    ],
  },
  {
    name: 'generic types, functions and type arguments give no S108 or S119, and a generic record still needs readonly',
    source: GENERICS,
    matchesFrontend: true,
    expected: [expected('12:26 subset/readonly-data', 'S111', 'value: A')],
  },
  {
    name: 'S133 at a type parameter with extends or a default',
    source: BOUNDED,
    matchesFrontend: true,
    expected: [expected('1:17 subset/unbounded-generics', 'S133', 'T extends bigint'), expected('3:26 subset/unbounded-generics', 'S133', 'U = bigint')],
  },
  {
    name: 'S119 at a type used before its declaration and at an inline record type, whose fields are not checked, not at a record naming itself',
    source: ORDER,
    matchesFrontend: true,
    expected: [
      expected('1:38 subset/declaration-order', 'S119', 'Line'),
      expected('1:69 subset/declaration-order', 'S119', 'Line'),
      expected('1:91 subset/declaration-order', 'S119', '{ x: bigint }'),
      expected('5:44 subset/declaration-order', 'S119', 'Later'),
    ],
  },
  {
    name: 'no S119 at a union variant field naming its own union',
    source: RECURSIVE_UNION,
    matchesFrontend: true,
    expected: [],
  },
  {
    name: 'no report for earlier calls, callbacks, readonly data, declared types and switches that return in every case',
    source: DECLARATIONS,
    matchesFrontend: true,
    expected: [],
  },
]

const FRONTEND_CODES: ReadonlySet<string> = new Set(['S108', 'S111', 'S113', 'S114', 'S116', 'S118', 'S119', 'S120', 'S125', 'S126', 'S132', 'S133', 'S139'])

function frontendDiagnostics(file: string, others: Readonly<Record<string, string>> = {}): readonly Diagnostic[] {
  const modules = Object.fromEntries(Object.keys(others).map((name, i) => [name, `Other${i}`]))
  const result = compileFile(file, { sourceRoot: dirname(file), modules })
  return result.ok ? [] : result.diagnostics
}

function frontendCodes(diagnostics: readonly Diagnostic[], codes = FRONTEND_CODES): string[] {
  return diagnostics
    .filter((d) => codes.has(d.code))
    .map((d) => `${d.line}:${d.column} ${d.code}`)
    .sort()
}

function lintCodes(reports: readonly string[], codes = FRONTEND_CODES): string[] {
  return reports
    .flatMap((report) => {
      const [at, , code] = report.split(' ')
      return code !== undefined && codes.has(code) ? [`${at} ${code}`] : []
    })
    .sort()
}

const LOOP_CODES: ReadonlySet<string> = new Set(['S102', 'S103', 'S109'])

const NESTED_LETS = [
  'export function nested(xs: readonly bigint[], c: boolean): bigint {',
  '  if (c) {',
  '    let total = 0n',
  '    for (const x of xs) {',
  '      total += x',
  '    }',
  '    return total',
  '  }',
  '  if (c) {',
  '    let count = 0n',
  '    if (c) {',
  '      for (const x of xs) {',
  '        count = count + x',
  '      }',
  '      return count',
  '    }',
  '    return count',
  '  }',
  '  if (c) {',
  '    let unused = 0n',
  '    return unused',
  '  }',
  '  return 0n',
  '}',
  '',
]

const CALLBACK_LOOP = [
  'export function outer(xs: readonly bigint[]): bigint {',
  '  let total = 0n',
  '  for (const x of xs) {',
  '    total += xs.reduce((sum, y) => {',
  '      let inner = 0n',
  '      for (const z of xs) {',
  '        inner += z',
  '      }',
  '      return sum + inner + y',
  '    }, x)',
  '  }',
  '  return total',
  '}',
  '',
]

const LOOP_SAMPLES = [
  {
    name: 'a let inside an if block updated by a later loop in that block gives no report, and one no loop updates is S102',
    source: NESTED_LETS,
    expected: [expected('20:5 subset/no-let', 'S102', 'let unused = 0n')],
  },
  {
    name: 'a for...of inside a callback inside a loop is S103 at the inner loop',
    source: CALLBACK_LOOP,
    expected: [expected('6:7 subset/no-loops', 'S103', 'for (const z of xs) {\n        inner += z')],
  },
]

for (const sample of LOOP_SAMPLES) {
  test(`${sample.name}, in both linters and as the frontend reports it`, async () => {
    const file = writeSample(sample.source.join('\n'))
    const reports = await eslintReports(file)
    expect(reports).toEqual(sample.expected)
    expect(oxlintReports(file)).toEqual(sample.expected)
    const diagnostics = frontendDiagnostics(file)
    expect(diagnostics.filter((d) => d.code === 'S100')).toEqual([])
    expect(lintCodes(reports, LOOP_CODES)).toEqual(frontendCodes(diagnostics, LOOP_CODES))
  }, 30_000)
}

for (const sample of SAMPLES) {
  test(`${sample.name}, in both linters${sample.matchesFrontend ? ' and as the frontend reports it' : ''}`, async () => {
    const file = writeSample(sample.source.join('\n'), { others: sample.others ?? {} })
    const reports = await eslintReports(file)
    expect(reports).toEqual(sample.expected)
    expect(oxlintReports(file)).toEqual(sample.expected)
    if (!sample.matchesFrontend) return
    const diagnostics = frontendDiagnostics(file, sample.others)
    expect(diagnostics.filter((d) => d.code === 'S100')).toEqual([])
    expect(lintCodes(reports)).toEqual(frontendCodes(diagnostics))
    if (sample.expected.length === 0) expect(diagnostics).toEqual([])
  }, 30_000)
}

test('the reserved and @zodac/stdlib names are the frontend names exactly, each listed once', () => {
  expect(RESERVED_NAMES).toEqual(FRONTEND_RESERVED)
  expect(LEAN_TOKENS).toEqual(FRONTEND_TOKENS)
  expect(STDLIB_NAMES).toEqual(FRONTEND_STDLIB)
  expect(CALENDAR_NAMES).toEqual(FRONTEND_CALENDAR)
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
