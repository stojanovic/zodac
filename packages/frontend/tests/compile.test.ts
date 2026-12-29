import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'
import { type AstExpr, type AstModule, type CompileResult, compileFile, formatDiagnostic } from '../src/index.ts'
import { BOOL, INT, toAst, type Typed } from '../src/typed.ts'

const repoRoot = path.resolve(import.meta.dirname, '../../..')
const goldenText = fs.readFileSync(path.join(repoRoot, 'lean/Golden/Purchase.ast.json'), 'utf8')

function moduleOf(result: CompileResult): AstModule {
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  return result.module
}

test('compiles the golden purchase file to the checked-in AST', () => {
  const result = compileFile(path.join(repoRoot, 'examples/golden/src/purchase.theorem.ts'), { sourceRoot: repoRoot })
  const module = moduleOf(result)
  expect(module).toStrictEqual(JSON.parse(goldenText))
  expect(JSON.stringify(module, null, 2) + '\n').toBe(goldenText)
})

test('a module map changes nothing for a file without imports, and no version 5 key appears where it would be empty', () => {
  const file = path.join(import.meta.dirname, 'fixtures/subset-tour.theorem.ts')
  const plain = moduleOf(compileFile(file, { sourceRoot: repoRoot }))
  const mapped = moduleOf(compileFile(file, { sourceRoot: repoRoot, modules: { 'examples/golden/src/purchase.theorem.ts': 'Golden.Purchase' } }))
  expect(JSON.stringify(mapped)).toBe(JSON.stringify(plain))
  expect(Object.keys(plain)).toStrictEqual(['version', 'source', 'types', 'functions'])
  for (const fn of plain.functions) expect(Object.keys(fn)).toStrictEqual(['name', 'params', 'result', 'body'])
  // `args` is left out: a `call` node has always had it.
  expect(JSON.stringify(plain)).not.toMatch(/"(imports|typeParams|recursion|lifted)":/)
  for (const decl of plain.types) expect(Object.keys(decl)).not.toContain('typeParams')
})

test('accepts every construct of the subset tour', () => {
  const module = moduleOf(compileFile(path.join(import.meta.dirname, 'fixtures/subset-tour.theorem.ts'), { sourceRoot: repoRoot }))
  expect(module.source).toBe('packages/frontend/tests/fixtures/subset-tour.theorem.ts')
  expect(module.functions.map((fn) => fn.name)).toStrictEqual(['negate', 'larger', 'clamp', 'sum', 'pathTotal'])
  expect(module.version).toBe(6)
  const pathType = module.types.find((type) => type.name === 'Path')
  expect(pathType?.kind === 'record' ? pathType.fields.map((field) => field.name) : undefined).toStrictEqual(['points', 'distance'])
  expect(pathType?.kind === 'record' ? pathType.fields.find((field) => field.name === 'points')?.type : undefined).toStrictEqual({
    kind: 'array',
    element: { kind: 'record', name: 'Point' },
  })
  expect(module.functions[0]?.body).toStrictEqual({
    kind: 'record',
    type: 'Point',
    fields: [
      {
        name: 'x',
        value: {
          kind: 'bin',
          op: 'sub',
          left: { kind: 'int', value: '0' },
          right: { kind: 'field', record: { kind: 'var', name: 'p' }, name: 'x' },
        },
      },
      {
        name: 'y',
        value: {
          kind: 'bin',
          op: 'sub',
          left: { kind: 'int', value: '0' },
          right: { kind: 'field', record: { kind: 'var', name: 'p' }, name: 'y' },
        },
      },
    ],
  })
})

