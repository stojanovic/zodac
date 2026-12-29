import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import type { AstType, AstTypeDecl } from '../src/ast.ts'
import { openFile, ts } from '../src/checker.ts'
import { compileFile, compileImport, type CompileResult } from '../src/compile.ts'
import { type Context, emptyLifting } from '../src/context.ts'
import { formatDiagnostic } from '../src/diagnostics.ts'
import { sameType } from '../src/index.ts'
import { compileExpr } from '../src/expressions.ts'
import { compileBlock } from '../src/statements.ts'
import { compileTypeDecl } from '../src/types.ts'

// The directory sits inside the package so that @zodacjs/stdlib resolves through the package's own dependencies.
function withFile<T>(source: string, use: (file: string, dir: string) => T, siblings: Readonly<Record<string, string>> = {}): T {
  const dir = fs.mkdtempSync(path.join(import.meta.dirname, 'tmp-types-'))
  try {
    for (const [name, text] of Object.entries(siblings)) fs.writeFileSync(path.join(dir, name), text)
    const file = path.join(dir, 'case.theorem.ts')
    fs.writeFileSync(file, source)
    return use(file, dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

function compileSource(source: string, siblings: Readonly<Record<string, string>> = {}): CompileResult {
  return withFile(source, (file, dir) => compileFile(file, { sourceRoot: dir }), siblings)
}

function typesOf(source: string): readonly AstTypeDecl[] {
  const result = compileSource(source)
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  return result.module.types
}

function found(result: CompileResult): readonly string[] {
  return result.ok ? [] : result.diagnostics.map((d) => `${d.code}:${d.line}`)
}

function lines(...text: readonly string[]): string {
  return text.join('\n') + '\n'
}

function checkedBrandsOf(source: string): ReadonlySet<string> {
  return withFile(source, (file) => {
    const ctx: Context = {
      checked: openFile(file),
      file: 'case.theorem.ts',
      diagnostics: [],
      globals: new Set(),
      types: new Map(),
      functions: new Map(),
      constants: new Map(),
      stdlib: new Set(),
      checkedBrands: new Set(),
      lifting: emptyLifting(),
      compile: { expr: compileExpr, block: compileBlock },
    }
    for (const statement of ctx.checked.sourceFile.statements) {
      if (ts.isImportDeclaration(statement)) compileImport(ctx, statement)
      else if (ts.isTypeAliasDeclaration(statement)) compileTypeDecl(ctx, statement)
    }
    expect(ctx.diagnostics.map(formatDiagnostic)).toStrictEqual([])
    return ctx.checkedBrands
  })
}

const int = { kind: 'int' } as const

function literal(value: string) {
  return { kind: 'literal', value } as const
}

test('a union of object types tagged by a common literal field is a union, fields in declared order', () => {
  const source = lines(
    'export type Decision =',
    "  | { readonly kind: 'approved'; readonly amount: bigint }",
    "  | { readonly reason: bigint; readonly kind: 'rejected' }",
    'export type Box = {',
    '  readonly decision: Decision',
    '}',
  )
  const expected = [
    {
      kind: 'union',
      name: 'Decision',
      tag: 'kind',
      variants: [
        {
          fields: [
            { name: 'kind', type: literal('approved') },
            { name: 'amount', type: int },
          ],
        },
        {
          fields: [
            { name: 'reason', type: int },
            { name: 'kind', type: literal('rejected') },
          ],
        },
      ],
    },
    { kind: 'record', name: 'Box', fields: [{ name: 'decision', type: { kind: 'union', name: 'Decision' } }] },
  ]
  const types = typesOf(source)
  expect(types).toStrictEqual(expected)
  expect(JSON.stringify(types)).toBe(JSON.stringify(expected))
})

test.each([
  ['no field common to every variant', "export type U = { readonly kind: 'a' } | { readonly other: 'b' }"],
  ['two variants with the same tag value', "export type U = { readonly kind: 'a' } | { readonly kind: 'a' }"],
  ['a common field that is not a literal', 'export type U = { readonly kind: bigint } | { readonly kind: bigint }'],
  ['a variant that is not an object type', "export type U = { readonly kind: 'a' } | bigint"],
  ['a union of a value and null', 'export type U = bigint | null'],
])('a union alias with %s is S124', (_, source) => {
  expect(found(compileSource(lines(source)))).toStrictEqual(['S124:1'])
})

test('of two common literal fields the first declared is the tag, and the other stays S115', () => {
  const source = lines("export type U = { readonly kind: 'a'; readonly sub: 'x' } | { readonly kind: 'b'; readonly sub: 'y' }")
  expect(found(compileSource(source))).toStrictEqual(['S115:1', 'S115:1'])
})

test('Brand<bigint, Name> declares an unchecked brand, and its uses are brand types', () => {
  const source = lines(
    "import type { Brand } from '@zodacjs/stdlib'",
    "export type Amount = Brand<bigint, 'Amount'>",
    'export type Line = {',
    '  readonly amount: Amount',
    '}',
  )
  const expected = [
    { kind: 'brand', name: 'Amount', base: int, check: null },
    { kind: 'record', name: 'Line', fields: [{ name: 'amount', type: { kind: 'brand', name: 'Amount' } }] },
  ]
  const types = typesOf(source)
  expect(types).toStrictEqual(expected)
  expect(JSON.stringify(types)).toBe(JSON.stringify(expected))
  expect(checkedBrandsOf(source)).toStrictEqual(new Set())
})

test('Checked<bigint, Name> declares a brand and records it as checked; without a constructor it is S123', () => {
  const source = lines(
    "import type { Brand, Checked } from '@zodacjs/stdlib'",
    "export type Percent = Checked<bigint, 'Percent'>",
    "export type Amount = Brand<bigint, 'Amount'>",
  )
  expect(found(compileSource(source))).toStrictEqual(['S123:2'])
  expect(checkedBrandsOf(source)).toStrictEqual(new Set(['Percent']))
})

test('one object type with a string-literal field is a union of one variant tagged by that field', () => {
  const source = lines("export type Failure = { readonly amount: bigint; readonly kind: 'negative' }")
  expect(typesOf(source)).toStrictEqual([
    {
      kind: 'union',
      name: 'Failure',
      tag: 'kind',
      variants: [
        {
          fields: [
            { name: 'amount', type: int },
            { name: 'kind', type: literal('negative') },
          ],
        },
      ],
    },
  ])
})

test('true and false literal types are boolean tag values', () => {
  const source = lines('export type Outcome = { readonly done: true; readonly v: bigint } | { readonly done: false; readonly e: bigint }')
  expect(typesOf(source)).toStrictEqual([
    {
      kind: 'union',
      name: 'Outcome',
      tag: 'done',
      variants: [
        {
          fields: [
            { name: 'done', type: { kind: 'literal', value: true } },
            { name: 'v', type: int },
          ],
        },
        {
          fields: [
            { name: 'done', type: { kind: 'literal', value: false } },
            { name: 'e', type: int },
          ],
        },
      ],
    },
  ])
})

test('a true literal type outside a tag is S112', () => {
  expect(found(compileSource(lines('export type R = {', '  readonly flag: true', '}')))).toStrictEqual(['S112:2'])
})

test.each([
  ['a label that is not the alias name', "export type Amount = Brand<bigint, 'Other'>"],
  ['a base other than bigint', "export type Flag = Brand<boolean, 'Flag'>"],
])('a brand with %s is S112', (_, declaration) => {
  expect(found(compileSource(lines("import type { Brand } from '@zodacjs/stdlib'", declaration)))).toStrictEqual(['S112:2'])
})

test('boolean is bool, and T | null in either order is nullable', () => {
  const source = lines('export type Limits = {', '  readonly strict: boolean', '  readonly cap: bigint | null', '  readonly floor: null | bigint', '}')
  expect(typesOf(source)).toStrictEqual([
    {
      kind: 'record',
      name: 'Limits',
      fields: [
        { name: 'strict', type: { kind: 'bool' } },
        { name: 'cap', type: { kind: 'nullable', inner: int } },
        { name: 'floor', type: { kind: 'nullable', inner: int } },
      ],
    },
  ])
})

test.each(['bigint | undefined', '(bigint | null) | null', 'bigint | null | null', 'bigint | Limits'])('a field typed %s is S105', (type) => {
  const source = lines('export type Limits = {', '  readonly cap: bigint', '}', 'export type R = {', `  readonly a: ${type}`, '}')
  expect(found(compileSource(source))).toStrictEqual(['S105:5'])
})

test('Result<T, E>, NonZero and DivisionByZero from the standard library are result and library types', () => {
  const source = lines(
    "import type { DivisionByZero, NonZero, Result } from '@zodacjs/stdlib'",
    'export type Totals = {',
    '  readonly approved: bigint',
    '}',
    "export type Err = { readonly kind: 'tooLarge' } | { readonly kind: 'negative' }",
    'export type Outcome = {',
    '  readonly result: Result<Totals, Err>',
    '  readonly divisor: NonZero',
    '  readonly failure: DivisionByZero',
    '}',
  )
  const outcome = typesOf(source).find((decl) => decl.name === 'Outcome')
  const expected = {
    kind: 'record',
    name: 'Outcome',
    fields: [
      { name: 'result', type: { kind: 'result', value: { kind: 'record', name: 'Totals' }, error: { kind: 'union', name: 'Err' } } },
      { name: 'divisor', type: { kind: 'library', name: 'NonZero' } },
      { name: 'failure', type: { kind: 'library', name: 'DivisionByZero' } },
    ],
  }
  expect(outcome).toStrictEqual(expected)
  expect(JSON.stringify(outcome)).toBe(JSON.stringify(expected))
})

test('OrderedMap<V> and Entry<V> from the standard library are orderedMap and entry types', () => {
  const source = lines(
    "import type { Entry, OrderedMap } from '@zodacjs/stdlib'",
    'export type Book = {',
    '  readonly totals: OrderedMap<bigint>',
    '  readonly first: Entry<bigint>',
    '  readonly nested: OrderedMap<readonly bigint[]>',
    '}',
  )
  const expected = [
    {
      kind: 'record',
      name: 'Book',
      fields: [
        { name: 'totals', type: { kind: 'orderedMap', value: int } },
        { name: 'first', type: { kind: 'entry', value: int } },
        { name: 'nested', type: { kind: 'orderedMap', value: { kind: 'array', element: int } } },
      ],
    },
  ]
  const types = typesOf(source)
  expect(types).toStrictEqual(expected)
  expect(JSON.stringify(types)).toBe(JSON.stringify(expected))
})

test.each(['OrderedMap<bigint | null>', 'Entry<bigint | null>', 'OrderedMap<null | boolean>'])('a %s, whose value is nullable, is S112', (type) => {
  const source = lines("import type { Entry, OrderedMap } from '@zodacjs/stdlib'", 'export type Book = {', `  readonly m: ${type}`, '}')
  expect(found(compileSource(source))).toStrictEqual(['S112:3'])
})

test('named imports from @zodacjs/stdlib are accepted, type-only or not', () => {
  const source = lines(
    "import { type Brand, type Checked, type Result, ok, err, type NonZero, nonZero, divide, remainder } from '@zodacjs/stdlib'",
    "import type { DivisionByZero } from '@zodacjs/stdlib'",
    "import { type Entry, type OrderedMap, length, elementAt, slice, range, sortBy, equals } from '@zodacjs/stdlib'",
    "import { emptyMap, get, set, remove, size, entries } from '@zodacjs/stdlib'",
    "import { type Uncons, uncons, min, max } from '@zodacjs/stdlib'",
    'export function f(a: bigint): bigint {',
    '  return a',
    '}',
  )
  expect(found(compileSource(source))).toStrictEqual([])
})

test.each([
  ['an import from a JavaScript path', "import type { T } from './lib.js'"],
  ['an import from a .ts file that is not a theorem file', "import type { T } from './lib.ts'"],
  ['a renamed stdlib import', "import type { Result as Outcome } from '@zodacjs/stdlib'"],
  ['a namespace import of the stdlib', "import * as stdlib from '@zodacjs/stdlib'"],
  ['a bare import of the stdlib', "import '@zodacjs/stdlib'"],
])('%s is S113', (_, declaration) => {
  const source = lines(declaration, 'export function f(a: bigint): bigint {', '  return a', '}')
  expect(found(compileSource(source, { 'lib.ts': 'export type T = { readonly a: bigint }\n' }))).toStrictEqual(['S113:1'])
})

test('a parameter that shadows a stdlib import is S116', () => {
  const source = lines("import { divide } from '@zodacjs/stdlib'", 'export function f(divide: bigint): bigint {', '  return divide', '}')
  expect(found(compileSource(source))).toStrictEqual(['S116:2'])
})

// concat compiles its receiver before counting its arguments; a callback is checked before the receiver or array it reads.
test.each([
  ['xs.concat()', 'readonly bigint[]', ['S112:6']],
  ['xs.concat(xs, xs)', 'readonly bigint[]', ['S112:6']],
  ['xs.filter((x) => x).concat()', 'readonly bigint[]', ['S112:6', 'S106:6']],
  ['xs.reduce((a, x) => a + x)', 'bigint', ['S108:6']],
  ['xs.map((x) => x, 0n)', 'readonly bigint[]', ['S108:6']],
  ['xs.filter((x) => x).map((y, i) => y)', 'readonly bigint[]', ['S108:6']],
  ['sortBy(xs.filter((x) => x), key)', 'readonly bigint[]', ['S106:6']],
  ['xs.slice()', 'readonly bigint[]', ['S108:6']],
])('the call %s reports its diagnostics in order', (call, result, expected) => {
  const source = lines(
    "import { sortBy } from '@zodacjs/stdlib'",
    'function key(x: bigint): bigint {',
    '  return x',
    '}',
    `export function f(xs: readonly bigint[]): ${result} {`,
    `  return ${call}`,
    '}',
  )
  expect(found(compileSource(source))).toStrictEqual(expected)
})

const bool = { kind: 'bool' } as const
const pair = (first: AstType, second: AstType): AstType => ({ kind: 'record', name: 'Pair', args: [first, second] })

test.each([
  ['a record', 'export type Box<T> = { readonly value: T }\nexport function f(b: Box<bigint>): bigint {\n  return b.value\n}'],
  ['a union', "export type Maybe<T> = { readonly kind: 'empty' } | { readonly kind: 'full'; readonly value: T }"],
])('%s with a type parameter is rejected at its declaration only', (_, source) => {
  const result = compileSource(lines(source))
  expect(found(result)).toStrictEqual(['S112:1'])
  expect(result.ok ? '' : result.diagnostics[0]?.rewrite).toContain('Write the type out')
})

const add = 'export function add(n: bigint): bigint {\n  return n + 1n\n}\n'
const toInt = '(n: bigint) => bigint'

test.each([
  ['a record field', `export type R = { readonly rate: ${toInt} }`],
  ['a variant field', `export type R = { readonly kind: 'a' } | { readonly kind: 'b'; readonly rate: ${toInt} }`],
  ['a list', `export function f(gs: readonly (${toInt})[]): bigint {\n  return 1n\n}`],
  ['a T | null', `export function f(g: (${toInt}) | null): bigint {\n  return 1n\n}`],
  ['a parameter of a function type', `export function f(g: (h: ${toInt}) => bigint): bigint {\n  return 1n\n}`],
  ['a result of a function type', `export function f(g: (a: bigint) => ${toInt}): bigint {\n  return 1n\n}`],
  ['a field that is called', `export type R = { readonly rate: ${toInt} }\nexport function f(r: R): bigint {\n  return r.rate(1n)\n}`],
  ['a list without a written type', `${add}export function f(): bigint {\n  const gs = [add, add]\n  return 1n\n}`],
  ['the result of a map', 'export function f(ns: readonly bigint[]): bigint {\n  const gs = ns.map((k) => (n: bigint) => n + k)\n  return 1n\n}'],
  ['a type argument', `${add}export function keep<T>(x: T): T {\n  return x\n}\nexport function f(): bigint {\n  const g = keep(add)\n  return 1n\n}`],
])('a function value in %s is S112 with what to do', (_, source) => {
  const result = compileSource(lines(source))
  const reports = result.ok ? [] : result.diagnostics.map(({ code, reason }) => [code, reason.includes('a parameter of a function or its result')])
  expect(reports).toStrictEqual([['S112', true]])
})

test.each([
  ['a brand with a type parameter', "import type { Brand } from '@zodacjs/stdlib'\nexport type B<T> = Brand<bigint, 'B'>", ['S112:2']],
  ['a generic function type', 'export type R = {\n  readonly f: <T>(x: T) => T\n}', ['S133:2']],
  ['a function type with an optional parameter', 'export type R = {\n  readonly f: (x?: bigint) => bigint\n}', ['S105:2']],
  ['a type parameter named like a type', 'export type T = {\n  readonly a: bigint\n}\nexport type Box<T> = {\n  readonly v: T\n}', ['S116:4']],
])('%s is rejected', (_, source, expected) => {
  expect(found(compileSource(lines(source)))).toStrictEqual(expected)
})

test('a union variant field may name the union directly', () => {
  const source = lines(
    'export type Tree =',
    "  | { readonly kind: 'leaf'; readonly v: bigint }",
    "  | { readonly kind: 'node'; readonly left: Tree; readonly right: Tree }",
  )
  const tree = { kind: 'union', name: 'Tree' } as const
  const expected = [
    {
      kind: 'union',
      name: 'Tree',
      tag: 'kind',
      variants: [
        {
          fields: [
            { name: 'kind', type: literal('leaf') },
            { name: 'v', type: int },
          ],
        },
        {
          fields: [
            { name: 'kind', type: literal('node') },
            { name: 'left', type: tree },
            { name: 'right', type: tree },
          ],
        },
      ],
    },
  ]
  expect(JSON.stringify(typesOf(source))).toBe(JSON.stringify(expected))
})

test.each([
  ['a record field naming the record through an array', 'export type R = {\n  readonly kids: readonly R[]\n}', ['S131:2']],
  ['a record field naming the record through a nullable', 'export type R = {\n  readonly next: R | null\n}', ['S131:2']],
  ['a one-variant union naming itself through a nullable', "export type U = { readonly kind: 'a'; readonly next: U | null }", ['S131:1']],
  [
    'a union naming itself through an array, which Lean would make a nested inductive',
    "export type T = { readonly kind: 'leaf' } | { readonly kind: 'node'; readonly kids: readonly T[] }",
    ['S131:1'],
  ],
  ['a union naming itself through a nullable', "export type T = { readonly kind: 'leaf' } | { readonly kind: 'node'; readonly next: T | null }", ['S131:1']],
  ['a union naming itself in a function type', "export type U = { readonly kind: 'a' } | { readonly kind: 'b'; readonly f: (u: U) => bigint }", ['S131:1']],
  [
    'a union naming itself in a Result',
    "import type { Result } from '@zodacjs/stdlib'\nexport type U = { readonly kind: 'a' } | { readonly kind: 'b'; readonly r: Result<U, bigint> }",
    ['S131:2'],
  ],
])('%s gives %j', (_, source, expected) => {
  expect(found(compileSource(lines(source)))).toStrictEqual(expected)
})

test('sameType compares the args of a generic type and the parameters of a function type', () => {
  expect(sameType(pair(int, int), pair(int, int))).toBe(true)
  expect(sameType(pair(int, int), pair(int, bool))).toBe(false)
  expect(sameType({ kind: 'record', name: 'Pair' }, pair(int, int))).toBe(false)
  expect(sameType({ kind: 'function', params: [int], result: int }, { kind: 'function', params: [int, int], result: int })).toBe(false)
  expect(sameType({ kind: 'function', params: [int], result: int }, { kind: 'function', params: [int], result: bool })).toBe(false)
})

test('sameType from the package entry compares types structurally, names included', () => {
  const amounts = { kind: 'array', element: { kind: 'brand', name: 'Amount' } } as const
  expect(sameType(amounts, { kind: 'array', element: { kind: 'brand', name: 'Amount' } })).toBe(true)
  expect(sameType(amounts, { kind: 'array', element: { kind: 'brand', name: 'Other' } })).toBe(false)
  expect(sameType(amounts, { kind: 'array', element: int })).toBe(false)
  expect(sameType({ kind: 'nullable', inner: int }, int)).toBe(false)
  expect(sameType(literal('a'), literal('a'))).toBe(true)
  expect(sameType(literal('a'), literal('b'))).toBe(false)
})
