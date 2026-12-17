import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { type AstExpr, type AstModule, type CompileResult, compileFile, formatDiagnostic } from '../src/index.ts'

// The directory sits inside the package so that @zodac/stdlib resolves through the package's own dependencies.
function compileSource(source: string, siblings: Readonly<Record<string, string>> = {}): CompileResult {
  const dir = fs.mkdtempSync(path.join(import.meta.dirname, 'tmp-subset-'))
  try {
    for (const [name, text] of Object.entries(siblings)) fs.writeFileSync(path.join(dir, name), text)
    const file = path.join(dir, 'case.theorem.ts')
    fs.writeFileSync(file, source)
    return compileFile(file, { sourceRoot: dir })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

function lines(...text: readonly string[]): string {
  return text.join('\n') + '\n'
}

function found(result: CompileResult): readonly string[] {
  return result.ok ? [] : result.diagnostics.map((d) => `${d.code}:${d.line}`)
}

function foundAt(result: CompileResult): readonly string[] {
  return result.ok ? [] : result.diagnostics.map((d) => `${d.code}:${d.line}:${d.column}`)
}

function moduleOf(source: string): AstModule {
  const result = compileSource(source)
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  return result.module
}

function bodyOf(source: string, name: string): AstExpr | undefined {
  return moduleOf(source).functions.find((fn) => fn.name === name)?.body
}

const point = lines('export type Point = {', '  readonly x: bigint', '  readonly y: bigint', '}')
const a = { kind: 'var', name: 'a' } as const
const b = { kind: 'var', name: 'b' } as const

const rejections: readonly { readonly code: string; readonly line: number; readonly source: string }[] = [
  { code: 'S100', line: 2, source: lines('export function f(a: bigint): bigint {', '  return missing', '}') },
  { code: 'S101', line: 2, source: lines('export function f(a: bigint): bigint {', '  const n = 1', '  return a', '}') },
  { code: 'S102', line: 2, source: lines('export function f(a: bigint): bigint {', '  let c = a', '  return c', '}') },
  {
    code: 'S103',
    line: 3,
    source: lines('export function f(a: bigint): bigint {', '  let c = a', '  while (c > 0n) {', '    c = c - 1n', '  }', '  return c', '}'),
  },
  {
    code: 'S104',
    line: 3,
    source: lines('export function f(a: bigint): bigint {', '  if (a < 0n) {', "    throw new Error('negative')", '  }', '  return a', '}'),
  },
  { code: 'S105', line: 2, source: lines('export type R = {', '  readonly a?: bigint', '}') },
  { code: 'S106', line: 2, source: lines('export function f(a: bigint): bigint {', '  if (a) {', '    return a', '  }', '  return 0n', '}') },
  { code: 'S107', line: 2, source: lines('export function f(a: bigint, b: bigint): bigint {', '  return a == b ? a : b', '}') },
  {
    code: 'S108',
    line: 2,
    source: lines('export function f(a: bigint): bigint {', '  return g(a)', '}', 'export function g(a: bigint): bigint {', '  return a', '}'),
  },
  { code: 'S109', line: 2, source: lines('export function f(a: bigint): bigint {', '  a = 1n', '  return a', '}') },
  { code: 'S110', line: 2, source: lines('export function f(a: bigint): bigint {', '  return a / 2n', '}') },
  { code: 'S111', line: 2, source: lines('export type R = {', '  a: bigint', '}') },
  { code: 'S112', line: 2, source: lines('export function f(a: bigint): bigint {', '  return a ** 2n', '}') },
  { code: 'S113', line: 1, source: lines("import type { T } from './lib.js'", 'export function f(a: bigint): bigint {', '  return a', '}') },
  {
    code: 'S114',
    line: 6,
    source: lines(point.trimEnd(), 'export function f(a: bigint): bigint {', '  const p = { x: a, y: a }', '  return p.x', '}'),
  },
  { code: 'S115', line: 1, source: lines('export function f(a: string): bigint {', '  return 0n', '}') },
  { code: 'S116', line: 1, source: lines('export function f(a__b: bigint): bigint {', '  return a__b', '}') },
  { code: 'S118', line: 1, source: lines('export function f(a: bigint) {', '  return a', '}') },
  { code: 'S119', line: 1, source: lines('export function f(p: P): bigint {', '  return p.x', '}', 'export type P = {', '  readonly x: bigint', '}') },
  { code: 'S120', line: 3, source: lines('export function f(a: bigint): bigint {', '  return a', '  const b = a', '}') },
]

test.each(rejections)('$code on line $line', ({ code, line, source }) => {
  expect(found(compileSource(source, { 'lib.ts': 'export type T = { readonly a: bigint }\n' }))).toContain(`${code}:${line}`)
})

test('a TypeScript error stops the subset check', () => {
  const result = compileSource(lines('export function f(a: number): bigint {', '  return missing', '}'))
  expect(found(result)).toStrictEqual(['S100:2'])
})

test.each(['// @ts-ignore', '// @ts-expect-error', '// @ts-nocheck'])('%s is rejected, because it hides what S100 checks', (comment) => {
  const result = compileSource(lines('export function f(a: bigint): bigint {', `  ${comment}`, '  return a', '}'))
  expect(found(result)).toStrictEqual(['S100:2'])
})

test.each([
  'unless',
  'forall',
  'local',
  'sorry',
  'rec',
  'unsafe',
  'nofun',
  'casesOn',
  'recOn',
  'noConfusion',
  'noConfusionType',
  'ctorIdx',
  'ctorElim',
  'ctorElimType',
  'ofNat',
  'none',
  'some',
  'rfl',
  'Semantics',
])('the Lean name %s is rejected as a name', (name) => {
  const result = compileSource(lines(`export function f(${name}: bigint): bigint {`, `  return ${name}`, '}'))
  expect(found(result)).toContain('S116:1')
})

test.each(['month_totals', 'v2_rate', 'a_1_b'])('%s, with single underscores between letters and digits, is a name', (name) => {
  const source = lines(`export function f(${name}: bigint): bigint {`, `  return ${name}`, '}')
  expect(moduleOf(source).functions[0]?.params.map((param) => param.name)).toStrictEqual([name])
})

test.each(['_x', 'x_', 'a__b', '__ast', 'f__ast', '_'])('%s, with an underscore first, last or doubled, is S116', (name) => {
  const source = lines(`export function f(${name}: bigint): bigint {`, `  return ${name}`, '}')
  expect(found(compileSource(source))).toStrictEqual(['S116:1'])
})

test.each(['length', 'elementAt', 'range', 'sortBy', 'equals', 'OrderedMap', 'emptyMap', 'get', 'set', 'remove', 'size', 'entries', 'same', 'extend', 'keyed'])(
  'the standard library or Semantics name %s is S116 even when not imported',
  (name) => {
    const source = lines(`export function f(${name}: bigint): bigint {`, `  return ${name}`, '}')
    expect(found(compileSource(source))).toStrictEqual(['S116:1'])
  },
)

test.each([
  { name: 'a record field named for', source: lines('export type R = {', '  readonly for: bigint', '}'), at: 'S116:2' },
  { name: 'a record field named return', source: lines('export type R = {', '  readonly return: bigint', '}'), at: 'S116:2' },
  { name: 'a record field named extends', source: lines('export type R = {', '  readonly extends: bigint', '}'), at: 'S116:2' },
  { name: 'a union tag casesOn', source: lines("export type U = { readonly kind: 'casesOn' } | { readonly kind: 'b' }"), at: 'S116:1' },
  { name: 'a function named none', source: lines('export function none(a: bigint): bigint {', '  return a', '}'), at: 'S116:1' },
  { name: 'a type named Option', source: lines('export type Option = {', '  readonly a: bigint', '}'), at: 'S116:1' },
  { name: 'a type named Except', source: lines('export type Except = {', '  readonly a: bigint', '}'), at: 'S116:1' },
  { name: 'a record field named ok, a stdlib export', source: lines('export type R = {', '  readonly ok: boolean', '}'), at: 'S116:2' },
  { name: 'a type named Shape, a Semantics name', source: lines('export type Shape = {', '  readonly a: bigint', '}'), at: 'S116:1' },
  { name: 'a tag value named range', source: lines("export type U = { readonly kind: 'range' } | { readonly kind: 'b' }"), at: 'S116:1' },
])('$name is S116', ({ source, at }) => {
  expect(found(compileSource(source))).toStrictEqual([at])
})

const tagged = lines("export type U = { readonly kind: 'a'; readonly n: bigint } | { readonly kind: 'b'; readonly m: bigint }")
const resultImport = lines("import type { Result } from '@zodac/stdlib'")

const captures: readonly { readonly name: string; readonly source: string; readonly diagnostics: readonly string[] }[] = [
  {
    name: 'a const in a switch arm named like a field of the narrowed variant',
    source: lines(
      tagged.trimEnd(),
      'export function f(on: U): bigint {',
      '  switch (on.kind) {',
      "    case 'a': {",
      '      const n = 1n',
      '      return on.n + n',
      '    }',
      "    case 'b':",
      '      return 0n',
      '  }',
      '}',
    ),
    diagnostics: ['S116:5:13'],
  },
  {
    name: 'a const after a tag test named like a field of the narrowed variant',
    source: lines(
      tagged.trimEnd(),
      'export function f(on: U): bigint {',
      "  if (on.kind !== 'b') {",
      '    return 0n',
      '  }',
      '  const m = 1n',
      '  return on.m + m',
      '}',
    ),
    diagnostics: ['S116:6:9'],
  },
  {
    name: 'a const named like the tag field in a narrowed arm compiles, because the Lean pattern never binds the tag',
    source: lines(
      tagged.trimEnd(),
      'export function f(on: U): bigint {',
      "  if (on.kind === 'a') {",
      '    const kind = 1n',
      '    return on.n + kind',
      '  }',
      '  return 0n',
      '}',
    ),
    diagnostics: [],
  },
  {
    name: 'a reduce accumulator in a narrowed arm named like a field',
    source: lines(
      tagged.trimEnd(),
      'export function f(on: U, xs: readonly bigint[]): bigint {',
      "  return on.kind === 'a' ? xs.reduce((n, x) => n + x + on.n, 0n) : 0n",
      '}',
    ),
    diagnostics: ['S116:3:39'],
  },
  {
    name: 'a reduce item in a narrowed arm named like a field',
    source: lines(
      tagged.trimEnd(),
      'export function f(on: U, xs: readonly bigint[]): bigint {',
      "  return on.kind === 'a' ? xs.reduce((acc, n) => acc + n + on.n, 0n) : 0n",
      '}',
    ),
    diagnostics: ['S116:3:44'],
  },
  {
    name: 'a const named value in the ok branch of a result',
    source: lines(
      resultImport.trimEnd(),
      'export function f(r: Result<bigint, bigint>): bigint {',
      '  if (r.ok) {',
      '    const value = 1n',
      '    return r.value + value',
      '  }',
      '  return r.error',
      '}',
    ),
    diagnostics: ['S116:4:11'],
  },
  {
    name: 'a const named error in the err branch of a result',
    source: lines(
      resultImport.trimEnd(),
      'export function f(r: Result<bigint, bigint>): bigint {',
      '  if (!r.ok) {',
      '    const error = 1n',
      '    return r.error + error',
      '  }',
      '  return r.value',
      '}',
    ),
    diagnostics: ['S116:4:11'],
  },
  {
    name: 'a const in an inner arm named like a field of the outer narrowed variable',
    source: lines(
      tagged.trimEnd(),
      'export function f(on: U, t: U): bigint {',
      "  if (on.kind === 'a') {",
      "    if (t.kind === 'b') {",
      '      const n = 1n',
      '      return on.n + n + t.m',
      '    }',
      '    return 0n',
      '  }',
      '  return 0n',
      '}',
    ),
    diagnostics: ['S116:5:13'],
  },
  {
    name: 'no S116 for a name that is a field of another variant, outside a narrowed arm, or in the default',
    source: lines(
      tagged.trimEnd(),
      "import type { Result } from '@zodac/stdlib'",
      'export function f(on: U, r: Result<bigint, bigint>): bigint {',
      '  const value = 2n',
      '  if (!r.ok) {',
      '    return value',
      '  }',
      '  switch (on.kind) {',
      "    case 'a': {",
      '      const m = 1n',
      '      return on.n + m + r.value',
      '    }',
      '    default: {',
      '      const n = 1n',
      '      return n',
      '    }',
      '  }',
      '}',
    ),
    diagnostics: [],
  },
  {
    name: 'no S116 for a const named error in the ok branch',
    source: lines(
      resultImport.trimEnd(),
      'export function f(r: Result<bigint, bigint>): bigint {',
      '  if (r.ok) {',
      '    const error = 1n',
      '    return r.value + error',
      '  }',
      '  return r.error',
      '}',
    ),
    diagnostics: [],
  },
]

test.each(captures)('$name', ({ source, diagnostics }) => {
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

test.each([
  { name: 'a call as the whole predicate', predicate: 'big(n)', at: 'S122:7:10' },
  { name: 'a call inside the predicate', predicate: 'n > 0n && big(n)', at: 'S122:7:20' },
])('S122 for a checked brand constructor with $name', ({ predicate, at }) => {
  const source = lines(
    checkedPos.trimEnd(),
    'export function big(n: bigint): boolean {',
    '  return n > 9n',
    '}',
    'export function pos(n: bigint): Pos | null {',
    `  return ${predicate} ? (n as Pos) : null`,
    '}',
  )
  expect(foundAt(compileSource(source))).toStrictEqual([at])
})

test('a ?? whose left operand is not a variable or a field read is S112', () => {
  const chained = lines('export function f(x: bigint | null, y: bigint | null): bigint {', '  return x ?? y ?? 0n', '}')
  expect(foundAt(compileSource(chained))).toStrictEqual(['S112:2:10'])
  const called = lines(
    'export function g(x: bigint | null): bigint | null {',
    '  return x',
    '}',
    'export function f(x: bigint | null): bigint {',
    '  return g(x) ?? 0n',
    '}',
  )
  expect(foundAt(compileSource(called))).toStrictEqual(['S112:5:10'])
})

test('a ?? on a variable or a field read compiles, so a chain goes through a const', () => {
  const r = { kind: 'var', name: 'r' } as const
  const source = lines(
    'export type R = {',
    '  readonly v: bigint | null',
    '}',
    'export function f(x: bigint | null, y: bigint | null, r: R): bigint {',
    '  const z = x ?? y',
    '  return (z) ?? (r.v ?? 0n)',
    '}',
    'export function g(r: R): bigint {',
    '  return r.v ?? 0n',
    '}',
  )
  expect(moduleOf(source).functions.map((fn) => fn.body)).toStrictEqual([
    {
      kind: 'let',
      name: 'z',
      type: { kind: 'nullable', inner: { kind: 'int' } },
      value: { kind: 'coalesce', value: x, fallback: { kind: 'var', name: 'y' } },
      body: {
        kind: 'coalesce',
        value: { kind: 'var', name: 'z' },
        fallback: { kind: 'coalesce', value: { kind: 'field', record: r, name: 'v' }, fallback: int('0') },
      },
    },
    { kind: 'coalesce', value: { kind: 'field', record: r, name: 'v' }, fallback: int('0') },
  ])
})

test('a let is reported once, without cascading into its uses', () => {
  expect(found(compileSource(lines('export function f(a: bigint): bigint {', '  let c = a', '  return c', '}')))).toStrictEqual(['S102:2'])
})

test('every diagnostic in the file is collected in source order', () => {
  const source = lines('export type R = {', '  readonly a: number', '}', 'export function f(a: bigint): bigint {', '  return a % 2n', '}')
  expect(found(compileSource(source))).toStrictEqual(['S101:2', 'S110:5'])
})

test('a then-branch without a return is S120 at its block', () => {
  const source = lines('export function f(a: bigint): bigint {', '  if (a < 0n) {', '    const b = a', '  }', '  return a', '}')
  expect(found(compileSource(source))).toStrictEqual(['S120:2'])
})

test('a statement after a full if/else is S120', () => {
  const source = lines(
    'export function f(a: bigint): bigint {',
    '  if (a < 0n) {',
    '    return 0n',
    '  } else if (a > 9n) {',
    '    return 9n',
    '  }',
    '  return a',
    '}',
  )
  expect(found(compileSource(source))).toContain('S120:7')
})

test('a function calling itself is S108', () => {
  expect(found(compileSource(lines('export function f(a: bigint): bigint {', '  return f(a)', '}')))).toStrictEqual(['S108:2'])
})

test('=== on records is S107', () => {
  const source = lines(point.trimEnd(), 'export function f(p: Point, q: Point): bigint {', '  return p === q ? p.x : q.x', '}')
  expect(found(compileSource(source))).toStrictEqual(['S107:6'])
})

test.each([
  ['a return', 'export function f(a: OrderedMap<bigint>): OrderedMap<bigint> {\n  return sortBy(entries(a), (e) => 0n - e.key)\n}'],
  [
    'an annotated const',
    'export function f(a: OrderedMap<bigint>, b: OrderedMap<bigint>): bigint {\n  const m: OrderedMap<bigint> = entries(a).concat(entries(b))\n  return size(m)\n}',
  ],
])('an array of entries in place of an OrderedMap is S112: %s', (_, body) => {
  const source = lines("import { type OrderedMap, entries, size, sortBy } from '@zodac/stdlib'", body)
  expect(found(compileSource(source))).toStrictEqual(['S112:3'])
})

test.each([
  [8, []],
  [9, ['S128:28']],
])('a loop body with %i sequential ifs gives %j', (count, expected) => {
  const ifs = Array.from({ length: count }, (_, i) => `    if (t > ${i}n) {\n      s += t\n    }`)
  const source = lines('export function f(ts: readonly bigint[]): bigint {', '  let s = 0n', '  for (const t of ts) {', ...ifs, '  }', '  return s', '}')
  expect(found(compileSource(source))).toStrictEqual(expected)
})

test('an element access on a record is S112, since S127 names the array wrappers', () => {
  const source = lines(point.trimEnd(), 'export function f(p: Point): bigint {', "  return p['x']", '}')
  expect(foundAt(compileSource(source))).toStrictEqual(['S112:6:10'])
})

test('a const declared inside a loop branch is out of scope after the branch, so the same name may follow', () => {
  const source = lines(
    'export function f(ts: readonly bigint[]): bigint {',
    '  let s = 0n',
    '  for (const t of ts) {',
    '    if (t > 0n) {',
    '      const d = t * 2n',
    '      s += d',
    '    }',
    '    const d = t + 1n',
    '    s += d',
    '  }',
    '  return s',
    '}',
  )
  expect(found(compileSource(source))).toStrictEqual([])
})

test('reading .length of an array is S127', () => {
  expect(found(compileSource(lines('export function f(xs: readonly bigint[]): number {', '  return xs.length', '}')))).toStrictEqual(['S101:1', 'S127:2'])
})

test('a spread or computed key in an object literal is S114', () => {
  const spread = lines(point.trimEnd(), 'export function f(p: Point): Point {', '  return { ...p }', '}')
  const computed = lines(point.trimEnd(), 'export function f(p: Point): Point {', "  return { ['x']: p.x, y: p.y }", '}')
  expect(found(compileSource(spread))).toStrictEqual(['S114:6'])
  expect(found(compileSource(computed))).toContain('S114:6')
})

test('a reserved name, or a name shadowing a parameter or a function, is S116', () => {
  expect(found(compileSource(lines('export function f(def: bigint): bigint {', '  return def', '}')))).toStrictEqual(['S116:1'])
  const shadowParam = lines(
    'export function f(a: bigint): bigint {',
    '  const a2 = a',
    '  if (a2 > 0n) {',
    '    const a = a2',
    '    return a',
    '  }',
    '  return a2',
    '}',
  )
  expect(found(compileSource(shadowParam))).toStrictEqual(['S116:4'])
  const shadowFunction = lines('export function g(a: bigint): bigint {', '  return a', '}', 'export function f(g: bigint): bigint {', '  return g', '}')
  expect(found(compileSource(shadowFunction))).toStrictEqual(['S116:4'])
})

test('a this parameter is S112 rather than an extra argument', () => {
  const source = lines(point.trimEnd(), 'export function f(this: Point, a: bigint): bigint {', '  return a', '}')
  expect(found(compileSource(source))).toContain('S112:5')
})

test('a record type that refers to itself is S119', () => {
  expect(found(compileSource(lines('export type Chain = {', '  readonly next: Chain', '}')))).toStrictEqual(['S119:2'])
})

test('a mutable array type is S111', () => {
  expect(found(compileSource(lines('export function f(xs: bigint[]): bigint {', '  return 0n', '}')))).toStrictEqual(['S111:1'])
})

test('?: in a return becomes if', () => {
  const source = lines('export function larger(a: bigint, b: bigint): bigint {', '  return a >= b ? a : b', '}')
  expect(bodyOf(source, 'larger')).toStrictEqual({ kind: 'if', cond: { kind: 'cmp', op: 'ge', left: a, right: b }, then: a, else: b })
})

test('a field shorthand reads the variable of that name', () => {
  const source = lines(point.trimEnd(), 'export function make(x: bigint, y: bigint): Point {', '  return { x, y }', '}')
  expect(bodyOf(source, 'make')).toStrictEqual({
    kind: 'record',
    type: 'Point',
    fields: [
      { name: 'x', value: { kind: 'var', name: 'x' } },
      { name: 'y', value: { kind: 'var', name: 'y' } },
    ],
  })
})

test('fields written out of declared order are emitted in declared order', () => {
  const source = lines(point.trimEnd(), 'export function make(a: bigint, b: bigint): Point {', '  return { y: b, x: a }', '}')
  expect(bodyOf(source, 'make')).toStrictEqual({
    kind: 'record',
    type: 'Point',
    fields: [
      { name: 'x', value: a },
      { name: 'y', value: b },
    ],
  })
})

test('unary minus is 0 minus the operand', () => {
  const source = lines('export function neg(a: bigint): bigint {', '  return -a', '}')
  expect(bodyOf(source, 'neg')).toStrictEqual({ kind: 'bin', op: 'sub', left: { kind: 'int', value: '0' }, right: a })
})

test('bigint literals become canonical decimal strings', () => {
  const source = lines('export function k(a: bigint): bigint {', '  return 0x10n + 1_000n * 15000n - -0n + a', '}')
  const int = (value: string) => ({ kind: 'int', value })
  expect(bodyOf(source, 'k')).toStrictEqual({
    kind: 'bin',
    op: 'add',
    left: {
      kind: 'bin',
      op: 'sub',
      left: { kind: 'bin', op: 'add', left: int('16'), right: { kind: 'bin', op: 'mul', left: int('1000'), right: int('15000') } },
      right: { kind: 'bin', op: 'sub', left: int('0'), right: int('0') },
    },
    right: a,
  })
})

test('a const inside a reduce block body becomes let inside fold', () => {
  const source = lines(
    'export function total(xs: readonly bigint[]): bigint {',
    '  return xs.reduce((acc, x) => {',
    '    const doubled = x * 2n',
    '    return acc + doubled',
    '  }, 0n)',
    '}',
  )
  expect(bodyOf(source, 'total')).toStrictEqual({
    kind: 'fold',
    array: { kind: 'var', name: 'xs' },
    init: { kind: 'int', value: '0' },
    acc: 'acc',
    item: 'x',
    body: {
      kind: 'let',
      name: 'doubled',
      type: { kind: 'int' },
      value: { kind: 'bin', op: 'mul', left: { kind: 'var', name: 'x' }, right: { kind: 'int', value: '2' } },
      body: { kind: 'bin', op: 'add', left: { kind: 'var', name: 'acc' }, right: { kind: 'var', name: 'doubled' } },
    },
  })
})

test('a call to a function declared above becomes call', () => {
  const source = lines(
    'export function double(a: bigint): bigint {',
    '  return a * 2n',
    '}',
    'export function quadruple(a: bigint): bigint {',
    '  return double(double(a))',
    '}',
  )
  expect(bodyOf(source, 'quadruple')).toStrictEqual({
    kind: 'call',
    fn: 'double',
    args: [{ kind: 'call', fn: 'double', args: [a] }],
  })
})

const x = { kind: 'var', name: 'x' } as const
const s = { kind: 'var', name: 's' } as const
const int = (value: string) => ({ kind: 'int', value }) as const
const shape = lines('export type Figure =', "  | { readonly kind: 'circle'; readonly r: bigint }", "  | { readonly kind: 'square'; readonly side: bigint }")

test('true, false, &&, ||, ! and a comparison are boolean values', () => {
  const source = lines('export function f(a: bigint, b: boolean): boolean {', '  const c = a > 0n && !b', '  return c || b === true || false', '}')
  expect(bodyOf(source, 'f')).toStrictEqual({
    kind: 'let',
    name: 'c',
    type: { kind: 'bool' },
    value: { kind: 'and', left: { kind: 'cmp', op: 'gt', left: a, right: int('0') }, right: { kind: 'not', operand: b } },
    body: {
      kind: 'or',
      left: { kind: 'or', left: { kind: 'var', name: 'c' }, right: { kind: 'cmp', op: 'eq', left: b, right: { kind: 'bool', value: true } } },
      right: { kind: 'bool', value: false },
    },
  })
})

test('=== null on a nullable variable is ifNull, and the variable is its inner type in the non-null branch', () => {
  const source = lines(
    'export function f(x: bigint | null): bigint | null {',
    '  if (x === null) {',
    '    return null',
    '  }',
    '  const y = x',
    '  return y',
    '}',
  )
  expect(bodyOf(source, 'f')).toStrictEqual({
    kind: 'ifNull',
    value: x,
    then: { kind: 'null' },
    else: { kind: 'let', name: 'y', type: { kind: 'int' }, value: x, body: { kind: 'var', name: 'y' } },
  })
})

test('!== null in ?: swaps the ifNull branches, and ?? is coalesce', () => {
  const source = lines('export function g(x: bigint | null, y: bigint | null): bigint {', '  return x !== null ? x + 1n : y ?? 0n', '}')
  expect(bodyOf(source, 'g')).toStrictEqual({
    kind: 'ifNull',
    value: x,
    then: { kind: 'coalesce', value: { kind: 'var', name: 'y' }, fallback: int('0') },
    else: { kind: 'bin', op: 'add', left: x, right: int('1') },
  })
})

test('a value that is not a variable compares with null through cmp', () => {
  const source = lines(
    'export function h(x: bigint | null): bigint | null {',
    '  return x',
    '}',
    'export function k(x: bigint | null): boolean {',
    '  return h(x) === null',
    '}',
  )
  expect(bodyOf(source, 'k')).toStrictEqual({ kind: 'cmp', op: 'eq', left: { kind: 'call', fn: 'h', args: [x] }, right: { kind: 'null' } })
})

test('an object literal of a union type picks its variant by the tag and writes its fields in declared order', () => {
  const source = lines(shape.trimEnd(), 'export function make(n: bigint): Figure {', "  return { side: n, kind: 'square' }", '}')
  expect(bodyOf(source, 'make')).toStrictEqual({
    kind: 'record',
    type: 'Figure',
    fields: [
      { name: 'kind', value: { kind: 'str', value: 'square' } },
      { name: 'side', value: { kind: 'var', name: 'n' } },
    ],
  })
})

test('a switch on the tag is match: each arm reads its variant, and a copy of the variable keeps the plain union type', () => {
  const source = lines(
    shape.trimEnd(),
    'export function area(s: Figure): bigint {',
    "  return s.kind === 'circle' ? s.r : 0n",
    '}',
    'export function measure(s: Figure): bigint {',
    '  switch (s.kind) {',
    "    case 'square':",
    '      return s.side',
    "    case 'circle': {",
    '      const t = s',
    '      return area(t) + s.r',
    '    }',
    '  }',
    '}',
  )
  const module = moduleOf(source)
  expect(module.functions.map((fn) => fn.body)).toStrictEqual([
    { kind: 'match', on: 's', union: 'Figure', arms: [{ tag: 'circle', body: { kind: 'field', record: s, name: 'r' } }], default: int('0') },
    {
      kind: 'match',
      on: 's',
      union: 'Figure',
      arms: [
        { tag: 'square', body: { kind: 'field', record: s, name: 'side' } },
        {
          tag: 'circle',
          body: {
            kind: 'let',
            name: 't',
            type: { kind: 'union', name: 'Figure' },
            value: s,
            body: {
              kind: 'bin',
              op: 'add',
              left: { kind: 'call', fn: 'area', args: [{ kind: 'var', name: 't' }] },
              right: { kind: 'field', record: s, name: 'r' },
            },
          },
        },
      ],
      default: null,
    },
  ])
  expect(JSON.stringify(module)).not.toMatch(/"variant":|"ok":(true|false)/)
})

test('an if testing the tag with !== puts the rest of the block in the arm', () => {
  const source = lines(
    shape.trimEnd(),
    'export function side(s: Figure): bigint {',
    "  if (s.kind !== 'square') {",
    '    return 0n',
    '  }',
    '  return s.side',
    '}',
  )
  expect(bodyOf(source, 'side')).toStrictEqual({
    kind: 'match',
    on: 's',
    union: 'Figure',
    arms: [{ tag: 'square', body: { kind: 'field', record: s, name: 'side' } }],
    default: int('0'),
  })
})

test('a field only some variants have is S112 outside their arm', () => {
  const source = lines(shape.trimEnd(), 'export function f(s: Figure): bigint {', "  return s.kind === 'circle' ? 0n : s.side", '}')
  expect(foundAt(compileSource(source))).toStrictEqual(['S112:5:37'])
})

test('a type alias named like a library type is S116, so a user NonZero cannot pass for the checked one', () => {
  const source = lines(
    "import { type Brand, nonZero } from '@zodac/stdlib'",
    "export type NonZero = Brand<bigint, 'NonZero'>",
    'export function f(a: bigint, xs: readonly bigint[]): bigint {',
    '  const nz = nonZero(1n)',
    '  if (nz === null) {',
    '    return 0n',
    '  }',
    '  const d = xs.reduce((acc, x) => x as NonZero, nz)',
    '  return a / d',
    '}',
  )
  expect(found(compileSource(source))).toContain('S116:2')
})

test('a conditional joining a narrowed variable with an unnarrowed one does not carry the narrowing', () => {
  const source = lines(
    shape.trimEnd(),
    'export function f(s: Figure, t: Figure, c: bigint): bigint {',
    "  if (s.kind === 'circle') {",
    '    const u = c > 0n ? s : t',
    '    switch (u.kind) {',
    "      case 'circle':",
    '        return u.r',
    "      case 'square':",
    '        return u.side',
    '    }',
    '  }',
    '  return 0n',
    '}',
  )
  expect(foundAt(compileSource(source))).toStrictEqual([])
})

test('ok and err take the expected result type, and if (!r.ok) is matchResult with the branches swapped', () => {
  const r = { kind: 'var', name: 'r' } as const
  const source = lines(
    "import { type Result, ok, err } from '@zodac/stdlib'",
    'export function check(a: bigint): Result<bigint, bigint> {',
    '  return a > 0n ? ok(a) : err(0n - a)',
    '}',
    'export function value(r: Result<bigint, bigint>): bigint {',
    '  if (!r.ok) {',
    '    return r.error',
    '  }',
    '  return r.value',
    '}',
  )
  expect(moduleOf(source).functions.map((fn) => fn.body)).toStrictEqual([
    {
      kind: 'if',
      cond: { kind: 'cmp', op: 'gt', left: a, right: int('0') },
      then: { kind: 'ok', value: a },
      else: { kind: 'err', error: { kind: 'bin', op: 'sub', left: int('0'), right: a } },
    },
    { kind: 'matchResult', on: 'r', ok: { kind: 'field', record: r, name: 'value' }, err: { kind: 'field', record: r, name: 'error' } },
  ])
})

test('/ and % by a NonZero are bin, nonZero is a checked cast, and remainder is divide', () => {
  const d = { kind: 'var', name: 'd' } as const
  const n = { kind: 'var', name: 'n' } as const
  const source = lines(
    "import { type DivisionByZero, type NonZero, type Result, nonZero, remainder } from '@zodac/stdlib'",
    'export function f(a: bigint, d: NonZero): bigint {',
    '  return a / d - a % d',
    '}',
    'export function g(n: bigint): NonZero | null {',
    '  return nonZero(n)',
    '}',
    'export function h(a: bigint, b: bigint): Result<bigint, DivisionByZero> {',
    '  return remainder(a, b)',
    '}',
  )
  expect(moduleOf(source).functions.map((fn) => fn.body)).toStrictEqual([
    { kind: 'bin', op: 'sub', left: { kind: 'bin', op: 'div', left: a, right: d }, right: { kind: 'bin', op: 'mod', left: a, right: d } },
    {
      kind: 'if',
      cond: { kind: 'cmp', op: 'ne', left: n, right: int('0') },
      then: { kind: 'cast', brand: 'NonZero', value: n },
      else: { kind: 'null' },
    },
    { kind: 'divide', op: 'mod', left: a, right: b },
  ])
})

test('a cast to an unchecked brand is cast, and the checked brand takes its check from its one constructor', () => {
  const n = { kind: 'var', name: 'n' } as const
  const source = lines(
    "import type { Brand, Checked } from '@zodac/stdlib'",
    "export type Id = Brand<bigint, 'Id'>",
    "export type Pos = Checked<bigint, 'Pos'>",
    'export function pos(n: bigint): Pos | null {',
    '  return n > 0n ? (n as Pos) : null',
    '}',
    'export function id(n: bigint): Id {',
    '  return n as Id',
    '}',
  )
  const module = moduleOf(source)
  const predicate = { kind: 'cmp', op: 'gt', left: n, right: int('0') }
  expect(module.types).toStrictEqual([
    { kind: 'brand', name: 'Id', base: { kind: 'int' }, check: null },
    { kind: 'brand', name: 'Pos', base: { kind: 'int' }, check: { param: 'n', predicate } },
  ])
  expect(module.functions.map((fn) => fn.body)).toStrictEqual([
    { kind: 'if', cond: predicate, then: { kind: 'cast', brand: 'Pos', value: n }, else: { kind: 'null' } },
    { kind: 'cast', brand: 'Id', value: n },
  ])
})

test('a boolean-tagged union is built with true and false, and switch and === on the tag are match with boolean arms', () => {
  const o = { kind: 'var', name: 'o' } as const
  const n = { kind: 'var', name: 'n' } as const
  const source = lines(
    'export type Outcome =',
    '  | { readonly done: true; readonly v: bigint }',
    '  | { readonly done: false; readonly e: bigint }',
    'export function make(n: bigint): Outcome {',
    '  return n > 0n ? { done: true, v: n } : { e: n, done: false }',
    '}',
    'export function read(o: Outcome): bigint {',
    '  switch (o.done) {',
    '    case true:',
    '      return o.v',
    '    case false:',
    '      return o.e',
    '  }',
    '}',
    'export function failed(o: Outcome): bigint {',
    '  return false === o.done ? o.e : 0n',
    '}',
  )
  expect(moduleOf(source).functions.map((fn) => fn.body)).toStrictEqual([
    {
      kind: 'if',
      cond: { kind: 'cmp', op: 'gt', left: n, right: int('0') },
      then: {
        kind: 'record',
        type: 'Outcome',
        fields: [
          { name: 'done', value: { kind: 'bool', value: true } },
          { name: 'v', value: n },
        ],
      },
      else: {
        kind: 'record',
        type: 'Outcome',
        fields: [
          { name: 'done', value: { kind: 'bool', value: false } },
          { name: 'e', value: n },
        ],
      },
    },
    {
      kind: 'match',
      on: 'o',
      union: 'Outcome',
      arms: [
        { tag: true, body: { kind: 'field', record: o, name: 'v' } },
        { tag: false, body: { kind: 'field', record: o, name: 'e' } },
      ],
      default: null,
    },
    { kind: 'match', on: 'o', union: 'Outcome', arms: [{ tag: false, body: { kind: 'field', record: o, name: 'e' } }], default: int('0') },
  ])
})

test('!== on the tag in ?: puts the else branch in the arm', () => {
  const source = lines(shape.trimEnd(), 'export function radius(s: Figure): bigint {', "  return s.kind !== 'circle' ? 0n : s.r", '}')
  expect(bodyOf(source, 'radius')).toStrictEqual({
    kind: 'match',
    on: 's',
    union: 'Figure',
    arms: [{ tag: 'circle', body: { kind: 'field', record: s, name: 'r' } }],
    default: int('0'),
  })
})

test('a value from a nullable brand branch and a bigint branch is a nullable bigint', () => {
  const source = lines(
    "import type { Brand } from '@zodac/stdlib'",
    "export type Id = Brand<bigint, 'Id'>",
    'export function f(c: boolean, x: Id | null, y: bigint): bigint | null {',
    '  const z = c ? x : y',
    '  return z',
    '}',
  )
  expect(bodyOf(source, 'f')).toMatchObject({ kind: 'let', name: 'z', type: { kind: 'nullable', inner: { kind: 'int' } } })
})

const checkedPos = lines("import type { Checked } from '@zodac/stdlib'", "export type Pos = Checked<bigint, 'Pos'>")
const posConstructor = lines('export function pos(n: bigint): Pos | null {', '  return n > 0n ? (n as Pos) : null', '}')

const positioned: readonly { readonly name: string; readonly source: string; readonly diagnostics: readonly string[] }[] = [
  {
    name: 'S106 for && on bigints, at the &&',
    source: lines('export function f(a: bigint, b: bigint): bigint {', '  return a && b ? a : b', '}'),
    diagnostics: ['S106:2:10'],
  },
  {
    name: 'S106 for ! on a bigint',
    source: lines('export function f(a: bigint): bigint {', '  return !a ? a : 0n', '}'),
    diagnostics: ['S106:2:10'],
  },
  {
    name: 'S106 for the truthiness of a nullable',
    source: lines('export function f(x: bigint | null): bigint {', '  if (x) {', '    return 1n', '  }', '  return 0n', '}'),
    diagnostics: ['S106:2:7'],
  },
  {
    name: 'S110 for / by a bigint that is not a NonZero',
    source: lines('export function f(a: bigint, b: bigint): bigint {', '  return a / b', '}'),
    diagnostics: ['S110:2:10'],
  },
  {
    name: 'S121 for a switch without default that misses a variant, and S125 for the return after it',
    source: lines(
      shape.trimEnd(),
      'export function f(s: Figure): bigint {',
      '  switch (s.kind) {',
      "    case 'circle':",
      '      return s.r',
      '  }',
      '  return 0n',
      '}',
    ),
    diagnostics: ['S121:5:3', 'S125:9:3'],
  },
  {
    name: 'S122 for a cast to a checked brand outside its constructor',
    source: lines(checkedPos.trimEnd(), posConstructor.trimEnd(), 'export function f(n: bigint): Pos {', '  return n as Pos', '}'),
    diagnostics: ['S122:7:10'],
  },
  {
    name: 'S123 for a checked brand without a constructor',
    source: checkedPos,
    diagnostics: ['S123:2:1'],
  },
  {
    name: 'S123 for a checked brand with two constructors',
    source: lines(checkedPos.trimEnd(), posConstructor.trimEnd(), 'export function pos2(n: bigint): Pos | null {', '  return n > 1n ? (n as Pos) : null', '}'),
    diagnostics: ['S123:2:1'],
  },
  {
    name: 'S122 and S123 for a constructor that is not exactly return predicate ? (n as Brand) : null',
    source: lines(checkedPos.trimEnd(), 'export function pos(n: bigint): Pos | null {', '  const m = n', '  return m > 0n ? (m as Pos) : null', '}'),
    diagnostics: ['S123:2:1', 'S122:5:20'],
  },
  {
    name: 'S112 for a default that covers no variant',
    source: lines(
      shape.trimEnd(),
      'export function f(s: Figure): bigint {',
      '  switch (s.kind) {',
      "    case 'circle':",
      '      return s.r',
      "    case 'square':",
      '      return s.side',
      '    default:',
      '      return 0n',
      '  }',
      '}',
    ),
    diagnostics: ['S112:10:5'],
  },
  {
    name: 'S112 for reading ok as a value rather than testing it',
    source: lines("import type { Result } from '@zodac/stdlib'", 'export function f(r: Result<bigint, bigint>): boolean {', '  return r.ok', '}'),
    diagnostics: ['S112:3:10'],
  },
  {
    name: 'S124 for a union without a common literal tag',
    source: lines("export type U = { readonly kind: 'a' } | { readonly other: 'b' }"),
    diagnostics: ['S124:1:17'],
  },
  {
    name: 'S125 for a case that falls through',
    source: lines(
      shape.trimEnd(),
      'export function f(s: Figure): bigint {',
      '  switch (s.kind) {',
      "    case 'circle':",
      "    case 'square':",
      '      return 0n',
      '  }',
      '}',
    ),
    diagnostics: ['S125:6:5'],
  },
  {
    name: 'S126 for a repeated case',
    source: lines(
      shape.trimEnd(),
      'export function f(s: Figure): bigint {',
      '  switch (s.kind) {',
      "    case 'circle':",
      '      return s.r',
      "    case 'circle':",
      '      return 0n',
      "    case 'square':",
      '      return s.side',
      '  }',
      '}',
    ),
    diagnostics: ['S126:8:5'],
  },
  {
    name: 'S126 for a case that names no tag',
    source: lines(
      shape.trimEnd(),
      'export function f(s: Figure): bigint {',
      '  switch (s.kind) {',
      "    case 'circle':",
      '      return s.r',
      '    case s.kind:',
      '      return 0n',
      '    default:',
      '      return 1n',
      '  }',
      '}',
    ),
    diagnostics: ['S126:8:5'],
  },
  {
    name: 'S105 for ?. on a record',
    source: lines(point.trimEnd(), 'export function f(p: Point): bigint {', '  return p?.x', '}'),
    diagnostics: ['S105:6:10'],
  },
  {
    name: 'S105 for null without an expected nullable type',
    source: lines('export function f(a: bigint): bigint {', '  const z = null', '  return a', '}'),
    diagnostics: ['S105:2:13'],
  },
  {
    name: 'S107 for comparing a nullable with a bigint',
    source: lines('export function f(x: bigint | null): boolean {', '  return x === 1n', '}'),
    diagnostics: ['S107:2:10'],
  },
]

test.each(positioned)('$name', ({ source, diagnostics }) => {
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

test('a narrowed result copied into a const keeps the plain result type, so the copy can be tested again', () => {
  const r = { kind: 'var', name: 'r' } as const
  const q = { kind: 'var', name: 'q' } as const
  const source = lines(
    resultImport.trimEnd(),
    'export function f(r: Result<bigint, bigint>): bigint {',
    '  if (r.ok) {',
    '    const q = r',
    '    return q.ok ? q.value + r.value : 0n',
    '  }',
    '  return r.error',
    '}',
  )
  expect(bodyOf(source, 'f')).toStrictEqual({
    kind: 'matchResult',
    on: 'r',
    ok: {
      kind: 'let',
      name: 'q',
      type: { kind: 'result', value: { kind: 'int' }, error: { kind: 'int' } },
      value: r,
      body: {
        kind: 'matchResult',
        on: 'q',
        ok: { kind: 'bin', op: 'add', left: { kind: 'field', record: q, name: 'value' }, right: { kind: 'field', record: r, name: 'value' } },
        err: int('0'),
      },
    },
    err: { kind: 'field', record: r, name: 'error' },
  })
})

test('a test on another variable inside a narrowed branch keeps the outer narrowing', () => {
  const r = { kind: 'var', name: 'r' } as const
  const t = { kind: 'var', name: 't' } as const
  const source = lines(
    resultImport.trimEnd(),
    shape.trimEnd(),
    'export function f(s: Figure, t: Figure, r: Result<bigint, bigint>): bigint {',
    "  if (s.kind === 'circle') {",
    "    if (t.kind === 'square') {",
    '      return r.ok ? s.r + t.side + r.value : s.r - r.error',
    '    }',
    '    return s.r',
    '  }',
    '  return 0n',
    '}',
  )
  const sr = { kind: 'field', record: s, name: 'r' } as const
  expect(bodyOf(source, 'f')).toStrictEqual({
    kind: 'match',
    on: 's',
    union: 'Figure',
    arms: [
      {
        tag: 'circle',
        body: {
          kind: 'match',
          on: 't',
          union: 'Figure',
          arms: [
            {
              tag: 'square',
              body: {
                kind: 'matchResult',
                on: 'r',
                ok: {
                  kind: 'bin',
                  op: 'add',
                  left: { kind: 'bin', op: 'add', left: sr, right: { kind: 'field', record: t, name: 'side' } },
                  right: { kind: 'field', record: r, name: 'value' },
                },
                err: { kind: 'bin', op: 'sub', left: sr, right: { kind: 'field', record: r, name: 'error' } },
              },
            },
          ],
          default: sr,
        },
      },
    ],
    default: int('0'),
  })
})

const circleArm = (signature: string, value: string, otherwise: string) =>
  lines(`export function f(${signature} {`, `  return s.kind === 'circle' ? ${value} : ${otherwise}`, '}')

test.each([
  { name: 'arithmetic and negation', source: lines(shape.trimEnd(), circleArm('s: Figure): bigint', 's.r * 2n - -s.r', '0n')) },
  { name: '&&, || and a comparison', source: lines(shape.trimEnd(), circleArm('s: Figure): boolean', 's.r > 0n && (s.r < 9n || s.r === 5n)', 'false')) },
  { name: 'a negated test', source: lines(shape.trimEnd(), circleArm('s: Figure): boolean', '!(s.r > 0n)', 'false')) },
  { name: 'record fields', source: lines(shape.trimEnd(), point.trimEnd(), circleArm('s: Figure): Point', '{ x: s.r, y: s.r }', '{ x: 0n, y: 0n }')) },
  {
    name: 'a cast',
    source: lines(
      "import type { Brand } from '@zodac/stdlib'",
      "export type Id = Brand<bigint, 'Id'>",
      shape.trimEnd(),
      circleArm('s: Figure): Id', '(s.r as Id)', '(0n as Id)'),
    ),
  },
  { name: 'a nested ?:', source: lines(shape.trimEnd(), circleArm('s: Figure): bigint', '(s.r > 0n ? s.r : 0n - s.r)', '0n')) },
  {
    name: 'a reduce callback and its init',
    source: lines(shape.trimEnd(), circleArm('s: Figure, xs: readonly bigint[]): bigint', 'xs.reduce((acc, x) => acc + x * s.r, s.r)', '0n')),
  },
  {
    name: 'a reduce block body',
    source: lines(
      shape.trimEnd(),
      circleArm('s: Figure, xs: readonly bigint[]): bigint', 'xs.reduce((acc, x) => {\n    const y = x * s.r\n    return acc + y\n  }, 0n)', '0n'),
    ),
  },
  {
    name: '/ and % by a NonZero',
    source: lines("import type { NonZero } from '@zodac/stdlib'", shape.trimEnd(), circleArm('s: Figure, d: NonZero): bigint', 's.r / d + s.r % d', '0n')),
  },
  {
    name: 'divide',
    source: lines(
      "import { type DivisionByZero, type Result, divide } from '@zodac/stdlib'",
      shape.trimEnd(),
      circleArm('s: Figure): Result<bigint, DivisionByZero>', 'divide(s.r, s.r)', 'divide(0n, 1n)'),
    ),
  },
  {
    name: 'nonZero',
    source: lines("import { type NonZero, nonZero } from '@zodac/stdlib'", shape.trimEnd(), circleArm('s: Figure): NonZero | null', 'nonZero(s.r)', 'null')),
  },
  {
    name: 'ok and err',
    source: lines(
      "import { type Result, err, ok } from '@zodac/stdlib'",
      shape.trimEnd(),
      circleArm('s: Figure): Result<bigint, bigint>', '(s.r > 0n ? ok(s.r) : err(s.r))', 'err(0n)'),
    ),
  },
  {
    name: 'a call argument',
    source: lines(shape.trimEnd(), 'export function g(a: bigint): bigint {', '  return a', '}', circleArm('s: Figure): bigint', 'g(s.r)', '0n')),
  },
  { name: 'the fallback of ??', source: lines(shape.trimEnd(), circleArm('s: Figure, x: bigint | null): bigint', '(x ?? s.r)', '0n')) },
  {
    name: 'a null test',
    source: lines(shape.trimEnd(), circleArm('s: Figure, x: bigint | null): bigint', '(x === null ? s.r : x + s.r)', '0n')),
  },
  {
    name: 'an if statement and a const',
    source: lines(
      shape.trimEnd(),
      'export function f(s: Figure): bigint {',
      "  if (s.kind !== 'circle') {",
      '    return 0n',
      '  }',
      '  const y = s.r',
      '  if (y > 0n) {',
      '    return s.r',
      '  }',
      '  return y - s.r',
      '}',
    ),
  },
  {
    name: 'a result narrowing in a reduce callback',
    source: lines(
      resultImport.trimEnd(),
      'export function f(r: Result<bigint, bigint>, xs: readonly bigint[]): bigint {',
      '  return r.ok ? xs.reduce((acc, x) => acc + x * r.value, r.value) : -r.error',
      '}',
    ),
  },
])('a narrowing reaches a field read inside $name', ({ source }) => {
  expect(foundAt(compileSource(source))).toStrictEqual([])
})

test.each([
  { name: '(s).r in a narrowed arm takes the plain record-field path', value: "s.kind === 'circle' ? (s).r : 0n", diagnostics: ['S112:5:32'] },
  { name: '(s).kind is not a tag test', value: "(s).kind === 'circle' ? 1n : 0n", diagnostics: ['S112:5:10', 'S115:5:23'] },
  { name: 's?.kind is not a tag test', value: "s?.kind === 'circle' ? 1n : 0n", diagnostics: ['S105:5:10', 'S115:5:22'] },
])('$name', ({ value, diagnostics }) => {
  const source = lines(shape.trimEnd(), 'export function f(s: Figure): bigint {', `  return ${value}`, '}')
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

test('r?.ok is not an ok test', () => {
  const source = lines(resultImport.trimEnd(), 'export function f(r: Result<bigint, bigint>): bigint {', '  return r?.ok ? 1n : 0n', '}')
  expect(foundAt(compileSource(source))).toStrictEqual(['S105:3:10'])
})

test.each([
  {
    name: 'a const',
    body: ["  if (s.kind === 'circle') {", '    const s = t', "    return s.kind === 'circle' ? s.r : 0n", '  }', '  return 0n'],
    diagnostics: ['S116:6:11'],
  },
  {
    name: 'a reduce accumulator',
    body: ["  if (s.kind === 'circle') {", "    return xs.reduce((s, x) => (s.kind === 'circle' ? t : s), t)", '  }', '  return t'],
    diagnostics: ['S116:6:23'],
  },
])('$name that rebinds a narrowed name after S116 starts unnarrowed', ({ body, diagnostics }) => {
  const result = body.at(-1) === '  return t' ? 'Figure' : 'bigint'
  const source = lines(shape.trimEnd(), `export function f(s: Figure, t: Figure, xs: readonly bigint[]): ${result} {`, ...body, '}')
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

const commonField = (first: string, second: string) =>
  lines(
    "import type { Brand, Result } from '@zodac/stdlib'",
    "export type Id = Brand<bigint, 'Id'>",
    "export type Code = Brand<bigint, 'Code'>",
    'export type U =',
    `  | { readonly kind: 'a'; readonly v: ${first} }`,
    `  | { readonly kind: 'b'; readonly v: ${second} }`,
    'export function f(u: U): bigint {',
    '  const w = u.v',
    '  return 0n',
    '}',
  )

test.each([
  ['bigint', 'bigint', []],
  ['bigint | null', 'bigint | null', []],
  ['readonly bigint[]', 'readonly bigint[]', []],
  ['Id', 'Id', []],
  ['Result<bigint, boolean>', 'Result<bigint, boolean>', []],
  ['bigint', 'boolean', ['S112:8:13']],
  ['bigint', 'bigint | null', ['S112:8:13']],
  ['bigint | null', 'boolean | null', ['S112:8:13']],
  ['readonly bigint[]', 'readonly boolean[]', ['S112:8:13']],
  ['Id', 'Code', ['S112:8:13']],
  ['Id', 'bigint', ['S112:8:13']],
  ['Result<bigint, bigint>', 'Result<bigint, boolean>', ['S112:8:13']],
  ['Result<bigint, bigint>', 'Result<boolean, bigint>', ['S112:8:13']],
] as const)('a field every variant has as %s and %s is readable outside an arm only when the types are equal', (first, second, diagnostics) => {
  expect(foundAt(compileSource(commonField(first, second)))).toStrictEqual(diagnostics)
})

// TypeScript reports a wrong argument count as S100, so only a spread tuple reaches the subset check with a count the library function does not take.
test.each([
  { call: 'ok(...none, 1n)', result: 'Result<bigint, bigint>' },
  { call: 'ok(...none, ...one)', result: 'Result<bigint, bigint>' },
  { call: 'err(...none, 1n)', result: 'Result<bigint, bigint>' },
  { call: 'divide(...two)', result: 'Result<bigint, DivisionByZero>' },
  { call: 'divide(...none, 1n, 2n)', result: 'Result<bigint, DivisionByZero>' },
  { call: 'remainder(...two)', result: 'Result<bigint, DivisionByZero>' },
  { call: 'remainder(...none, ...none, ...two)', result: 'Result<bigint, DivisionByZero>' },
  { call: 'nonZero(...none, 1n)', result: 'NonZero | null' },
])('$call is S112 at the call, without compiling its arguments', ({ call, result }) => {
  const source = lines(
    "import { type DivisionByZero, type NonZero, type Result, divide, err, nonZero, ok, remainder } from '@zodac/stdlib'",
    `export function f(none: readonly [], one: readonly [bigint], two: readonly [bigint, bigint]): ${result} {`,
    `  return ${call}`,
    '}',
  )
  expect(foundAt(compileSource(source)).filter((d) => d.split(':')[1] === '3')).toStrictEqual(['S112:3:10'])
})

const collectionImport = lines(
  "import { type OrderedMap, elementAt, emptyMap, entries, equals, get, length, range, remove, set, size, slice, sortBy } from '@zodac/stdlib'",
)
const xs = { kind: 'var', name: 'xs' } as const
const ys = { kind: 'var', name: 'ys' } as const
const m = { kind: 'var', name: 'm' } as const
const k = { kind: 'var', name: 'k' } as const
const v = { kind: 'var', name: 'v' } as const
const e = { kind: 'var', name: 'e' } as const

const collection = (signature: string, value: string, before: readonly string[] = []) =>
  lines(collectionImport.trimEnd(), point.trimEnd(), ...before, `export function f(${signature} {`, `  return ${value}`, '}')

const accepted: readonly { readonly name: string; readonly source: string; readonly body: AstExpr }[] = [
  {
    name: 'map',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.map((x) => x * 2n)'),
    body: { kind: 'map', array: xs, item: 'x', body: { kind: 'bin', op: 'mul', left: x, right: int('2') } },
  },
  {
    name: 'filter with a block body',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.filter((x) => {\n    return x > 0n\n  })'),
    body: { kind: 'filter', array: xs, item: 'x', body: { kind: 'cmp', op: 'gt', left: x, right: int('0') } },
  },
  {
    name: 'concat',
    source: collection('xs: readonly bigint[], ys: readonly bigint[]): readonly bigint[]', 'xs.concat(ys)'),
    body: { kind: 'concat', left: xs, right: ys },
  },
  { name: 'length', source: collection('xs: readonly bigint[]): bigint', 'length(xs)'), body: { kind: 'length', array: xs } },
  {
    name: 'elementAt',
    source: collection('xs: readonly bigint[], k: bigint): bigint | null', 'elementAt(xs, k)'),
    body: { kind: 'elementAt', array: xs, index: k },
  },
  {
    name: 'slice',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'slice(xs, 1n, -1n)'),
    body: { kind: 'slice', array: xs, start: int('1'), end: { kind: 'bin', op: 'sub', left: int('0'), right: int('1') } },
  },
  { name: 'range', source: collection('k: bigint): readonly bigint[]', 'range(0n, k)'), body: { kind: 'range', start: int('0'), end: k } },
  {
    name: 'sortBy',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'sortBy(xs, (x) => 0n - x)'),
    body: { kind: 'sortBy', array: xs, item: 'x', key: { kind: 'bin', op: 'sub', left: int('0'), right: x } },
  },
  {
    name: 'equals on records',
    source: collection('a: Point, b: Point): boolean', 'equals(a, b)'),
    body: { kind: 'equals', type: { kind: 'record', name: 'Point' }, left: a, right: b },
  },
  {
    name: 'equals with null on the right, typed with the nullable both share',
    source: collection('a: bigint | null): boolean', 'equals(a, null)'),
    body: { kind: 'equals', type: { kind: 'nullable', inner: { kind: 'int' } }, left: a, right: { kind: 'null' } },
  },
  { name: 'emptyMap', source: collection('k: bigint): OrderedMap<bigint>', 'emptyMap()'), body: { kind: 'emptyMap', value: { kind: 'int' } } },
  { name: 'get', source: collection('m: OrderedMap<Point>, k: bigint): Point | null', 'get(m, k)'), body: { kind: 'get', map: m, key: k } },
  {
    name: 'set on an emptyMap that takes the expected type',
    source: collection('k: bigint, v: Point): OrderedMap<Point>', 'set(emptyMap(), k, v)'),
    body: { kind: 'set', map: { kind: 'emptyMap', value: { kind: 'record', name: 'Point' } }, key: k, value: v },
  },
  { name: 'remove', source: collection('m: OrderedMap<bigint>, k: bigint): OrderedMap<bigint>', 'remove(m, k)'), body: { kind: 'remove', map: m, key: k } },
  { name: 'size', source: collection('m: OrderedMap<bigint>): bigint', 'size(m)'), body: { kind: 'size', map: m } },
  {
    name: 'entries, with key and value read as plain fields',
    source: collection('m: OrderedMap<bigint>): readonly bigint[]', 'entries(m).map((e) => e.key + e.value)'),
    body: {
      kind: 'map',
      array: { kind: 'entries', map: m },
      item: 'e',
      body: { kind: 'bin', op: 'add', left: { kind: 'field', record: e, name: 'key' }, right: { kind: 'field', record: e, name: 'value' } },
    },
  },
  {
    name: 'a callback calling an earlier function',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.map((x) => g(x))', ['export function g(a: bigint): bigint {', '  return a', '}']),
    body: { kind: 'map', array: xs, item: 'x', body: { kind: 'call', fn: 'g', args: [x] } },
  },
  {
    name: 'a map body that takes the expected element type',
    source: collection('xs: readonly bigint[]): readonly (bigint | null)[]', 'xs.map((x) => null)'),
    body: { kind: 'map', array: xs, item: 'x', body: { kind: 'null' } },
  },
]

// The JSON text, not only the structure: the Lean reader takes the keys in the order the schema gives them.
test.each(accepted)('$name compiles to its node, with its keys in schema order', ({ source, body }) => {
  expect(JSON.stringify(bodyOf(source, 'f'), null, 1)).toBe(JSON.stringify(body, null, 1))
})

const collectionRejections: readonly { readonly name: string; readonly source: string; readonly diagnostics: readonly string[] }[] = [
  {
    name: 'S108 for map on an OrderedMap, which is not an array in the subset',
    source: collection('m: OrderedMap<bigint>): readonly bigint[]', 'm.map((e) => e.key)'),
    diagnostics: ['S108:7:10'],
  },
  {
    name: 'S108 for concat on an OrderedMap',
    source: collection('m: OrderedMap<bigint>): OrderedMap<bigint>', 'm.concat(m)'),
    diagnostics: ['S108:7:10'],
  },
  {
    name: 'S108 for a callback that is not an inline arrow',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.map(g)', ['export function g(a: bigint): bigint {', '  return a', '}']),
    diagnostics: ['S108:10:10'],
  },
  {
    name: 'S108 for a map callback that takes the index',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.map((x, i) => x)'),
    diagnostics: ['S108:7:10'],
  },
  {
    name: 'S108 for a filter callback with a type predicate',
    source: collection('xs: readonly (bigint | null)[]): readonly bigint[]', 'xs.filter((x): x is bigint => x !== null)'),
    diagnostics: ['S108:7:10'],
  },
  {
    name: 'S108 for a sortBy key that is not an inline arrow',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'sortBy(xs, g)', ['export function g(a: bigint): bigint {', '  return a', '}']),
    diagnostics: ['S108:10:10'],
  },
  {
    name: 'S106 for a filter body that is not a boolean',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.filter((x) => x)'),
    diagnostics: ['S106:7:27'],
  },
  {
    name: 'S112 for equals on a bigint and a nullable bigint',
    source: collection('a: bigint, b: bigint | null): boolean', 'equals(a, b)'),
    diagnostics: ['S112:7:10'],
  },
  {
    name: 'S112 for elementAt on an array of nullable elements',
    source: collection('xs: readonly (bigint | null)[]): bigint | null', 'elementAt(xs, 0n)'),
    diagnostics: ['S112:7:10'],
  },
  {
    name: 'S112 for concat of a single element, which JavaScript appends',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.concat(1n)'),
    diagnostics: ['S112:7:10'],
  },
  {
    name: 'S112 for concat of two arrays',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.concat(xs, xs)'),
    diagnostics: ['S112:7:10'],
  },
  {
    name: 'S112 for emptyMap without an expected map type',
    source: collection('k: bigint): bigint', 'size(emptyMap())'),
    diagnostics: ['S112:7:15'],
  },
  {
    name: 'S112 for set of a nullable value, which TypeScript accepts by widening the map type',
    source: collection('m: OrderedMap<bigint>, k: bigint, v: bigint | null): bigint', 'size(set(m, k, v))'),
    diagnostics: ['S112:7:15'],
  },
  {
    name: 'S116 for a map callback parameter that shadows a parameter',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.map((xs) => 1n)'),
    diagnostics: ['S116:7:18'],
  },
  {
    name: 'S112 for length of an OrderedMap, which size reads',
    source: collection('m: OrderedMap<bigint>): bigint', 'length(m)'),
    diagnostics: ['S112:7:10'],
  },
  {
    name: 'S127 for .length on an array',
    source: collection('xs: readonly bigint[]): bigint', '0n\n}\nexport function g(xs: readonly bigint[]): bigint {\n  const n = xs.length\n  return 0n'),
    diagnostics: ['S127:10:13'],
  },
  {
    name: 'S127 for an element access',
    source: collection('xs: readonly bigint[]): bigint', '0n\n}\nexport function g(xs: readonly bigint[]): bigint {\n  const y = xs[0]\n  return 0n'),
    diagnostics: ['S127:10:13'],
  },
  {
    name: 'S107 for === on arrays',
    source: collection('xs: readonly bigint[], ys: readonly bigint[]): boolean', 'xs === ys'),
    diagnostics: ['S107:7:10'],
  },
]

test.each(collectionRejections)('$name', ({ source, diagnostics }) => {
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

const intType = { kind: 'int' } as const
const letOf = (name: string, type: unknown, value: unknown) => (body: unknown) => ({ kind: 'let', name, type, value, body })
const named = (name: string) => ({ kind: 'var', name }) as const
const bin = (op: string, left: unknown, right: unknown) => ({ kind: 'bin', op, left, right })
const fieldOf = (record: unknown, name: string) => ({ kind: 'field', record, name })

// The JSON text, so the key order the Lean reader depends on is checked too.
function sameJson(actual: unknown, expected: unknown): void {
  expect(JSON.stringify(actual, null, 1)).toBe(JSON.stringify(expected, null, 1))
}

// The accumulator reads in a fold body that no let, fold or callback inside it binds: with several accumulators these would read the
// value from before the loop, so every one must have been replaced by a read of the loop state.
function freeReads(node: unknown, names: ReadonlySet<string>): readonly string[] {
  if (typeof node !== 'object' || node === null) return []
  if (Array.isArray(node)) return node.flatMap((child: unknown) => freeReads(child, names))
  const entries: readonly (readonly [string, unknown])[] = Object.entries(node)
  const at = (key: string): unknown => entries.find(([name]) => name === key)?.[1]
  const kind = at('kind')
  const name = at('name')
  if (kind === 'var' && typeof name === 'string') return names.has(name) ? [name] : []
  const binders = kind === 'let' ? [name] : kind === 'fold' ? [at('acc'), at('item')] : ['map', 'filter', 'sortBy'].includes(String(kind)) ? [at('item')] : []
  const inner = new Set([...names].filter((candidate) => !binders.includes(candidate)))
  return entries.flatMap(([key, child]) => freeReads(child, key === 'body' || (key === 'key' && kind === 'sortBy') ? inner : names))
}

// Every fold over a loop state, with the accumulator names its init record holds.
function stateFolds(node: unknown): readonly { readonly body: unknown; readonly names: ReadonlySet<string> }[] {
  if (typeof node !== 'object' || node === null) return []
  if (Array.isArray(node)) return node.flatMap((child: unknown) => stateFolds(child))
  const entries: readonly (readonly [string, unknown])[] = Object.entries(node)
  const at = (key: string): unknown => entries.find(([name]) => name === key)?.[1]
  const nested = entries.flatMap(([, child]) => stateFolds(child))
  const acc = at('acc')
  if (at('kind') !== 'fold' || typeof acc !== 'string' || !/^loop\d+__state$/.test(acc)) return nested
  const init = JSON.stringify(at('init'))
  const names = new Set([...init.matchAll(/"name":"([A-Za-z0-9_]+?)__loop\d+"/g)].map((match) => match[1] ?? ''))
  return [{ body: at('body'), names }, ...nested]
}

function expectNoFreeAccumulatorReads(module: AstModule): void {
  const folds = module.functions.flatMap((fn) => stateFolds(fn.body))
  expect(folds.length).toBeGreaterThan(0)
  for (const fold of folds) expect(freeReads(fold.body, fold.names)).toStrictEqual([])
}

test('a loop with one accumulator is a let of a fold that rebinds it, and += is bin with the accumulator', () => {
  const source = lines(
    'export function total(xs: readonly bigint[]): bigint {',
    '  let sum = 0n',
    '  for (const x of xs) {',
    '    const doubled = x * 2n',
    '    sum += doubled',
    '  }',
    '  return sum',
    '}',
  )
  const body = { kind: 'let', name: 'doubled', type: intType, value: bin('mul', x, int('2')), body: bin('add', named('sum'), named('doubled')) }
  const fold = { kind: 'fold', array: xs, init: named('sum'), acc: 'sum', item: 'x', body }
  const module = moduleOf(source)
  expect(module.types).toStrictEqual([])
  sameJson(module.functions[0]?.body, letOf('sum', intType, int('0'))(letOf('sum', intType, fold)(named('sum'))))
})

test('a loop with two accumulators folds over a generated record, and an assignment before the end of its path is a let', () => {
  const source = lines(
    'export function stats(xs: readonly bigint[]): bigint {',
    '  let count = 0n',
    '  let sum = 0n',
    '  for (const x of xs) {',
    '    sum = sum + x',
    '    if (sum > count) {',
    '      count -= 1n',
    '    }',
    '  }',
    '  return sum - count',
    '}',
  )
  const state = named('loop1__state')
  const record = (count: unknown, sum: unknown) => ({
    kind: 'record',
    type: 'stats__loop1',
    fields: [
      { name: 'count__loop1', value: count },
      { name: 'sum__loop1', value: sum },
    ],
  })
  const count = fieldOf(state, 'count__loop1')
  const body = letOf(
    'sum',
    intType,
    bin('add', fieldOf(state, 'sum__loop1'), x),
  )({
    kind: 'if',
    cond: { kind: 'cmp', op: 'gt', left: named('sum'), right: count },
    then: record(bin('sub', count, int('1')), named('sum')),
    else: record(count, named('sum')),
  })
  const fold = { kind: 'fold', array: xs, init: record(named('count'), named('sum')), acc: 'loop1__state', item: 'x', body }
  const unpacked = letOf('count', intType, count)(letOf('sum', intType, fieldOf(state, 'sum__loop1'))(bin('sub', named('sum'), named('count'))))
  const module = moduleOf(source)
  sameJson(module.types, [
    {
      kind: 'record',
      name: 'stats__loop1',
      fields: [
        { name: 'count__loop1', type: intType },
        { name: 'sum__loop1', type: intType },
      ],
    },
  ])
  sameJson(
    module.functions[0]?.body,
    letOf('count', intType, int('0'))(letOf('sum', intType, int('0'))(letOf('loop1__state', { kind: 'record', name: 'stats__loop1' }, fold)(unpacked))),
  )
  expectNoFreeAccumulatorReads(module)
})

test('a loop over range() folds over the range node', () => {
  const source = lines(
    "import { range } from '@zodac/stdlib'",
    'export function squares(n: bigint): bigint {',
    '  let total = 0n',
    '  for (const i of range(1n, n)) {',
    '    total = total + i * i',
    '  }',
    '  return total',
    '}',
  )
  const i = named('i')
  const range = { kind: 'range', start: int('1'), end: named('n') }
  const fold = { kind: 'fold', array: range, init: named('total'), acc: 'total', item: 'i', body: bin('add', named('total'), bin('mul', i, i)) }
  sameJson(bodyOf(source, 'squares'), letOf('total', intType, int('0'))(letOf('total', intType, fold)(named('total'))))
})

test('loop records follow the source types in function order and then loop order, with fields in declaration order', () => {
  const source = lines(
    point.trimEnd(),
    'export function g(xs: readonly bigint[]): bigint {',
    '  let a = 0n',
    '  let b = 0n',
    '  let c = 0n',
    '  for (const x of xs) {',
    '    c = c + x',
    '  }',
    '  for (const x of xs) {',
    '    a = a + x',
    '    b = b + c',
    '  }',
    '  for (const x of xs) {',
    '    b = b * x',
    '    a = a - x',
    '  }',
    '  return a + b + c',
    '}',
    'export function f(xs: readonly bigint[]): bigint {',
    '  let p = 0n',
    '  let q = 0n',
    '  for (const x of xs) {',
    '    p = p + x',
    '    q = q + 1n',
    '  }',
    '  return p * q',
    '}',
  )
  const module = moduleOf(source)
  expect(module.types.map((decl) => decl.name)).toStrictEqual(['Point', 'g__loop2', 'g__loop3', 'f__loop1'])
  expect(module.types[2]).toStrictEqual({
    kind: 'record',
    name: 'g__loop3',
    fields: [
      { name: 'a__loop3', type: intType },
      { name: 'b__loop3', type: intType },
    ],
  })
  expect(JSON.stringify(module.functions[0]?.body)).toContain('"right":{"kind":"var","name":"c"}')
  expectNoFreeAccumulatorReads(module)
})

test('a null test on an accumulator held in the loop record narrows a let of its current value', () => {
  const source = lines(
    'export function f(xs: readonly bigint[]): bigint {',
    '  let top: bigint | null = null',
    '  let seen = 0n',
    '  for (const x of xs) {',
    '    seen = seen + 1n',
    '    top = top === null ? x : top + x',
    '  }',
    '  return seen',
    '}',
  )
  const state = named('loop1__state')
  const nullableInt = { kind: 'nullable', inner: intType }
  const top = letOf('top', nullableInt, fieldOf(state, 'top__loop1'))({ kind: 'ifNull', value: named('top'), then: x, else: bin('add', named('top'), x) })
  const body = letOf(
    'seen',
    intType,
    bin('add', fieldOf(state, 'seen__loop1'), int('1')),
  )({
    kind: 'record',
    type: 'f__loop1',
    fields: [
      { name: 'top__loop1', value: top },
      { name: 'seen__loop1', value: named('seen') },
    ],
  })
  const init = {
    kind: 'record',
    type: 'f__loop1',
    fields: [
      { name: 'top__loop1', value: named('top') },
      { name: 'seen__loop1', value: named('seen') },
    ],
  }
  const fold = { kind: 'fold', array: xs, init, acc: 'loop1__state', item: 'x', body }
  const unpacked = letOf('top', nullableInt, fieldOf(state, 'top__loop1'))(letOf('seen', intType, fieldOf(state, 'seen__loop1'))(named('seen')))
  const loop = letOf('loop1__state', { kind: 'record', name: 'f__loop1' }, fold)(unpacked)
  const module = moduleOf(source)
  sameJson(module.functions[0]?.body, letOf('top', nullableInt, { kind: 'null' })(letOf('seen', intType, int('0'))(loop)))
  expectNoFreeAccumulatorReads(module)
})

test('with one accumulator, an if testing it for null is ifNull on the fold accumulator', () => {
  const source = lines(
    'export function f(xs: readonly bigint[]): bigint | null {',
    '  let top: bigint | null = null',
    '  for (const x of xs) {',
    '    if (top === null) {',
    '      top = x',
    '    } else {',
    '      top = top > x ? top : x',
    '    }',
    '  }',
    '  return top',
    '}',
  )
  const top = named('top')
  const nullableInt = { kind: 'nullable', inner: intType }
  const body = { kind: 'ifNull', value: top, then: x, else: { kind: 'if', cond: { kind: 'cmp', op: 'gt', left: top, right: x }, then: top, else: x } }
  const fold = { kind: 'fold', array: xs, init: top, acc: 'top', item: 'x', body }
  sameJson(bodyOf(source, 'f'), letOf('top', nullableInt, { kind: 'null' })(letOf('top', nullableInt, fold)(top)))
})

const sumLoop = (...body: readonly string[]) =>
  lines('export function f(xs: readonly bigint[], a: bigint): bigint {', '  let sum = 0n', '  for (const x of xs) {', ...body, '  }', '  return sum', '}')

test.each([
  { name: 'return inside a loop is S103', source: sumLoop('    sum = sum + x', '    return x'), diagnostics: ['S103:5:5'] },
  { name: 'break inside a loop is S103', source: sumLoop('    sum = sum + x', '    break'), diagnostics: ['S103:5:5'] },
  { name: 'continue inside a loop is S103', source: sumLoop('    if (x > 0n) {', '      continue', '    }', '    sum = sum + x'), diagnostics: ['S103:5:7'] },
  { name: 'a loop inside a loop is S103', source: sumLoop('    for (const y of xs) {', '      sum = sum + y', '    }'), diagnostics: ['S103:4:5'] },
  {
    name: 'a loop in a callback inside a loop is S103',
    source: sumLoop('    sum = sum + xs.reduce((acc, y) => {', '      for (const z of xs) {', '        a = z', '      }', '      return acc + y', '    }, 0n)'),
    diagnostics: ['S103:5:7'],
  },
  { name: 'assigning a parameter in a loop is S109', source: sumLoop('    sum = sum + x', '    a = x'), diagnostics: ['S109:5:5'] },
  { name: 'a callback parameter shadowing an accumulator is S116', source: sumLoop('    sum = xs.reduce((sum, y) => sum + y, x)'), diagnostics: ['S116:4:22'] },
  {
    name: 'the loop variable shadowing a parameter is S116',
    source: sumLoop('    sum = sum + a').replace('const x of', 'const a of'),
    diagnostics: ['S116:3:14'],
  },
  { name: '/= on an accumulator is S112', source: sumLoop('    sum /= 2n'), diagnostics: ['S112:4:5'] },
  { name: 'a let inside a loop body is S102', source: sumLoop('    let y = x', '    sum = sum + y'), diagnostics: ['S102:4:5'] },
  { name: 'a let loop variable is S112', source: sumLoop('    sum = sum + x').replace('const x of', 'let x of'), diagnostics: ['S112:3:8'] },
  {
    name: 'a let assigned outside its loop is S109',
    source: lines(
      'export function f(xs: readonly bigint[]): bigint {',
      '  let sum = 0n',
      '  sum = 1n',
      '  for (const x of xs) {',
      '    sum = sum + x',
      '  }',
      '  return sum',
      '}',
    ),
    diagnostics: ['S109:3:3'],
  },
  {
    name: 'a let updated only by a loop inside a callback is S102, and the assignment there is S109',
    source: lines(
      'export function f(xs: readonly bigint[]): bigint {',
      '  let sum = 0n',
      '  return xs.reduce((acc, x) => {',
      '    for (const y of xs) {',
      '      sum = sum + y',
      '    }',
      '    return acc + x',
      '  }, 0n) + sum',
      '}',
    ),
    diagnostics: ['S102:2:3', 'S109:5:7'],
  },
  {
    name: 'a loop that updates no accumulator is S112',
    source: lines('export function f(xs: readonly bigint[]): bigint {', '  for (const x of xs) {', '    const y = x + 1n', '  }', '  return 0n', '}'),
    diagnostics: ['S112:2:3'],
  },
  {
    name: 'a loop over an OrderedMap is S112',
    source: lines(
      collectionImport.trimEnd(),
      'export function f(m: OrderedMap<bigint>): bigint {',
      '  let sum = 0n',
      '  for (const e of m) {',
      '    sum = sum + e.value',
      '  }',
      '  return sum',
      '}',
    ),
    diagnostics: ['S112:4:19'],
  },
  {
    name: 'an if statement narrowing an accumulator held in the loop record is S112',
    source: lines(
      'export function f(xs: readonly bigint[]): bigint {',
      '  let top: bigint | null = null',
      '  let seen = 0n',
      '  for (const x of xs) {',
      '    seen = seen + 1n',
      '    if (top === null) {',
      '      top = x',
      '    } else {',
      '      top = top + x',
      '    }',
      '  }',
      '  return seen',
      '}',
    ),
    diagnostics: ['S112:6:9'],
  },
  {
    name: 'a statement after an if in a loop body is reported once, though both branches compile it',
    source: sumLoop('    if (x > 0n) {', '      sum = sum + x', '    }', '    sum %= 2n'),
    diagnostics: ['S112:7:5'],
  },
])('$name', ({ source, diagnostics }) => {
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})