function bodyOf(source: string): AstExpr | undefined {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compile-'))
  try {
    const file = path.join(dir, 'case.theorem.ts')
    fs.writeFileSync(file, source)
    return moduleOf(compileFile(file, { sourceRoot: dir })).functions[0]?.body
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('an annotated const keeps its record type on the let', () => {
  const source = [
    'export type Totals = {',
    '  readonly approved: bigint',
    '}',
    'export function f(a: bigint): Totals {',
    '  const x: Totals = { approved: a }',
    '  return x',
    '}',
    '',
  ].join('\n')
  expect(bodyOf(source)).toStrictEqual({
    kind: 'let',
    name: 'x',
    type: { kind: 'record', name: 'Totals' },
    value: { kind: 'record', type: 'Totals', fields: [{ name: 'approved', value: { kind: 'var', name: 'a' } }] },
    body: { kind: 'var', name: 'x' },
  })
})

test('an unannotated const takes the type of its value', () => {
  const source = ['export function f(a: bigint, b: bigint): bigint {', '  const n = a + b', '  return n', '}', ''].join('\n')
  expect(bodyOf(source)).toStrictEqual({
    kind: 'let',
    name: 'n',
    type: { kind: 'int' },
    value: { kind: 'bin', op: 'add', left: { kind: 'var', name: 'a' }, right: { kind: 'var', name: 'b' } },
    body: { kind: 'var', name: 'n' },
  })
})

const xsType = { kind: 'array', element: INT } as const
const mapType = { kind: 'orderedMap', value: INT } as const
const xs: Typed = { kind: 'var', type: xsType, name: 'xs' }
const m: Typed = { kind: 'var', type: mapType, name: 'm' }
const one: Typed = { kind: 'int', type: INT, value: '1' }
const two: Typed = { kind: 'int', type: INT, value: '2' }
const item: Typed = { kind: 'var', type: INT, name: 'x' }
const yes: Typed = { kind: 'bool', type: BOOL, value: true }
const ref = (name: string) => ({ kind: 'var', name }) as const
const int = (value: string) => ({ kind: 'int', value }) as const

const collections: readonly { readonly node: Typed; readonly ast: unknown }[] = [
  {
    node: { kind: 'map', type: xsType, array: xs, item: 'x', body: item },
    ast: { kind: 'map', array: ref('xs'), item: 'x', body: ref('x') },
  },
  {
    node: { kind: 'filter', type: xsType, array: xs, item: 'x', body: yes },
    ast: { kind: 'filter', array: ref('xs'), item: 'x', body: { kind: 'bool', value: true } },
  },
  { node: { kind: 'concat', type: xsType, left: xs, right: xs }, ast: { kind: 'concat', left: ref('xs'), right: ref('xs') } },
  { node: { kind: 'length', type: INT, array: xs }, ast: { kind: 'length', array: ref('xs') } },
  {
    node: { kind: 'elementAt', type: { kind: 'nullable', inner: INT }, array: xs, index: one },
    ast: { kind: 'elementAt', array: ref('xs'), index: int('1') },
  },
  {
    node: { kind: 'slice', type: xsType, array: xs, start: one, end: two },
    ast: { kind: 'slice', array: ref('xs'), start: int('1'), end: int('2') },
  },
  { node: { kind: 'range', type: xsType, start: one, end: two }, ast: { kind: 'range', start: int('1'), end: int('2') } },
  {
    node: { kind: 'sortBy', type: xsType, array: xs, item: 'x', key: item },
    ast: { kind: 'sortBy', array: ref('xs'), item: 'x', key: ref('x') },
  },
  {
    node: { kind: 'equals', type: BOOL, operands: xsType, left: xs, right: xs },
    ast: { kind: 'equals', type: xsType, left: ref('xs'), right: ref('xs') },
  },
  { node: { kind: 'emptyMap', type: mapType }, ast: { kind: 'emptyMap', value: INT } },
  { node: { kind: 'get', type: { kind: 'nullable', inner: INT }, map: m, key: one }, ast: { kind: 'get', map: ref('m'), key: int('1') } },
  { node: { kind: 'set', type: mapType, map: m, key: one, value: two }, ast: { kind: 'set', map: ref('m'), key: int('1'), value: int('2') } },
  { node: { kind: 'remove', type: mapType, map: m, key: one }, ast: { kind: 'remove', map: ref('m'), key: int('1') } },
  { node: { kind: 'size', type: INT, map: m }, ast: { kind: 'size', map: ref('m') } },
  { node: { kind: 'entries', type: { kind: 'array', element: { kind: 'entry', value: INT } }, map: m }, ast: { kind: 'entries', map: ref('m') } },
]

test('every collection kind is written with the schema keys, in the schema order', () => {
  expect(collections.map(({ node }) => node.kind)).toStrictEqual([
    'map',
    'filter',
    'concat',
    'length',
    'elementAt',
    'slice',
    'range',
    'sortBy',
    'equals',
    'emptyMap',
    'get',
    'set',
    'remove',
    'size',
    'entries',
  ])
  for (const { node, ast } of collections) {
    expect(toAst(node)).toStrictEqual(ast)
    expect(JSON.stringify(toAst(node))).toBe(JSON.stringify(ast))
  }
})

test('reports a missing file as a TypeScript error instead of an empty module', () => {
  const result = compileFile(path.join(import.meta.dirname, 'fixtures/no-such-file.theorem.ts'), { sourceRoot: repoRoot })
  expect(result.ok).toBe(false)
  expect(result.ok ? [] : result.diagnostics.map((d) => d.code)).toContain('S100')
})

function lines(...text: readonly string[]): string {
  return text.join('\n') + '\n'
}

// The directory sits inside the package so that @zodacjs/stdlib resolves through the package's own dependencies.
function compileFiles(entry: string, files: Readonly<Record<string, string>>, modules?: Readonly<Record<string, string>>): CompileResult {
  const dir = fs.mkdtempSync(path.join(import.meta.dirname, 'tmp-compile-'))
  try {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
      fs.writeFileSync(path.join(dir, name), text)
    }
    const leanNames = Object.fromEntries(Object.keys(files).map((name) => [name, `M.${path.basename(name).split('.')[0]}`]))
    return compileFile(path.join(dir, entry), { sourceRoot: dir, modules: modules ?? leanNames })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

function foundIn(result: CompileResult): readonly string[] {
  return result.ok ? [] : result.diagnostics.map((d) => `${d.file}:${d.code}:${d.line}`)
}

const pointFile = lines(
  'export type Point = {',
  '  readonly x: bigint',
  '}',
  'export function double(p: Point): bigint {',
  '  return p.x * 2n',
  '}',
  'function helper(a: bigint): boolean {',
  '  return a > 0n',
  '}',
)
const point = { kind: 'record', name: 'Point' } as const
const pointDecl = { kind: 'record', name: 'Point', fields: [{ name: 'x', type: { kind: 'int' } }] }
const pointImport = {
  source: 'b.lean.ts',
  module: 'M.b',
  types: [pointDecl],
  functions: [
    { name: 'double', params: [{ name: 'p', type: point }], result: { kind: 'int' } },
    { name: 'helper', params: [{ name: 'a', type: { kind: 'int' } }], result: { kind: 'bool' } },
  ],
}
const usePoint = lines(
  "import { type Point, double } from './b.lean.ts'",
  'export function f(a: bigint): bigint {',
  '  const p: Point = { x: a }',
  '  return double(p)',
  '}',
)

test('a two-file chain lists the import with all its types and signatures, and a call to an imported function is call', () => {
  const module = moduleOf(compileFiles('case.theorem.ts', { 'case.theorem.ts': usePoint, 'b.lean.ts': pointFile }))
  expect(JSON.stringify(module.imports)).toBe(JSON.stringify([pointImport]))
  expect(Object.keys(module)).toStrictEqual(['version', 'source', 'imports', 'types', 'functions'])
  expect(module.types).toStrictEqual([])
  expect(module.functions[0]?.body).toStrictEqual({
    kind: 'let',
    name: 'p',
    type: point,
    value: { kind: 'record', type: 'Point', fields: [{ name: 'x', value: { kind: 'var', name: 'a' } }] },
    body: { kind: 'call', fn: 'double', args: [{ kind: 'var', name: 'p' }] },
  })
})

const amountFile = lines('export type Amount = {', '  readonly cents: bigint', '}')
const viaAmount = (name: string) =>
  lines("import type { Amount } from './lib/d.zodac.ts'", `export function ${name}(a: Amount): bigint {`, '  return a.cents', '}')

test('a three-file chain lists the transitive import first, by its path from the source root', () => {
  const entry = lines(
    "import { cents } from './b.lean.ts'",
    "import type { Amount } from './lib/d.zodac.ts'",
    'export function f(a: Amount): bigint {',
    '  return cents(a)',
    '}',
  )
  const module = moduleOf(compileFiles('case.theorem.ts', { 'case.theorem.ts': entry, 'b.lean.ts': viaAmount('cents'), 'lib/d.zodac.ts': amountFile }))
  expect(module.imports?.map((entry) => [entry.source, entry.module])).toStrictEqual([
    ['lib/d.zodac.ts', 'M.d'],
    ['b.lean.ts', 'M.b'],
  ])
  expect(module.imports?.[0]?.types.map((decl) => decl.name)).toStrictEqual(['Amount'])
})

/** The Lean modules a file imports, with a plus on each that joins the table of the last. */
const importedBy = (result: CompileResult): readonly string[] => {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics))
  return (result.module.imports ?? []).map(({ module, joined }) => (joined === true ? `${module} +` : module))
}

test('an import the last one does not import is joined to it, and a shared module is compiled once', () => {
  const entry = lines("import { cents } from './b.lean.ts'", "import { total } from './c.lean.ts'", 'export function f(a: bigint): bigint {', '  return a', '}')
  const files = { 'case.theorem.ts': entry, 'b.lean.ts': viaAmount('cents'), 'c.lean.ts': viaAmount('total'), 'lib/d.zodac.ts': amountFile }
  expect(importedBy(compileFiles('case.theorem.ts', files))).toStrictEqual(['M.d', 'M.b +', 'M.c'])
  const broken = { ...files, 'lib/d.zodac.ts': lines(amountFile.trimEnd(), 'function half(a: bigint): bigint {', '  return a / 0n', '}') }
  expect(foundIn(compileFiles('case.theorem.ts', broken))).toStrictEqual(['lib/d.zodac.ts:S110:5'])
})

test('the calendar of the standard library is a module of its own, beside a file that does not use it and once when it does', () => {
  const uses = "import { addMonths, type Day, min } from '@zodacjs/stdlib'"
  const body = ['export function f(day: Day, a: bigint): Day {', '  return addMonths(day, min(a, 1n))', '}']
  expect(importedBy(compileFiles('case.theorem.ts', { 'case.theorem.ts': lines(uses, ...body) }))).toStrictEqual(['Zodac.Calendar'])
  const beside = { 'case.theorem.ts': lines("import { cents } from './b.lean.ts'", uses, ...body), 'b.lean.ts': pointFile.replace('double', 'cents') }
  expect(importedBy(compileFiles('case.theorem.ts', beside))).toStrictEqual(['M.b +', 'Zodac.Calendar'])
  const only = lines("import { min } from '@zodacjs/stdlib'", 'export function f(a: bigint): bigint {', '  return min(a, 1n)', '}')
  expect(importedBy(compileFiles('case.theorem.ts', { 'case.theorem.ts': only }))).toStrictEqual([])
})

test('imports that form a chain through the last one are not joined, in either order of the import lines', () => {
  const viaCents = lines(
    "import { cents } from './b.lean.ts'",
    "import type { Amount } from './lib/d.zodac.ts'",
    'export function total(a: Amount): bigint {',
    '  return cents(a) * 2n',
    '}',
  )
  const files = { 'b.lean.ts': viaAmount('cents'), 'c.lean.ts': viaCents, 'lib/d.zodac.ts': amountFile }
  for (const order of [
    ["import { cents } from './b.lean.ts'", "import { total } from './c.lean.ts'"],
    ["import { total } from './c.lean.ts'", "import { cents } from './b.lean.ts'"],
  ]) {
    const entry = lines(
      ...order,
      "import type { Amount } from './lib/d.zodac.ts'",
      'export function f(a: Amount): bigint {',
      '  return total(a) + cents(a)',
      '}',
    )
    expect(moduleOf(compileFiles('case.theorem.ts', { ...files, 'case.theorem.ts': entry })).imports?.map((each) => each.source)).toStrictEqual([
      'lib/d.zodac.ts',
      'b.lean.ts',
      'c.lean.ts',
    ])
  }
})

test('an imported file that fails fails the importer with its diagnostics, without a report for each use', () => {
  const broken = pointFile.replace('p.x * 2n', 'p.x / 0n')
  expect(foundIn(compileFiles('case.theorem.ts', { 'case.theorem.ts': usePoint, 'b.lean.ts': broken }))).toStrictEqual(['b.lean.ts:S110:5'])
})

test('an import cycle is S129 at the import that closes it', () => {
  const entry = lines("import { g } from './b.lean.ts'", 'export function f(a: bigint): bigint {', '  return g(a)', '}')
  const back = lines("import type { T } from './case.theorem.ts'", 'export function g(a: bigint): bigint {', '  return a', '}')
  const cyclic = { 'case.theorem.ts': lines(entry.trimEnd(), 'export type T = {', '  readonly a: bigint', '}'), 'b.lean.ts': back }
  expect(foundIn(compileFiles('case.theorem.ts', cyclic))).toStrictEqual(['b.lean.ts:S129:1'])
  const self = lines("import {} from './case.theorem.ts'", 'export type T = {', '  readonly a: bigint', '}')
  expect(foundIn(compileFiles('case.theorem.ts', { 'case.theorem.ts': self }))).toStrictEqual(['case.theorem.ts:S129:1'])
})

test('two theorem files with one stem in a directory are S130, for the file compiled and for an import', () => {
  const plain = lines('export function f(a: bigint): bigint {', '  return a', '}')
  expect(foundIn(compileFiles('case.theorem.ts', { 'case.theorem.ts': plain, 'case.lean.ts': plain }))).toStrictEqual(['case.theorem.ts:S130:1'])
  const twins = { 'case.theorem.ts': usePoint, 'b.lean.ts': pointFile, 'b.zodac.ts': pointFile }
  expect(foundIn(compileFiles('case.theorem.ts', twins))).toStrictEqual(['b.lean.ts:S130:1'])
})

test.each([
  ['a default import', "import b from './b.lean.ts'", lines('const b = 1n', 'export default b')],
  ['a namespace import', "import * as b from './b.lean.ts'", pointFile],
  ['a renamed import', "import { double as twice } from './b.lean.ts'", pointFile],
  ['an import from a .ts file that is not a theorem file', "import { double } from './b.ts'", pointFile],
  ['an import without bindings', "import './b.lean.ts'", pointFile],
  ['a re-export', "export { double } from './b.lean.ts'", pointFile],
])('%s is S113', (_, declaration, imported) => {
  const source = lines(declaration, 'export function f(a: bigint): bigint {', '  return a', '}')
  const files = { 'case.theorem.ts': source, 'b.lean.ts': imported, 'b.ts': imported }
  expect(foundIn(compileFiles('case.theorem.ts', files))).toStrictEqual(['case.theorem.ts:S113:1'])
})

test.each([
  ['an unexported function of the import', usePoint.replace('export function f', 'export function helper'), 2],
  ['a parameter', usePoint.replace('(a: bigint)', '(helper: bigint)').replace('{ x: a }', '{ x: helper }'), 2],
])('a top-level name of the import closure is S116 for %s', (_, entry, line) => {
  expect(foundIn(compileFiles('case.theorem.ts', { 'case.theorem.ts': entry, 'b.lean.ts': pointFile }))).toStrictEqual([`case.theorem.ts:S116:${line}`])
})

test('a type of a transitive import is S116 when the file declares its name, and so is a name two imports both declare', () => {
  const shadow = lines("import { cents } from './b.lean.ts'", 'export type Amount = {', '  readonly a: bigint', '}')
  const chain = { 'b.lean.ts': viaAmount('cents'), 'lib/d.zodac.ts': amountFile }
  expect(foundIn(compileFiles('case.theorem.ts', { ...chain, 'case.theorem.ts': shadow }))).toStrictEqual(['case.theorem.ts:S116:2'])
  const both = lines("import { double } from './b.lean.ts'", "import { other } from './c.lean.ts'")
  const clash = lines('export function other(a: bigint): bigint {', '  return a', '}', 'function helper(a: bigint): boolean {', '  return a > 0n', '}')
  const files = { 'case.theorem.ts': both, 'b.lean.ts': pointFile, 'c.lean.ts': clash }
  expect(foundIn(compileFiles('case.theorem.ts', files))).toStrictEqual(['case.theorem.ts:S116:2'])
})

const posFile = lines(
  "import type { Checked } from '@zodacjs/stdlib'",
  "export type Pos = Checked<bigint, 'Pos'>",
  'export function pos(n: bigint): Pos | null {',
  '  return n > 0n ? (n as Pos) : null',
  '}',
)

test('an imported checked brand is built only by its own constructor', () => {
  const cast = lines("import type { Pos } from './b.lean.ts'", 'export function f(n: bigint): Pos {', '  return n as Pos', '}')
  expect(foundIn(compileFiles('case.theorem.ts', { 'case.theorem.ts': cast, 'b.lean.ts': posFile }))).toStrictEqual(['case.theorem.ts:S122:3'])
  const second = lines("import type { Pos } from './b.lean.ts'", 'export function loose(n: bigint): Pos | null {', '  return n > -9n ? (n as Pos) : null', '}')
  expect(foundIn(compileFiles('case.theorem.ts', { 'case.theorem.ts': second, 'b.lean.ts': posFile }))).toStrictEqual(['case.theorem.ts:S123:2'])
  const call = lines("import { type Pos, pos } from './b.lean.ts'", 'export function f(n: bigint): Pos | null {', '  return pos(n)', '}')
  const module = moduleOf(compileFiles('case.theorem.ts', { 'case.theorem.ts': call, 'b.lean.ts': posFile }))
  expect(module.imports?.[0]?.types[0]).toMatchObject({ kind: 'brand', name: 'Pos', check: { param: 'n' } })
})

const moneyFile = lines(
  '// Amounts are integers in millicredits (1 credit = 1000), held as bigint.',
  '',
  'export function maxAmount(): bigint {',
  '  return 1000000000n',
  '}',
  '',
  'export function isAmount(x: bigint): boolean {',
  '  return 0n <= x && x <= maxAmount()',
  '}',
  '',
  'export function sumBy<T>(xs: readonly T[], f: (x: T) => bigint): bigint {',
  '  return xs.reduce((total, x) => total + f(x), 0n)',
  '}',
)

const walletFile = lines(
  "import { sumBy } from './money.lean.ts'",
  'export type Spend = {',
  '  readonly day: bigint',
  '  readonly amount: bigint',
  '}',
  'export function spendAmount(s: Spend): bigint {',
  '  return s.amount',
  '}',
  'export function sumAmounts(spends: readonly Spend[]): bigint {',
  '  return sumBy(spends, spendAmount)',
  '}',
  'export function countsAgainstCarry(s: Spend, lastDay: bigint): boolean {',
  '  return s.day <= lastDay',
  '}',
  'export function onOrBefore(lastDay: bigint): (s: Spend) => boolean {',
  '  return (s) => countsAgainstCarry(s, lastDay)',
  '}',
  'export function spentThrough(spends: readonly Spend[], lastDay: bigint): bigint {',
  '  return sumAmounts(spends.filter(onOrBefore(lastDay)))',
  '}',
)

// The AST forms whose erasure is the golden credit wallet's sumBy__ast, sumAmounts__ast, onOrBefore__lambda1__ast, onOrBefore__ast
// and spentThrough__ast, as JSON so the key order is checked too.
test('the credit wallet money module and its function-value part compile to the golden AST forms', () => {
  const intType = { kind: 'int' } as const
  const spend = { kind: 'record', name: 'Spend' } as const
  const spendToBool = { kind: 'function', params: [spend], result: { kind: 'bool' } } as const
  const sumBy = {
    name: 'sumBy',
    typeParams: ['T'],
    params: [
      { name: 'xs', type: { kind: 'array', element: { kind: 'typeVar', name: 'T' } } },
      { name: 'f', type: { kind: 'function', params: [{ kind: 'typeVar', name: 'T' }], result: intType } },
    ],
    result: intType,
  }
  const files = { 'money.lean.ts': moneyFile, 'wallet.lean.ts': walletFile }
  const money = moduleOf(compileFiles('money.lean.ts', files))
  expect(JSON.stringify(money.functions[2])).toBe(
    JSON.stringify({
      ...sumBy,
      body: {
        kind: 'fold',
        array: ref('xs'),
        init: int('0'),
        acc: 'total',
        item: 'x',
        body: { kind: 'bin', op: 'add', left: ref('total'), right: { kind: 'apply', fn: ref('f'), args: [ref('x')] } },
      },
    }),
  )
  const wallet = moduleOf(compileFiles('wallet.lean.ts', files))
  expect(JSON.stringify(wallet.imports?.[0]?.functions[2])).toBe(JSON.stringify(sumBy))
  expect(wallet.functions.map((fn) => fn.name)).toStrictEqual([
    'spendAmount',
    'sumAmounts',
    'countsAgainstCarry',
    'onOrBefore__lambda1',
    'onOrBefore',
    'spentThrough',
  ])
  const [, sumAmounts, , lambda, onOrBefore, spentThrough] = wallet.functions
  expect(JSON.stringify(sumAmounts?.body)).toBe(
    JSON.stringify({ kind: 'call', fn: 'sumBy', args: [ref('spends'), { kind: 'closure', fn: 'spendAmount', captures: [] }] }),
  )
  expect(JSON.stringify(lambda)).toBe(
    JSON.stringify({
      name: 'onOrBefore__lambda1',
      params: [
        { name: 'lastDay', type: intType },
        { name: 's', type: spend },
      ],
      result: { kind: 'bool' },
      lifted: { parent: 'onOrBefore', captures: ['lastDay'] },
      body: { kind: 'call', fn: 'countsAgainstCarry', args: [ref('s'), ref('lastDay')] },
    }),
  )
  expect(JSON.stringify(onOrBefore)).toBe(
    JSON.stringify({
      name: 'onOrBefore',
      params: [{ name: 'lastDay', type: intType }],
      result: spendToBool,
      body: { kind: 'closure', fn: 'onOrBefore__lambda1', captures: ['lastDay'] },
    }),
  )
  expect(JSON.stringify(spentThrough?.body)).toBe(
    JSON.stringify({
      kind: 'let',
      name: 'callback__1',
      type: spendToBool,
      value: { kind: 'call', fn: 'onOrBefore', args: [ref('lastDay')] },
      body: {
        kind: 'call',
        fn: 'sumAmounts',
        args: [{ kind: 'filter', array: ref('spends'), item: 'item__1', body: { kind: 'apply', fn: ref('callback__1'), args: [ref('item__1')] } }],
      },
    }),
  )
})

test('an import without a configured Lean module throws, and so does a file without a theorem suffix', () => {
  expect(() => compileFiles('case.theorem.ts', { 'case.theorem.ts': usePoint, 'b.lean.ts': pointFile }, {})).toThrow('no Lean module configured for b.lean.ts')
  expect(() => compileFiles('case.ts', { 'case.ts': lines('export function f(a: bigint): bigint {', '  return a', '}') })).toThrow(/case\.ts/)
})
