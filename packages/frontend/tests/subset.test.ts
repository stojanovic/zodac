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
    line: 2,
    source: lines('export function f(xs: readonly bigint[]): bigint {', '  for (const x of xs) {', '    return x', '  }', '  return 0n', '}'),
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
  { code: 'S116', line: 1, source: lines('export function f(a_b: bigint): bigint {', '  return a_b', '}') },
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

test.each(['unless', 'forall', 'local', 'sorry', 'rec', 'unsafe', 'nofun', 'casesOn', 'recOn', 'noConfusion', 'ctorIdx', 'none', 'some'])(
  'the Lean name %s is rejected as a name',
  (name) => {
    const result = compileSource(lines(`export function f(${name}: bigint): bigint {`, `  return ${name}`, '}'))
    expect(found(result)).toContain('S116:1')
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

test('reading .length of an array is S112', () => {
  expect(found(compileSource(lines('export function f(xs: readonly bigint[]): number {', '  return xs.length', '}')))).toStrictEqual(['S101:1', 'S112:2'])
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
const shape = lines('export type Shape =', "  | { readonly kind: 'circle'; readonly r: bigint }", "  | { readonly kind: 'square'; readonly side: bigint }")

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
  const source = lines(shape.trimEnd(), 'export function make(n: bigint): Shape {', "  return { side: n, kind: 'square' }", '}')
  expect(bodyOf(source, 'make')).toStrictEqual({
    kind: 'record',
    type: 'Shape',
    fields: [
      { name: 'kind', value: { kind: 'str', value: 'square' } },
      { name: 'side', value: { kind: 'var', name: 'n' } },
    ],
  })
})

test('a switch on the tag is match: each arm reads its variant, and a copy of the variable keeps the plain union type', () => {
  const source = lines(
    shape.trimEnd(),
    'export function area(s: Shape): bigint {',
    "  return s.kind === 'circle' ? s.r : 0n",
    '}',
    'export function size(s: Shape): bigint {',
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
    { kind: 'match', on: 's', union: 'Shape', arms: [{ tag: 'circle', body: { kind: 'field', record: s, name: 'r' } }], default: int('0') },
    {
      kind: 'match',
      on: 's',
      union: 'Shape',
      arms: [
        { tag: 'square', body: { kind: 'field', record: s, name: 'side' } },
        {
          tag: 'circle',
          body: {
            kind: 'let',
            name: 't',
            type: { kind: 'union', name: 'Shape' },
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
    'export function side(s: Shape): bigint {',
    "  if (s.kind !== 'square') {",
    '    return 0n',
    '  }',
    '  return s.side',
    '}',
  )
  expect(bodyOf(source, 'side')).toStrictEqual({
    kind: 'match',
    on: 's',
    union: 'Shape',
    arms: [{ tag: 'square', body: { kind: 'field', record: s, name: 'side' } }],
    default: int('0'),
  })
})

test('a field only some variants have is S112 outside their arm', () => {
  const source = lines(shape.trimEnd(), 'export function f(s: Shape): bigint {', "  return s.kind === 'circle' ? 0n : s.side", '}')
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
    'export function f(s: Shape, t: Shape, c: bigint): bigint {',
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
    '  | { readonly ok: true; readonly v: bigint }',
    '  | { readonly ok: false; readonly e: bigint }',
    'export function make(n: bigint): Outcome {',
    '  return n > 0n ? { ok: true, v: n } : { e: n, ok: false }',
    '}',
    'export function read(o: Outcome): bigint {',
    '  switch (o.ok) {',
    '    case true:',
    '      return o.v',
    '    case false:',
    '      return o.e',
    '  }',
    '}',
    'export function failed(o: Outcome): bigint {',
    '  return false === o.ok ? o.e : 0n',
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
          { name: 'ok', value: { kind: 'bool', value: true } },
          { name: 'v', value: n },
        ],
      },
      else: {
        kind: 'record',
        type: 'Outcome',
        fields: [
          { name: 'ok', value: { kind: 'bool', value: false } },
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
  const source = lines(shape.trimEnd(), 'export function radius(s: Shape): bigint {', "  return s.kind !== 'circle' ? 0n : s.r", '}')
  expect(bodyOf(source, 'radius')).toStrictEqual({
    kind: 'match',
    on: 's',
    union: 'Shape',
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
      'export function f(s: Shape): bigint {',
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
      'export function f(s: Shape): bigint {',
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
      'export function f(s: Shape): bigint {',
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
      'export function f(s: Shape): bigint {',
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
      'export function f(s: Shape): bigint {',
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
