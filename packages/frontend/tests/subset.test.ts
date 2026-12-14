import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'
import { type AstExpr, type CompileResult, compileFile, formatDiagnostic } from '../src/index.ts'

function compileSource(source: string, siblings: Readonly<Record<string, string>> = {}): CompileResult {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subset-'))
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

function bodyOf(source: string, name: string): AstExpr | undefined {
  const result = compileSource(source)
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  return result.module.functions.find((fn) => fn.name === name)?.body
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
  { code: 'S117', line: 2, source: lines('export function f(a: bigint): bigint {', '  const t = true', '  return a', '}') },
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

test.each(['unless', 'forall', 'local', 'sorry'])('the Lean keyword %s is rejected as a name', (name) => {
  const result = compileSource(lines(`export function f(${name}: bigint): bigint {`, `  return ${name}`, '}'))
  expect(found(result)).toContain('S116:1')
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
