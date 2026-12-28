import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import type { AstTypeDecl } from '../src/ast.ts'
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
  { code: 'S113', line: 1, source: lines("import type { T } from './lib.ts'", 'export function f(a: bigint): bigint {', '  return a', '}') },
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
  { name: 'a record field named until, a Lean token', source: lines('export type R = {', '  readonly until: bigint', '}'), at: 'S116:2' },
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
  { name: 'a computed side', predicate: 'n + 1n > 5n', at: 'S136:7:10' },
  { name: 'a negated parameter', predicate: '-n < 5n', at: 'S136:7:10' },
  { name: 'a boolean literal', predicate: 'n > 0n && true', at: 'S136:7:10' },
  { name: 'a comparison of booleans', predicate: '(n > 0n) === true', at: 'S136:7:10' },
])('a checked brand constructor is rejected with $name', ({ predicate, at }) => {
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

test.each(['n >= -100n', '-5n < n && !(n > -1n)', 'n === 0n || n !== -3n'])('a checked brand may compare with a negative literal: %s', (predicate) => {
  const source = lines(checkedPos.trimEnd(), 'export function pos(n: bigint): Pos | null {', `  return ${predicate} ? (n as Pos) : null`, '}')
  expect(foundAt(compileSource(source))).toStrictEqual([])
})

test('a callback body has the type it returns, not the type of its const', () => {
  const source = lines(
    "import { elementAt } from '@zodac/stdlib'",
    'export function f(xs: readonly bigint[], ks: readonly bigint[]): readonly bigint[] {',
    '  const found = ks.map((k) => {',
    '    const x = elementAt(xs, k)',
    '    const isOdd = k > 1n',
    '    if (x === null) return 0n',
    '    return isOdd ? x : k',
    '  })',
    '  return found.filter((x) => x > 0n)',
    '}',
  )
  expect(bodyOf(source, 'f')).toMatchObject({ kind: 'let', name: 'found', type: { kind: 'array', element: { kind: 'int' } } })
})

test.each([
  { where: 'a parameter', source: 'export function f(n: bigint, g: () => bigint): bigint {\n  return n + g()\n}\n', at: 'S137:1:33' },
  { where: 'a field', source: 'export type Clock = { readonly now: () => bigint }\n', at: 'S137:1:37' },
  { where: 'a result', source: 'export function f(n: bigint): () => bigint {\n  return () => n\n}\n', at: 'S137:1:31' },
])('a function type without a parameter in $where is S137, and nothing else', ({ source, at }) => {
  expect(foundAt(compileSource(source))).toStrictEqual([at])
})

test('a declared function without parameters compiles, and so does a call of it', () => {
  const source = lines(
    'export function dayMs(): bigint {',
    '  return 86400000n',
    '}',
    'export function daysToMs(days: bigint): bigint {',
    '  return days * dayMs()',
    '}',
    'export function allToMs(days: readonly bigint[]): readonly bigint[] {',
    '  return days.map((day) => day * dayMs())',
    '}',
  )
  expect(foundAt(compileSource(source))).toStrictEqual([])
  expect(bodyOf(source, 'dayMs')).toStrictEqual({ kind: 'int', value: '86400000' })
  expect(bodyOf(source, 'daysToMs')).toMatchObject({ kind: 'bin', op: 'mul', right: { kind: 'call', fn: 'dayMs', args: [] } })
})

test.each([
  {
    rejected: 'a field name',
    at: 'S116:2:31',
    source: [
      "export type Reason = { readonly kind: 'hold' } | { readonly kind: 'term'; readonly days: bigint }",
      'export type Wait = { readonly until: bigint; readonly reason: Reason }',
      'export function f(n: bigint): Wait {',
      "  return { until: n, reason: { kind: 'hold' } }",
      '}',
    ],
  },
  {
    rejected: 'a tag',
    at: 'S116:1:37',
    source: [
      "export type Rule = { readonly kind: 'none' } | { readonly kind: 'paid'; readonly fee: bigint }",
      'export function f(rule: Rule): bigint {',
      '  switch (rule.kind) {',
      "    case 'none':",
      '      return 0n',
      "    case 'paid':",
      '      return rule.fee',
      '  }',
      '}',
      'export function g(rule: Rule): bigint {',
      "  if (rule.kind === 'none') return 0n",
      '  return 1n',
      '}',
    ],
  },
  {
    rejected: 'a parameter name',
    at: 'S116:2:19',
    source: [
      'export type Wait = { readonly days: bigint }',
      'export function f(until: Wait | null): bigint {',
      '  return until === null ? 0n : 1n',
      '}',
      'export function g(n: bigint): bigint {',
      '  return f(null) + f({ days: n })',
      '}',
    ],
  },
])('only $rejected is reported, not the correct code that uses it', ({ source, at }) => {
  expect(foundAt(compileSource(lines(...source)))).toStrictEqual([at])
})

const twoNullable = 'export function f(a: bigint | null, b: bigint | null): bigint {'
const nullCase = (name: string, then: unknown, otherwise: unknown) => ({ kind: 'ifNull', value: { kind: 'var', name }, then, else: otherwise })
const [varA, varB] = [
  { kind: 'var', name: 'a' },
  { kind: 'var', name: 'b' },
]
const sumOfBoth = { kind: 'bin', op: 'add', left: varA, right: varB }
const zero = { kind: 'int', value: '0' }

test.each([
  { name: 'an || guard', body: ['  if (a === null || b === null) return 0n', '  return a + b'] },
  { name: 'an && branch', body: ['  if (a !== null && b !== null) return a + b', '  return 0n'] },
  { name: 'a negated ||', body: ['  if (!(a === null || b === null)) return a + b', '  return 0n'] },
  { name: 'a ?:', body: ['  return a === null || b === null ? 0n : a + b'] },
])('$name of two null checks narrows both names, as one check inside the other', ({ body }) => {
  expect(bodyOf(lines(twoNullable, ...body, '}'), 'f')).toMatchObject(nullCase('a', zero, nullCase('b', zero, sumOfBoth)))
})

test.each([
  { name: '&&', value: 'a !== null && a > 3n', whenNull: false },
  { name: '||', value: 'a === null || a > 3n', whenNull: true },
])('an operand after $name reads the name the one before it checked', ({ value, whenNull }) => {
  const source = lines('export function f(a: bigint | null): boolean {', `  return ${value}`, '}')
  const compared = { kind: 'cmp', op: 'gt', left: varA, right: { kind: 'int', value: '3' } }
  const answer = { kind: 'bool', value: true }
  const other = { kind: 'bool', value: false }
  expect(bodyOf(source, 'f')).toMatchObject(nullCase('a', { kind: 'bool', value: whenNull }, { kind: 'if', cond: compared, then: answer, else: other }))
})

test('null checks nobody reads the result of stay one condition', () => {
  const source = lines(twoNullable, '  if (a === null || b === null) return 0n', '  return 1n', '}')
  expect(bodyOf(source, 'f')).toMatchObject({ kind: 'if', cond: { kind: 'or' } })
})

test('the code both checks lead to is compiled for each, and may read and test the names again', () => {
  const read = lines(twoNullable, '  if (a === null || b === null) return a ?? 0n', '  return a + b', '}')
  expect(bodyOf(read, 'f')).toMatchObject(nullCase('a', { kind: 'coalesce' }, nullCase('b', varA, sumOfBoth)))
  const tested = lines(twoNullable, '  if (a !== null && b !== null) return a + b', '  if (a !== null) return a', '  return 0n', '}')
  expect(bodyOf(tested, 'f')).toMatchObject(nullCase('a', nullCase('a', zero, varA), nullCase('b', varA, sumOfBoth)))
})

test('a callback in code both checks lead to is lifted once for each type of what it captures', () => {
  const source = lines(
    'export function apply(f: (n: bigint) => bigint): bigint {',
    '  return f(1n)',
    '}',
    twoNullable,
    '  if (a === null || b === null) return apply((n) => n + (a ?? 0n))',
    '  return a + b',
    '}',
  )
  const result = compileSource(source)
  if (!result.ok) throw new Error('rejected')
  const lifted = result.module.functions.filter((fn) => fn.name.startsWith('f__lambda'))
  expect(lifted.map((fn) => fn.params[0]?.type.kind)).toStrictEqual(['nullable', 'int'])
})

test('a mistake in code both checks lead to is reported once', () => {
  const source = lines(twoNullable, '  if (a === null || b === null) return a == 1n ? 0n : 1n', '  return a + b', '}')
  expect(foundAt(compileSource(source))).toStrictEqual(['S107:2:40'])
})

test('a tag compared after a null check in one condition is a match inside the ifNull', () => {
  const source = lines(
    "export type Kind = { readonly kind: 'flat' } | { readonly kind: 'manual' }",
    'export function f(a: bigint | null, k: Kind): bigint {',
    "  if (a !== null && k.kind === 'flat') return a",
    '  return 0n',
    '}',
  )
  const matched = { kind: 'match', on: 'k', arms: [{ tag: 'flat', body: varA }], default: zero }
  expect(bodyOf(source, 'f')).toMatchObject(nullCase('a', zero, matched))
})

test('checks that would repeat the same code on more than 32 paths are S138', () => {
  const guards = (count: number) =>
    lines(twoNullable, ...Array.from({ length: count }, (_, i) => `  if (a !== null && b !== null && a > ${i}n) return a + b`), '  return 0n', '}')
  expect(foundAt(compileSource(guards(3)))).toStrictEqual([])
  expect(foundAt(compileSource(guards(4)))).toStrictEqual(['S138:5:7'])
})

test('a reduce that starts from a narrower value binds it at the accumulator type', () => {
  const start = { kind: 'let', name: 'init__fold', type: { kind: 'nullable', inner: { kind: 'int' } }, value: { kind: 'var', name: 'start' } }
  const source = lines(
    'export function f(xs: readonly bigint[], start: bigint): bigint | null {',
    '  return xs.reduce<bigint | null>((best, x) => (best === null ? x : best), start)',
    '}',
  )
  expect(bodyOf(source, 'f')).toMatchObject({ kind: 'fold', init: start })
  expect(bodyOf(source.replace(', start)', ', null)'), 'f')).toMatchObject({ kind: 'fold', init: { kind: 'null' } })
})

test('an array of nullable values takes plain ones too, and only those', () => {
  const array = (items: string) => lines('export function f(a: bigint, b: boolean): readonly (bigint | null)[] {', `  return [${items}]`, '}')
  expect(foundAt(compileSource(array('1n, null, a')))).toStrictEqual([])
  expect(foundAt(compileSource(array('...[a], null')))).toStrictEqual([])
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

test('a function calling itself with an argument that does not decrease is S131 at the call', () => {
  expect(foundAt(compileSource(lines('export function f(a: bigint): bigint {', '  return f(a)', '}')))).toStrictEqual(['S131:2:10'])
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

// Writing the rest of the body into both branches would double the ifs per if; joining writes each if once.
test.each([9, 20])('a loop body with %i sequential ifs compiles, with each if written once', (count) => {
  const ifs = Array.from({ length: count }, (_, i) => `    if (t > ${i}n) {\n      s += t\n    }`)
  const source = lines('export function f(ts: readonly bigint[]): bigint {', '  let s = 0n', '  for (const t of ts) {', ...ifs, '  }', '  return s', '}')
  expect(JSON.stringify(bodyOf(source, 'f')).match(/"kind":"if"/g)).toHaveLength(count)
})

test('an element access on a record is S112, since S127 names the array wrappers', () => {
  const source = lines(point.trimEnd(), 'export function f(p: Point): bigint {', "  return p['x']", '}')
  expect(foundAt(compileSource(source))).toStrictEqual(['S112:6:10'])
})

test('reading .length of an array is S127', () => {
  expect(found(compileSource(lines('export function f(xs: readonly bigint[]): number {', '  return xs.length', '}')))).toStrictEqual(['S101:1', 'S127:2'])
})

test('a lone spread of a value of the record type is an update with no fields, and a computed key is S114', () => {
  const spread = lines(point.trimEnd(), 'export function f(p: Point): Point {', '  return { ...p }', '}')
  const computed = lines(point.trimEnd(), 'export function f(p: Point): Point {', "  return { ['x']: p.x, y: p.y }", '}')
  sameJson(bodyOf(spread, 'f'), { kind: 'update', record: { kind: 'var', name: 'p' }, type: 'Point', fields: [] })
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

test('a record type that refers to itself is S131', () => {
  expect(foundAt(compileSource(lines('export type Chain = {', '  readonly next: Chain', '}')))).toStrictEqual(['S131:2:18'])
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

test('a negated literal is one literal', () => {
  const source = lines('export function k(a: bigint): bigint {', '  return a * -100n', '}')
  expect(bodyOf(source, 'k')).toStrictEqual({ kind: 'bin', op: 'mul', left: a, right: { kind: 'int', value: '-100' } })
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
      right: int('0'),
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
  { name: 's?.kind is not a tag test', value: "s?.kind === 'circle' ? 1n : 0n", diagnostics: ['S105:5:10', 'S115:5:22'] },
])('$name', ({ value, diagnostics }) => {
  const source = lines(shape.trimEnd(), 'export function f(s: Figure): bigint {', `  return ${value}`, '}')
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

const tagTypes = [
  'export type Held = { readonly figure: Figure }',
  "export type Wrap = { readonly kind: 'full'; readonly inner: Figure } | { readonly kind: 'empty' }",
  'export type Box<T> = { readonly item: T }',
].join('; ')
const tagSource = (value: string) =>
  lines(shape.trimEnd(), tagTypes, 'export function f(s: Figure, held: Held, wrap: Wrap, box: Box<Figure>, b: boolean): boolean {', `  return ${value}`, '}')
const [yes, no] = [
  { kind: 'bool', value: true },
  { kind: 'bool', value: false },
]
const isCircle = (on: string, [then, otherwise] = [yes, no]) => ({ kind: 'match', on, arms: [{ tag: 'circle', body: then }], default: otherwise })
const readFrom = (value: object) => ({ kind: 'let', name: 'union__read', value, body: isCircle('union__read') })

test.each([
  { value: "s.kind === 'circle'", body: isCircle('s') },
  { value: "s.kind !== 'circle'", body: isCircle('s', [no, yes]) },
  { value: "'circle' === s.kind", body: isCircle('s') },
  { value: "(s).kind === 'circle'", body: isCircle('s') },
  { value: "s.kind === 'circle' && b", body: { kind: 'and', left: isCircle('s'), right: { kind: 'var', name: 'b' } } },
  { value: "b || !(s.kind === 'circle')", body: { kind: 'or', left: { kind: 'var', name: 'b' }, right: { kind: 'not', operand: isCircle('s') } } },
  { value: "held.figure.kind === 'circle'", body: readFrom({ kind: 'field', name: 'figure' }) },
  { value: "box.item.kind === 'circle' && b", body: { kind: 'and', left: readFrom({ kind: 'field', name: 'item' }) } },
  {
    value: "wrap.kind === 'full' ? wrap.inner.kind === 'circle' : b",
    body: { kind: 'match', on: 'wrap', arms: [{ tag: 'full', body: readFrom({ kind: 'field', name: 'inner' }) }] },
  },
  { value: "s.kind === 'circle' && s.r > 1n", body: isCircle('s', [{ kind: 'if', cond: { kind: 'cmp', op: 'gt' }, then: yes, else: no }, no] as never) },
])('the tag comparison $value is a match', ({ value, body }) => {
  expect(bodyOf(tagSource(value), 'f')).toMatchObject(body)
})

test('a tag compared again where the variant is known is decided', () => {
  const source = lines(
    shape.trimEnd(),
    'export function f(s: Figure, b: boolean): bigint {',
    "  if (s.kind === 'circle' && b) return s.kind === 'circle' ? 1n : 2n",
    '  return 3n',
    '}',
  )
  expect(bodyOf(source, 'f')).toMatchObject({ kind: 'match', on: 's', arms: [{ tag: 'circle', body: { kind: 'if', then: { kind: 'int', value: '1' } } }] })
})

test('a tag the union does not have is not compared', () => {
  const source = tagSource("held.figure.kind === 'oval'")
  expect(compileSource(source).ok).toBe(false)
})

test('a loose tag comparison is S107', () => {
  const source = lines(shape.trimEnd(), 'export function f(s: Figure, b: boolean): boolean {', "  return s.kind == 'circle' && b", '}')
  expect(found(compileSource(source))[0]).toBe('S107:5')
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
    body: { kind: 'slice', array: xs, start: int('1'), end: int('-1') },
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
  {
    name: 'a map callback that is a function name, bound once and applied to a generated item',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'xs.map(g)', ['export function g(a: bigint): bigint {', '  return a', '}']),
    body: {
      kind: 'let',
      name: 'callback__1',
      type: { kind: 'function', params: [{ kind: 'int' }], result: { kind: 'int' } },
      value: { kind: 'closure', fn: 'g', captures: [] },
      body: {
        kind: 'map',
        array: xs,
        item: 'item__1',
        body: { kind: 'apply', fn: { kind: 'var', name: 'callback__1' }, args: [{ kind: 'var', name: 'item__1' }] },
      },
    },
  },
  {
    name: 'a sortBy key that is a function name',
    source: collection('xs: readonly bigint[]): readonly bigint[]', 'sortBy(xs, g)', ['export function g(a: bigint): bigint {', '  return a', '}']),
    body: {
      kind: 'let',
      name: 'callback__1',
      type: { kind: 'function', params: [{ kind: 'int' }], result: { kind: 'int' } },
      value: { kind: 'closure', fn: 'g', captures: [] },
      body: {
        kind: 'sortBy',
        array: xs,
        item: 'item__1',
        key: { kind: 'apply', fn: { kind: 'var', name: 'callback__1' }, args: [{ kind: 'var', name: 'item__1' }] },
      },
    },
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
  const binders =
    kind === 'let'
      ? [name]
      : kind === 'fold'
        ? [at('acc'), at('item')]
        : ['map', 'filter', 'sortBy', 'every', 'some'].includes(String(kind))
          ? [at('item')]
          : []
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

const tRead = named('t')
const tsRead = named('ts')
const tAbove = (bound: string) => ({ kind: 'cmp', op: 'gt', left: tRead, right: int(bound) })

test('with one accumulator, an if followed by statements is a let of the accumulator joining both branches, and the rest is written once', () => {
  const source = lines(
    'export function f(ts: readonly bigint[]): bigint {',
    '  let s = 0n',
    '  for (const t of ts) {',
    '    if (t > 0n) {',
    '      s += t',
    '    }',
    '    s = s * 2n',
    '  }',
    '  return s',
    '}',
  )
  const body = letOf('s', intType, { kind: 'if', cond: tAbove('0'), then: bin('add', s, tRead), else: s })(bin('mul', s, int('2')))
  const fold = { kind: 'fold', array: tsRead, init: s, acc: 's', item: 't', body }
  sameJson(bodyOf(source, 'f'), letOf('s', intType, int('0'))(letOf('s', intType, fold)(s)))
})

test('with several accumulators, an if followed by statements joins into a loop record that is unpacked once before the rest', () => {
  const source = lines(
    'export function f(ts: readonly bigint[]): bigint {',
    '  let s = 0n',
    '  let n = 0n',
    '  for (const t of ts) {',
    '    if (t > 0n) {',
    '      s += t',
    '    } else {',
    '      n = n + 1n',
    '    }',
    '    s = s + n',
    '  }',
    '  return s + n',
    '}',
  )
  const n = named('n')
  const state = named('loop1__state')
  const join = named('loop1__join1')
  const loopType = { kind: 'record', name: 'f__loop1' }
  const record = (sum: unknown, count: unknown) => ({
    kind: 'record',
    type: 'f__loop1',
    fields: [
      { name: 's__loop1', value: sum },
      { name: 'n__loop1', value: count },
    ],
  })
  const unpack = (from: unknown, rest: unknown) => letOf('s', intType, fieldOf(from, 's__loop1'))(letOf('n', intType, fieldOf(from, 'n__loop1'))(rest))
  const joined = {
    kind: 'if',
    cond: tAbove('0'),
    then: record(bin('add', fieldOf(state, 's__loop1'), tRead), fieldOf(state, 'n__loop1')),
    else: record(fieldOf(state, 's__loop1'), bin('add', fieldOf(state, 'n__loop1'), int('1'))),
  }
  const body = letOf('loop1__join1', loopType, joined)(unpack(join, record(bin('add', s, n), n)))
  const fold = { kind: 'fold', array: tsRead, init: record(s, n), acc: 'loop1__state', item: 't', body }
  const module = moduleOf(source)
  sameJson(
    module.functions[0]?.body,
    letOf('s', intType, int('0'))(letOf('n', intType, int('0'))(letOf('loop1__state', loopType, fold)(unpack(state, bin('add', s, n))))),
  )
  expectNoFreeAccumulatorReads(module)
})

test('joins are numbered per loop in source order, counting only the ifs that statements follow', () => {
  const source = lines(
    'export function f(ts: readonly bigint[]): bigint {',
    '  let s = 0n',
    '  let n = 0n',
    '  for (const t of ts) {',
    '    if (t > 0n) {',
    '      if (t > 1n) {',
    '        s += t',
    '      }',
    '      n = n + 1n',
    '    } else {',
    '      if (t < 0n) {',
    '        n = n - 1n',
    '      }',
    '    }',
    '    if (t > 2n) {',
    '      n = n + 2n',
    '    }',
    '    s = s + n',
    '  }',
    '  return s + n',
    '}',
  )
  const module = moduleOf(source)
  const joins = [...JSON.stringify(module.functions[0]?.body).matchAll(/"name":"(loop\d+__join\d+)","type"/g)].map((match) => match[1])
  expect(joins).toStrictEqual(['loop1__join1', 'loop1__join2', 'loop1__join3'])
  expectNoFreeAccumulatorReads(module)
})

test('a const declared inside a loop branch stays inside it, so the same name may follow the join', () => {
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
  const d = named('d')
  const joined = { kind: 'if', cond: tAbove('0'), then: letOf('d', intType, bin('mul', tRead, int('2')))(bin('add', s, d)), else: s }
  const body = letOf('s', intType, joined)(letOf('d', intType, bin('add', tRead, int('1')))(bin('add', s, d)))
  const fold = { kind: 'fold', array: tsRead, init: s, acc: 's', item: 't', body }
  sameJson(bodyOf(source, 'f'), letOf('s', intType, int('0'))(letOf('s', intType, fold)(s)))
})

// TypeScript narrows top to bigint after the if, as both branches assign one; the rest sees the join's nullable top, so it is rejected.
test('a narrowing made inside a branch does not hold after the join', () => {
  const source = lines(
    'export function f(ts: readonly bigint[]): bigint | null {',
    '  let top: bigint | null = null',
    '  for (const t of ts) {',
    '    if (top === null) {',
    '      top = t',
    '    } else {',
    '      top = top + t',
    '    }',
    '    top = top + 1n',
    '  }',
    '  return top',
    '}',
  )
  expect(found(compileSource(source))).toStrictEqual(['S112:9'])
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
    name: 'a statement after an if in a loop body is reported once',
    source: sumLoop('    if (x > 0n) {', '      sum = sum + x', '    }', '    sum %= 2n'),
    diagnostics: ['S112:7:5'],
  },
])('$name', ({ source, diagnostics }) => {
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

const typeVar = (name: string) => ({ kind: 'typeVar', name }) as const
const fnType = (params: readonly unknown[], result: unknown) => ({ kind: 'function', params, result })
const apply = (fn: unknown, args: readonly unknown[]) => ({ kind: 'apply', fn, args })
const closure = (fn: string, captured: readonly string[]) => ({ kind: 'closure', fn, captures: captured })
const intToInt = fnType([intType], intType)

test('a generic function declares its type parameters, and a call infers them from the arguments', () => {
  const source = lines(
    'export function firstOr<T>(xs: readonly T[], fallback: T): T {',
    '  return xs.reduce((acc, x) => acc, fallback)',
    '}',
    'export function f(xs: readonly bigint[]): bigint {',
    '  return firstOr(xs, 0n)',
    '}',
  )
  const fold = { kind: 'fold', array: xs, init: named('fallback'), acc: 'acc', item: 'x', body: named('acc') }
  sameJson(moduleOf(source).functions, [
    {
      name: 'firstOr',
      typeParams: ['T'],
      params: [
        { name: 'xs', type: { kind: 'array', element: typeVar('T') } },
        { name: 'fallback', type: typeVar('T') },
      ],
      result: typeVar('T'),
      body: fold,
    },
    {
      name: 'f',
      params: [{ name: 'xs', type: { kind: 'array', element: intType } }],
      result: intType,
      body: { kind: 'call', fn: 'firstOr', args: [xs, int('0')] },
    },
  ])
})

test('a type argument that two arguments infer differently is S112, as Lean has no subtyping to reconcile them', () => {
  const source = lines(
    "import type { Brand } from '@zodac/stdlib'",
    "export type Id = Brand<bigint, 'Id'>",
    'export function firstOr<T>(xs: readonly T[], fallback: T): T {',
    '  return xs.reduce((acc, x) => acc, fallback)',
    '}',
    'export function f(xs: readonly bigint[], id: Id): bigint {',
    '  return firstOr(xs, id)',
    '}',
  )
  expect(foundAt(compileSource(source))).toStrictEqual(['S112:7:10'])
})

test('calling a parameter, a const or the result of a call is apply', () => {
  const source = lines(
    'export function twice(f: (x: bigint) => bigint, a: bigint): bigint {',
    '  return f(f(a))',
    '}',
    'export function inc(a: bigint): bigint {',
    '  return a + 1n',
    '}',
    'export function pick(a: bigint): (x: bigint) => bigint {',
    '  return inc',
    '}',
    'export function g(a: bigint): bigint {',
    '  const h = inc',
    '  return h(pick(a)(a))',
    '}',
  )
  const [twice, , pick, g] = moduleOf(source).functions
  sameJson(twice?.body, apply(named('f'), [apply(named('f'), [a])]))
  sameJson(pick?.body, closure('inc', []))
  sameJson(g?.body, letOf('h', intToInt, closure('inc', []))(apply(named('h'), [apply({ kind: 'call', fn: 'pick', args: [a] }, [a])])))
})

test('an arrow is lifted before its parent, its captures in first-use order and then its own parameters', () => {
  const source = lines('export function adder(a: bigint, b: bigint): (x: bigint) => bigint {', '  const c = a + b', '  return (x) => x + c + a', '}')
  sameJson(moduleOf(source).functions, [
    {
      name: 'adder__lambda1',
      params: [
        { name: 'c', type: intType },
        { name: 'a', type: intType },
        { name: 'x', type: intType },
      ],
      result: intType,
      lifted: { parent: 'adder', captures: ['c', 'a'] },
      body: bin('add', bin('add', x, named('c')), a),
    },
    {
      name: 'adder',
      params: [
        { name: 'a', type: intType },
        { name: 'b', type: intType },
      ],
      result: intToInt,
      body: letOf('c', intType, bin('add', a, b))(closure('adder__lambda1', ['c', 'a'])),
    },
  ])
})

test('an arrow inside a lifted arrow has that lambda as its parent and is listed first', () => {
  const source = lines(
    'export function curry(a: bigint): (x: bigint) => (y: bigint) => bigint {',
    '  return (x) => (y) => a + x + y',
    '}',
    'export function both(a: bigint): bigint {',
    '  const f = (x: bigint) => x + a',
    '  const g = (y: bigint) => y * a',
    '  return f(g(a))',
    '}',
  )
  const functions = moduleOf(source).functions
  expect(functions.map((fn) => [fn.name, fn.lifted?.parent, fn.lifted?.captures])).toStrictEqual([
    ['curry__lambda1__lambda1', 'curry__lambda1', ['a', 'x']],
    ['curry__lambda1', 'curry', ['a']],
    ['curry', undefined, undefined],
    ['both__lambda1', 'both', ['a']],
    ['both__lambda2', 'both', ['a']],
    ['both', undefined, undefined],
  ])
  sameJson(functions[1]?.body, closure('curry__lambda1__lambda1', ['a', 'x']))
  expect(functions[1]?.result).toStrictEqual(intToInt)
})

test('a reduce callback that is a function name applies it to generated acc and item names', () => {
  const source = lines(
    'export function add(a: bigint, b: bigint): bigint {',
    '  return a + b',
    '}',
    'export function total(xs: readonly bigint[]): bigint {',
    '  return xs.reduce(add, 0n)',
    '}',
  )
  const fold = {
    kind: 'fold',
    array: xs,
    init: int('0'),
    acc: 'acc__1',
    item: 'item__1',
    body: apply(named('callback__1'), [named('acc__1'), named('item__1')]),
  }
  sameJson(bodyOf(source, 'total'), letOf('callback__1', fnType([intType, intType], intType), closure('add', []))(fold))
})

test('a callback binding stays inside the callback or the narrowed arm whose names its value reads', () => {
  const source = lines(
    shape.trimEnd(),
    'export function above(n: bigint): (x: bigint) => boolean {',
    '  return (x) => x > n',
    '}',
    'export function f(s: Figure, xs: readonly bigint[]): readonly bigint[] {',
    "  return s.kind === 'circle' ? xs.filter(above(s.r)) : xs",
    '}',
    'export function g(xss: readonly (readonly bigint[])[]): readonly (readonly bigint[])[] {',
    '  return xss.map((ys) => ys.filter(above(0n))).map((zs) => zs.filter(above(1n)))',
    '}',
  )
  const toBool = fnType([intType], { kind: 'bool' })
  const filtered = (array: unknown, n: number) => ({
    kind: 'filter',
    array,
    item: `item__${n}`,
    body: apply(named(`callback__${n}`), [named(`item__${n}`)]),
  })
  const call = (arg: unknown) => ({ kind: 'call', fn: 'above', args: [arg] })
  sameJson(bodyOf(source, 'f'), {
    kind: 'match',
    on: 's',
    union: 'Figure',
    arms: [{ tag: 'circle', body: letOf('callback__1', toBool, call(fieldOf(s, 'r')))(filtered(xs, 1)) }],
    default: xs,
  })
  const mapped = (array: unknown, item: string, n: number) => ({
    kind: 'map',
    array,
    item,
    body: letOf(`callback__${n}`, toBool, call(int(String(n - 1))))(filtered(named(item), n)),
  })
  sameJson(bodyOf(source, 'g'), mapped(mapped(named('xss'), 'ys', 1), 'zs', 2))
})

const loopWith = (...body: readonly string[]) =>
  lines(
    "import { length } from '@zodac/stdlib'",
    'export function above(n: bigint): (x: bigint) => boolean {',
    '  return (x) => x > n',
    '}',
    'export function f(xs: readonly bigint[], step: (a: bigint, b: bigint) => bigint): bigint {',
    ...body,
    '}',
  )

test('with one accumulator, an apply and a callback binding in a loop body read the fold accumulator', () => {
  const source = loopWith('  let sum = 0n', '  for (const x of xs) {', '    sum = step(sum, length(xs.filter(above(sum))))', '  }', '  return sum')
  const filtered = { kind: 'filter', array: xs, item: 'item__1', body: apply(named('callback__1'), [named('item__1')]) }
  const body = letOf('callback__1', fnType([intType], { kind: 'bool' }), { kind: 'call', fn: 'above', args: [named('sum')] })(
    apply(named('step'), [named('sum'), { kind: 'length', array: filtered }]),
  )
  const fold = { kind: 'fold', array: xs, init: named('sum'), acc: 'sum', item: 'x', body }
  sameJson(bodyOf(source, 'f'), letOf('sum', intType, int('0'))(letOf('sum', intType, fold)(named('sum'))))
})

// Rejecting the loop is the safe outcome; compiling it is right only if no accumulator read inside an apply, a closure or a
// callback binding still names the value from before the loop.
test.each([
  ['an apply', '    sum = step(sum, x)', '    count = count + 1n'],
  ['a callback binding', '    sum = sum + x', '    count = count + length(xs.filter(above(sum + count)))'],
])('with two accumulators, %s never reads an accumulator from before the loop', (_, first, second) => {
  const result = compileSource(loopWith('  let count = 0n', '  let sum = 0n', '  for (const x of xs) {', first, second, '  }', '  return sum + count'))
  const folds = result.ok ? result.module.functions.flatMap((fn) => stateFolds(fn.body)) : []
  expect(folds.flatMap((fold) => freeReads(fold.body, fold.names))).toStrictEqual([])
})

test.each([
  {
    name: 'S132 for an arrow that reads a let',
    source: lines(
      'export function f(xs: readonly bigint[]): bigint {',
      '  let sum = 0n',
      '  const g = (y: bigint): bigint => y + sum',
      '  for (const x of xs) {',
      '    sum = g(x)',
      '  }',
      '  return sum',
      '}',
    ),
    diagnostics: ['S132:3:40'],
  },
  {
    name: 'S133 for a type parameter with a constraint',
    source: lines('export function f<T extends bigint>(x: T): T {', '  return x', '}'),
    diagnostics: ['S133:1:19'],
  },
  {
    name: 'S133 for a type parameter with a default',
    source: lines('export type Box<T = bigint> = {', '  readonly v: T', '}'),
    diagnostics: ['S133:1:17'],
  },
  {
    name: 'S133 for a generic function used as a value',
    source: lines(
      'export function id<T>(x: T): T {',
      '  return x',
      '}',
      'export function f(xs: readonly bigint[]): readonly bigint[] {',
      '  return xs.map(id)',
      '}',
    ),
    diagnostics: ['S133:5:17'],
  },
  {
    name: 'S133 for a generic arrow',
    source: lines('export function f(a: bigint): bigint {', '  const g = <T>(x: T): T => x', '  return a', '}'),
    diagnostics: ['S133:2:13'],
  },
  {
    name: 'S112 for equals on function values',
    source: lines(
      "import { equals } from '@zodac/stdlib'",
      'export function f(g: (x: bigint) => bigint, h: (x: bigint) => bigint): boolean {',
      '  return equals(g, h)',
      '}',
    ),
    diagnostics: ['S112:3:10'],
  },
  {
    name: 'S112 for a lambda reading a field of a variant narrowed outside it, as the lifted function takes the plain union',
    source: lines(
      shape.trimEnd(),
      'export function f(s: Figure): (x: bigint) => bigint {',
      "  if (s.kind !== 'circle') {",
      '    return (x) => x',
      '  }',
      '  return (x) => x + s.r',
      '}',
    ),
    diagnostics: ['S112:8:21'],
  },
  {
    name: 'S108 for a function value that takes fewer parameters than the combinator passes',
    source: lines(
      'export function always(): boolean {',
      '  return true',
      '}',
      'export function f(xs: readonly bigint[]): readonly bigint[] {',
      '  return xs.filter(always)',
      '}',
    ),
    diagnostics: ['S108:5:20'],
  },
])('$name', ({ source, diagnostics }) => {
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

const rule = lines(
  'export type Rule =',
  "  | { readonly kind: 'flat'; readonly amount: bigint }",
  "  | { readonly kind: 'plus'; readonly bonus: bigint; readonly inner: Rule }",
)
const ruleType = { kind: 'union', name: 'Rule' } as const
const ruleVar = named('rule')
const unconsImport = lines("import { type Uncons, max, min, uncons } from '@zodac/stdlib'")

test('a self call on a field of the narrowed variant is union recursion on that parameter', () => {
  const source = lines(
    rule.trimEnd(),
    'export function total(rule: Rule): bigint {',
    '  switch (rule.kind) {',
    "    case 'flat':",
    '      return rule.amount',
    "    case 'plus':",
    '      return rule.bonus + total(rule.inner)',
    '  }',
    '}',
  )
  sameJson(moduleOf(source).functions, [
    {
      name: 'total',
      params: [{ name: 'rule', type: ruleType }],
      result: intType,
      recursion: { kind: 'union', param: 'rule' },
      body: {
        kind: 'match',
        on: 'rule',
        union: 'Rule',
        arms: [
          { tag: 'flat', body: fieldOf(ruleVar, 'amount') },
          { tag: 'plus', body: bin('add', fieldOf(ruleVar, 'bonus'), { kind: 'call', fn: 'total', args: [fieldOf(ruleVar, 'inner')] }) },
        ],
        default: null,
      },
    },
  ])
})

test('a self call on the tail of uncons(param) where it is not null is uncons recursion, with head and tail read as fields', () => {
  const source = lines(
    unconsImport.trimEnd(),
    'export function sum(xs: readonly bigint[]): bigint {',
    '  const next = uncons(xs)',
    '  if (next === null) return 0n',
    '  return next.head + sum(next.tail)',
    '}',
  )
  const next = named('next')
  sameJson(moduleOf(source).functions, [
    {
      name: 'sum',
      params: [{ name: 'xs', type: { kind: 'array', element: intType } }],
      result: intType,
      recursion: { kind: 'uncons', param: 'xs' },
      body: letOf(
        'next',
        { kind: 'nullable', inner: { kind: 'uncons', element: intType } },
        { kind: 'uncons', array: xs },
      )({
        kind: 'ifNull',
        value: next,
        then: int('0'),
        else: bin('add', fieldOf(next, 'head'), { kind: 'call', fn: 'sum', args: [fieldOf(next, 'tail')] }),
      }),
    },
  ])
})

test('a self call on param - 1n below a guard if (param <= c) is countdown recursion', () => {
  const n = named('n')
  const source = lines('export function fact(n: bigint): bigint {', '  if (n <= 0n) return 1n', '  return n * fact(n - 1n)', '}')
  sameJson(moduleOf(source).functions, [
    {
      name: 'fact',
      params: [{ name: 'n', type: intType }],
      result: intType,
      recursion: { kind: 'countdown', param: 'n' },
      body: {
        kind: 'if',
        cond: { kind: 'cmp', op: 'le', left: n, right: int('0') },
        then: int('1'),
        else: bin('mul', n, { kind: 'call', fn: 'fact', args: [bin('sub', n, int('1'))] }),
      },
    },
  ])
})

test.each([
  {
    name: 'a tag test with !== and the recursive parameter second',
    source: lines(
      rule.trimEnd(),
      'export function depth(n: bigint, rule: Rule): bigint {',
      "  if (rule.kind !== 'plus') return n",
      '  return depth(n + 1n, rule.inner)',
      '}',
    ),
    recursion: { kind: 'union', param: 'rule' },
  },
  {
    name: 'two self calls on the same field',
    source: lines(
      rule.trimEnd(),
      'export function twice(rule: Rule): bigint {',
      "  return rule.kind !== 'plus' ? 0n : twice(rule.inner) + twice(rule.inner)",
      '}',
    ),
    recursion: { kind: 'union', param: 'rule' },
  },
  {
    name: 'a generic uncons recursion',
    source: lines(
      unconsImport.trimEnd(),
      'export function count<T>(xs: readonly T[]): bigint {',
      '  const next: Uncons<T> | null = uncons(xs)',
      '  return next === null ? 0n : 1n + count(next.tail)',
      '}',
    ),
    recursion: { kind: 'uncons', param: 'xs' },
  },
  {
    name: 'a countdown in the false branch of ?:',
    source: lines('export function fib(n: bigint): bigint {', '  return n <= 1n ? n : fib(n - 1n) + fib(n - 1n)', '}'),
    recursion: { kind: 'countdown', param: 'n' },
  },
  {
    name: 'a countdown in an else block',
    source: lines('export function f(n: bigint): bigint {', '  if (n <= 0n) {', '    return 0n', '  } else {', '    return f(n - 1n)', '  }', '}'),
    recursion: { kind: 'countdown', param: 'n' },
  },
  {
    name: 'a countdown after a const that follows the guard',
    source: lines(
      'export function f(n: bigint): bigint {',
      '  const m = n * 2n',
      '  if (n <= 1n) return m',
      '  const k = m + 1n',
      '  return f(n - 1n) + k',
      '}',
    ),
    recursion: { kind: 'countdown', param: 'n' },
  },
  {
    name: 'a countdown inside an inline callback below the guard',
    source: lines(
      'export function f(xs: readonly bigint[], n: bigint): bigint {',
      '  if (n <= 0n) return 0n',
      '  return xs.reduce((acc, x) => acc + x + f(xs, n - 1n), 0n)',
      '}',
    ),
    recursion: { kind: 'countdown', param: 'n' },
  },
])('$name is accepted with its recursion', ({ source, recursion }) => {
  const [fn] = moduleOf(source).functions
  expect(fn?.recursion).toStrictEqual(recursion)
})

test('a function that never calls itself has no recursion key', () => {
  const source = lines('export function f(n: bigint): bigint {', '  return n', '}')
  expect(Object.keys(moduleOf(source).functions[0] ?? {})).toStrictEqual(['name', 'params', 'result', 'body'])
})

test.each([
  {
    name: 'a field every variant has, read outside a narrowing arm',
    source: lines(
      'export type Loop =',
      "  | { readonly kind: 'a'; readonly next: Loop }",
      "  | { readonly kind: 'b'; readonly next: Loop }",
      'export function f(l: Loop): bigint {',
      '  return f(l.next)',
      '}',
    ),
    diagnostics: ['S131:5:10'],
  },
  {
    name: 'a field of another parameter at the position of the union parameter',
    source: lines(rule.trimEnd(), 'export function f(a: Rule, b: Rule): bigint {', "  if (b.kind === 'flat') return b.amount", '  return f(b.inner, b)', '}'),
    diagnostics: ['S131:6:10'],
  },
  {
    name: 'the tail of uncons of another array',
    source: lines(
      unconsImport.trimEnd(),
      'export function f(xs: readonly bigint[], ys: readonly bigint[]): bigint {',
      '  const next = uncons(ys)',
      '  if (next === null) return 0n',
      '  return f(next.tail, ys)',
      '}',
    ),
    diagnostics: ['S131:5:10'],
  },
  {
    name: 'the tail of uncons of a tail',
    source: lines(
      unconsImport.trimEnd(),
      'export function f(xs: readonly bigint[]): bigint {',
      '  const next = uncons(xs)',
      '  if (next === null) return 0n',
      '  const after = uncons(next.tail)',
      '  if (after === null) return 0n',
      '  return f(after.tail)',
      '}',
    ),
    diagnostics: ['S131:7:10'],
  },
  {
    name: 'a countdown without a guard',
    source: lines('export function f(n: bigint): bigint {', '  return n + f(n - 1n)', '}'),
    diagnostics: ['S131:2:14'],
  },
  {
    name: 'a guard with a negative bound',
    source: lines('export function f(n: bigint): bigint {', '  if (n <= -1n) return 0n', '  return f(n - 1n)', '}'),
    diagnostics: ['S131:3:10'],
  },
  {
    name: 'a guard with <',
    source: lines('export function f(n: bigint): bigint {', '  if (n < 1n) return 0n', '  return f(n - 1n)', '}'),
    diagnostics: ['S131:3:10'],
  },
  {
    name: 'a step of 2n',
    source: lines('export function f(n: bigint): bigint {', '  if (n <= 0n) return 0n', '  return f(n - 2n)', '}'),
    diagnostics: ['S131:3:10'],
  },
  {
    name: 'a call in the then branch of the guard',
    source: lines('export function f(n: bigint): bigint {', '  if (n <= 0n) return f(n - 1n)', '  return 0n', '}'),
    diagnostics: ['S131:2:23'],
  },
  {
    name: 'a guard on another parameter',
    source: lines('export function f(n: bigint, m: bigint): bigint {', '  if (m <= 0n) return 0n', '  return f(n - 1n, m)', '}'),
    diagnostics: ['S131:3:10'],
  },
  {
    name: 'a guard in a loop body, whose then branch does not return',
    source: lines(
      'export function f(xs: readonly bigint[], n: bigint): bigint {',
      '  let s = 0n',
      '  for (const x of xs) {',
      '    if (n <= 0n) {',
      '      s += x',
      '    }',
      '    s += f(xs, n - 1n)',
      '  }',
      '  return s',
      '}',
    ),
    diagnostics: ['S131:7:10'],
  },
  {
    name: 'a self call inside a lifted arrow',
    source: lines('export function f(n: bigint): (x: bigint) => bigint {', '  if (n <= 0n) return (x) => x', '  return (x) => f(n - 1n)(x)', '}'),
    diagnostics: ['S131:3:17'],
  },
  {
    name: 'the function used as a value inside itself',
    source: lines('export function f(a: bigint): bigint {', '  const g = f', '  return a', '}'),
    diagnostics: ['S131:2:13'],
  },
  {
    name: 'a generic self call at another type argument',
    source: lines('export function f<T>(n: bigint, x: T): bigint {', '  if (n <= 0n) return 0n', '  return f(n - 1n, [x])', '}'),
    diagnostics: ['S131:3:10'],
  },
  {
    name: 'two self calls that decrease different parameters',
    source: lines(
      rule.trimEnd(),
      'export function f(rule: Rule, n: bigint): bigint {',
      '  if (n <= 0n) return 0n',
      '  switch (rule.kind) {',
      "    case 'flat':",
      '      return f(rule, n - 1n)',
      "    case 'plus':",
      '      return f(rule.inner, n)',
      '  }',
      '}',
    ),
    diagnostics: ['S131:10:14'],
  },
])('S131 for $name', ({ source, diagnostics }) => {
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

const pointer = lines(point.trimEnd(), 'export function g(p: Point): Point {', '  return p', '}')

test('{ ...p, y: a } is update on p with the overridden fields in declared order', () => {
  const source = lines(pointer.trimEnd(), 'export function f(p: Point, a: bigint): Point {', '  return { ...p, y: a, x: a }', '}')
  sameJson(bodyOf(source, 'f'), {
    kind: 'update',
    record: named('p'),
    type: 'Point',
    fields: [
      { name: 'x', value: a },
      { name: 'y', value: a },
    ],
  })
})

test('a spread source that is not a variable is bound first as update__N, counted per function', () => {
  const source = lines(
    pointer.trimEnd(),
    'export type Two = {',
    '  readonly a: Point',
    '  readonly b: Point',
    '}',
    'export function f(p: Point, n: bigint): Two {',
    '  return { a: { ...g(p), x: n }, b: { ...g(p), y: n } }',
    '}',
  )
  const call = { kind: 'call', fn: 'g', args: [named('p')] }
  const pointType = { kind: 'record', name: 'Point' }
  const update = (name: string, field: string) => ({ kind: 'update', record: named(name), type: 'Point', fields: [{ name: field, value: named('n') }] })
  sameJson(bodyOf(source, 'f'), {
    kind: 'record',
    type: 'Two',
    fields: [
      { name: 'a', value: letOf('update__1', pointType, call)(update('update__1', 'x')) },
      { name: 'b', value: letOf('update__2', pointType, call)(update('update__2', 'y')) },
    ],
  })
})

test.each([
  {
    name: 'two spreads',
    source: lines(point.trimEnd(), 'export function f(p: Point, q: Point): Point {', '  return { ...p, ...q }', '}'),
    diagnostics: ['S114:6:10'],
  },
  {
    name: 'a spread of another record type with the same fields',
    source: lines(
      point.trimEnd(),
      'export type Other = {',
      '  readonly x: bigint',
      '  readonly y: bigint',
      '}',
      'export function f(o: Other): Point {',
      '  return { ...o, x: 1n }',
      '}',
    ),
    diagnostics: ['S114:10:10'],
  },
  {
    name: 'a spread in a union literal',
    source: lines(shape.trimEnd(), 'export function f(s: Figure): Figure {', '  return { ...s }', '}'),
    diagnostics: ['S114:5:10'],
  },
])('S114 for $name', ({ source, diagnostics }) => {
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

// Rejecting the loop is the safe outcome; compiling it is right only if no accumulator read inside the new forms still names the
// value from before the loop.
test.each([
  ['an update of an accumulator', '    q = { ...q, x: n }'],
  ['an array literal holding an accumulator', '    q = { x: n, y: length([n, q.y]) }'],
  ['every over an accumulator', '    q = { x: n, y: [q.x].every((z) => z > n) ? 1n : 0n }'],
  ['min of an accumulator', '    q = { x: min(n, q.x), y: q.y }'],
])('with two accumulators, %s never reads an accumulator from before the loop', (_, line) => {
  const source = lines(
    "import { length, min } from '@zodac/stdlib'",
    point.trimEnd(),
    'export function f(xs: readonly bigint[], p: Point): Point {',
    '  let q = p',
    '  let n = 0n',
    '  for (const x of xs) {',
    '    n = n + x',
    line,
    '  }',
    '  return q',
    '}',
  )
  expectNoFreeAccumulatorReads(moduleOf(source))
})

test('a lifted arrow captures the names it reads inside an array literal, an update, every and uncons', () => {
  const source = lines(
    unconsImport.trimEnd(),
    point.trimEnd(),
    'export function f(c: bigint, p: Point, ys: readonly bigint[]): (x: bigint) => readonly bigint[] {',
    '  return (x) => [x, c]',
    '}',
    'export function g(c: bigint, p: Point, ys: readonly bigint[]): (x: bigint) => Point {',
    '  return (x) => ({ ...p, x: ys.every((y) => y > c) ? x : 0n })',
    '}',
    'export function h(ys: readonly bigint[]): (x: bigint) => bigint {',
    '  return (x) => {',
    '    const next = uncons(ys)',
    '    return next === null ? x : next.head',
    '  }',
    '}',
  )
  const captured = moduleOf(source)
    .functions.filter((fn) => fn.lifted !== undefined)
    .map((fn) => [fn.name, fn.lifted?.captures])
  expect(captured).toStrictEqual([
    ['f__lambda1', ['c']],
    ['g__lambda1', ['p', 'ys', 'c']],
    ['h__lambda1', ['ys']],
  ])
})

test('with one accumulator, an update of it reads the fold accumulator', () => {
  const source = lines(
    point.trimEnd(),
    'export function f(xs: readonly bigint[], p: Point): Point {',
    '  let q = p',
    '  for (const x of xs) {',
    '    q = { ...q, x: x }',
    '  }',
    '  return q',
    '}',
  )
  const pointType = { kind: 'record', name: 'Point' }
  const fold = {
    kind: 'fold',
    array: xs,
    init: named('q'),
    acc: 'q',
    item: 'x',
    body: { kind: 'update', record: named('q'), type: 'Point', fields: [{ name: 'x', value: x }] },
  }
  sameJson(bodyOf(source, 'f'), letOf('q', pointType, named('p'))(letOf('q', pointType, fold)(named('q'))))
})

const arrays: readonly { readonly name: string; readonly value: string; readonly body: unknown }[] = [
  { name: '[]', value: '[]', body: { kind: 'array', items: [] } },
  { name: '[a, b]', value: '[a, b]', body: { kind: 'array', items: [a, b] } },
  { name: '[...xs, a]', value: '[...xs, a]', body: { kind: 'concat', left: xs, right: { kind: 'array', items: [a] } } },
  { name: '[a, ...xs]', value: '[a, ...xs]', body: { kind: 'concat', left: { kind: 'array', items: [a] }, right: xs } },
  { name: '[...xs, ...ys]', value: '[...xs, ...ys]', body: { kind: 'concat', left: xs, right: ys } },
  {
    name: 'runs joined left to right',
    value: '[...xs, a, b, ...ys]',
    body: { kind: 'concat', left: { kind: 'concat', left: xs, right: { kind: 'array', items: [a, b] } }, right: ys },
  },
  { name: '[...xs]', value: '[...xs]', body: xs },
]

test.each(arrays)('the array literal $name compiles to array and concat', ({ value, body }) => {
  const source = lines('export function f(xs: readonly bigint[], ys: readonly bigint[], a: bigint, b: bigint): readonly bigint[] {', `  return ${value}`, '}')
  sameJson(bodyOf(source, 'f'), body)
})

test.each([
  { name: 'an empty array literal without an expected type', value: 'length([])', diagnostics: ['S112:3:17'] },
  { name: 'an array literal of a bigint and a boolean', value: 'length([a, true])', diagnostics: ['S112:3:17'] },
])('S112 for $name', ({ value, diagnostics }) => {
  const source = lines("import { length } from '@zodac/stdlib'", 'export function f(a: bigint): bigint {', `  return ${value}`, '}')
  expect(foundAt(compileSource(source))).toStrictEqual(diagnostics)
})

test.each([
  { method: 'every', kind: 'every' },
  { method: 'some', kind: 'some' },
])('$method with an inline arrow is $kind, and with a function name it applies a bound callback', ({ method, kind }) => {
  const inline = lines('export function f(xs: readonly bigint[]): boolean {', `  return xs.${method}((x) => x > 0n)`, '}')
  sameJson(bodyOf(inline, 'f'), { kind, array: xs, item: 'x', body: { kind: 'cmp', op: 'gt', left: x, right: int('0') } })
  const byName = lines(
    'export function big(a: bigint): boolean {',
    '  return a > 9n',
    '}',
    'export function f(xs: readonly bigint[]): boolean {',
    `  return xs.${method}(big)`,
    '}',
  )
  sameJson(
    bodyOf(byName, 'f'),
    letOf(
      'callback__1',
      fnType([intType], { kind: 'bool' }),
      closure('big', []),
    )({
      kind,
      array: xs,
      item: 'item__1',
      body: apply(named('callback__1'), [named('item__1')]),
    }),
  )
})

test.each([
  { method: 'every', column: 26 },
  { method: 'some', column: 25 },
])('S106 for a $method body that is not a boolean', ({ method, column }) => {
  const source = lines('export function f(xs: readonly bigint[]): boolean {', `  return xs.${method}((x) => x)`, '}')
  expect(foundAt(compileSource(source))).toStrictEqual([`S106:2:${column}`])
})

test('min and max are bin with op min and max', () => {
  const source = lines(unconsImport.trimEnd(), 'export function f(a: bigint, b: bigint): bigint {', '  return min(a, max(a, b))', '}')
  sameJson(bodyOf(source, 'f'), bin('min', a, bin('max', a, b)))
})

test('equals on a recursive union, or on a record holding one, is S112', () => {
  const source = lines(
    "import { equals } from '@zodac/stdlib'",
    rule.trimEnd(),
    'export type Box = {',
    '  readonly rule: Rule',
    '}',
    'export function f(a: Rule, b: Rule): boolean {',
    '  return equals(a, b)',
    '}',
    'export function g(a: Box, b: Box): boolean {',
    '  return equals(a, b)',
    '}',
  )
  expect(foundAt(compileSource(source))).toStrictEqual(['S112:9:10', 'S112:12:10'])
})

const repoRoot = path.join(import.meta.dirname, '../../..')
const walletSources = path.join(repoRoot, 'examples/golden/src/credit-wallet')

// The erasure the Lean reader's Expr.erase performs, written as the Lean constants are, so a body can be compared with them as text.
function erase(e: AstExpr, decls: ReadonlyMap<string, AstTypeDecl>): string {
  const arg = (inner: AstExpr): string => `(${erase(inner, decls)})`
  const list = (items: readonly AstExpr[]): string => `[${items.map((item) => erase(item, decls)).join(', ')}]`
  const record = (fields: readonly (readonly [string, string])[]): string =>
    `.record [${fields.map(([name, value]) => `(${JSON.stringify(name)}, ${value})`).join(', ')}]`
  const quote = (text: string): string => JSON.stringify(text)
  switch (e.kind) {
    case 'int':
      return `.int ${e.value}`
    case 'bool':
      return `.bool ${e.value}`
    case 'str':
      return `.str ${quote(e.value)}`
    case 'null':
      return '.null'
    case 'var':
      return `.var ${quote(e.name)}`
    case 'bin':
    case 'cmp':
      return `.bin .${e.op} ${arg(e.left)} ${arg(e.right)}`
    case 'and':
    case 'or':
      return `.${e.kind} ${arg(e.left)} ${arg(e.right)}`
    case 'if':
      return `.ite ${arg(e.cond)} ${arg(e.then)} ${arg(e.else)}`
    case 'ifNull':
      return `.ite (.bin .eq ${arg(e.value)} (.null)) ${arg(e.then)} ${arg(e.else)}`
    case 'let':
      return `.let_ ${quote(e.name)} ${arg(e.value)} ${arg(e.body)}`
    case 'cast':
      return erase(e.value, decls)
    case 'record':
      return record(e.fields.map((field) => [field.name, erase(field.value, decls)]))
    case 'update': {
      const decl = decls.get(e.type)
      const fields = decl?.kind === 'record' ? decl.fields : []
      return record(
        fields.map((field) => {
          const override = e.fields.find((candidate) => candidate.name === field.name)
          return [field.name, override === undefined ? `.field (.var ${quote(e.record.name)}) ${quote(field.name)}` : erase(override.value, decls)]
        }),
      )
    }
    case 'field':
      return `.field ${arg(e.record)} ${quote(e.name)}`
    case 'call':
      return `.call ${quote(e.fn)} ${list(e.args)}`
    case 'closure':
      return `.closure ${quote(e.fn)} [${e.captures.map(quote).join(', ')}]`
    case 'apply':
      return `.apply ${arg(e.fn)} ${list(e.args)}`
    case 'filter':
      return `.filter ${arg(e.array)} ${quote(e.item)} ${arg(e.body)}`
    case 'every':
      return `.every ${arg(e.array)} ${quote(e.item)} ${arg(e.body)}`
    case 'some':
      return `.any ${arg(e.array)} ${quote(e.item)} ${arg(e.body)}`
    case 'length':
      return `.length ${arg(e.array)}`
    case 'uncons':
      return `.uncons ${arg(e.array)}`
    case 'concat':
      return `.concat ${arg(e.left)} ${arg(e.right)}`
    case 'array': {
      const [first, ...rest] = e.items
      if (first === undefined || rest.length === 0) return `.array ${list(e.items)}`
      return `.concat (.array [${erase(first, decls)}]) (${erase({ kind: 'array', items: rest }, decls)})`
    }
    case 'match': {
      const decl = decls.get(e.union)
      const tag = decl?.kind === 'union' ? decl.tag : ''
      const value = (t: string | boolean): string => (typeof t === 'string' ? `.str ${quote(t)}` : `.bool ${t}`)
      const tested = e.default === null ? e.arms.slice(0, -1) : e.arms
      const last = e.default ?? e.arms.at(-1)?.body
      const otherwise = last === undefined ? '' : erase(last, decls)
      return tested.reduceRight(
        (rest, armCase) => `.ite (.bin .eq (.field (.var ${quote(e.on)}) ${quote(tag)}) (${value(armCase.tag)})) ${arg(armCase.body)} (${rest})`,
        otherwise,
      )
    }
    default:
      return `<${e.kind}>`
  }
}

// Each `<name>__ast` constant of a Lean file: its params list and its body, with whitespace collapsed.
function leanConstants(file: string): ReadonlyMap<string, { readonly params: string; readonly body: string }> {
  const text = fs.readFileSync(path.join(repoRoot, 'lean/Golden/CreditWallet', file), 'utf8')
  const constants = [...text.matchAll(/def (\w+)__ast : FunDecl where\n {2}name := "\w+"\n {2}params := (\[.*?\])\n {2}body :=([\s\S]*?)\n\n/g)]
  return new Map(constants.map((match) => [match[1] ?? '', { params: match[2] ?? '', body: (match[3] ?? '').replace(/\s+/g, ' ').trim() }]))
}

function compileWallet(): ReadonlyMap<string, AstModule> {
  const modules = Object.fromEntries(
    ['money', 'rules', 'wallet', 'cycles'].map((name) => [`${name}.lean.ts`, `Golden.CreditWallet.${name[0]?.toUpperCase()}${name.slice(1)}`]),
  )
  return new Map(
    ['rules', 'wallet', 'cycles'].map((name) => {
      const result = compileFile(path.join(walletSources, `${name}.lean.ts`), { sourceRoot: walletSources, modules })
      if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
      return [name, result.module] as const
    }),
  )
}

test('the credit wallet compiles, and each erased body is the Lean AST constant of its golden module', () => {
  const modules = compileWallet()
  const recursions: Record<string, unknown> = {}
  for (const [name, file] of [
    ['rules', 'Rules.lean'],
    ['wallet', 'Wallet.lean'],
    ['cycles', 'Cycles.lean'],
  ] as const) {
    const module = modules.get(name)
    const decls = new Map([...(module?.imports ?? []).flatMap((imported) => imported.types), ...(module?.types ?? [])].map((decl) => [decl.name, decl]))
    const erased = new Map(
      (module?.functions ?? []).map((fn) => [
        fn.name,
        { params: `[${fn.params.map((param) => JSON.stringify(param.name)).join(', ')}]`, body: erase(fn.body, decls) },
      ]),
    )
    expect(erased).toStrictEqual(leanConstants(file))
    for (const fn of module?.functions ?? []) if (fn.recursion !== undefined) recursions[fn.name] = fn.recursion
  }
  expect(recursions).toStrictEqual({
    ruleGrant: { kind: 'union', param: 'rule' },
    isValidRule: { kind: 'union', param: 'rule' },
    unspentCarry: { kind: 'uncons', param: 'spends' },
    closeCycles: { kind: 'countdown', param: 'n' },
  })
})
