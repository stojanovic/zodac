import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { type AstExpr, type CompileResult, compileFile, formatDiagnostic } from '../src/index.ts'

const TYPES = `import { type Brand, length } from '@zodacjs/stdlib'
export type Id = Brand<string, 'Id'>
export type Cover = 'all' | 'part' | 'off'
export type Seat = { readonly kind: 'open' } | { readonly kind: 'worker'; readonly id: Id; readonly n: bigint } | { readonly kind: 'team'; readonly n: bigint; readonly seats: bigint }
export type Pair = { readonly kind: 'open' } | { readonly kind: 'worker'; readonly id: Id }
export type Stock = { readonly kind: 'full'; readonly value: bigint } | { readonly kind: 'low'; readonly value: bigint }
export type Row = { readonly cover: Cover | null; readonly id: Id | null; readonly n: bigint | null; readonly stock: Stock }
`

// The directory sits inside the package so that @zodacjs/stdlib resolves through the package's own dependencies.
function compiled(body: string): CompileResult {
  const dir = fs.mkdtempSync(path.join(import.meta.dirname, 'tmp-ordinary-'))
  try {
    const file = path.join(dir, 'case.theorem.ts')
    fs.writeFileSync(file, TYPES + body)
    return compileFile(file, { sourceRoot: dir })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const f = (params: string, result: string, ...body: readonly string[]): string =>
  `export function f(${params}): ${result} {\n${body.map((line) => `  ${line}\n`).join('')}}\n`

const codes = (body: string): readonly string[] => {
  const result = compiled(body)
  return result.ok ? [] : result.diagnostics.map((d) => d.code)
}

function bodyOf(source: string): AstExpr {
  const result = compiled(source)
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  const body = result.module.functions.at(-1)?.body
  if (body === undefined) throw new Error('no function')
  return body
}

const TESTED_ONCE = "if (s.kind === 'open') return true"

test.each([
  ['the variant that is left', f('s: Pair, id: Id', 'boolean', TESTED_ONCE, 'return s.id === id')],
  ['the other half of a ternary', f('s: Pair, id: Id', 'boolean', "return s.kind === 'open' ? true : s.id === id")],
  ['after ||', f('s: Pair, id: Id', 'boolean', "return s.kind === 'open' || s.id === id")],
  ['after && in a condition', f('s: Pair, id: Id, on: boolean', 'bigint', "if (on && s.kind !== 'open' && s.id === id) return 1n", 'return 2n')],
  ['after a negated test', f('s: Pair, id: Id', 'boolean', "return !(s.kind === 'open') && s.id === id")],
  ['several ruled out', f('s: Seat, n: bigint', 'boolean', TESTED_ONCE, "if (s.kind === 'worker') return false", 'return s.seats > n')],
  ['two ruled out in one condition', f('s: Seat', 'bigint', "if (s.kind === 'open' || s.kind === 'worker') return 0n", 'return s.seats')],
  ['a field all variants left have', f('s: Seat', 'bigint', "if (s.kind === 'open') return 0n", 'return s.n')],
  ['in a default', f('s: Seat', 'bigint', 'switch (s.kind) {', "case 'open':", 'return 0n', "case 'worker':", 'return 1n', 'default:', 'return s.seats', '}')],
  ['after a null check', f('s: Pair | null, id: Id', 'boolean', "return s !== null && s.kind !== 'open' && s.id === id")],
  ['in a callback', f('ss: readonly Pair[], id: Id', 'readonly Pair[]', "return ss.filter((s) => s.kind === 'open' || s.id === id)")],
  ['in a loop', f('ss: readonly Seat[]', 'bigint', 'let t = 0n', 'for (const s of ss) {', "if (s.kind !== 'open') t += s.n", '}', 'return t')],
])('a field can be read: %s', (_, source) => {
  expect(codes(source)).toStrictEqual([])
})

test.each([
  ['before any test', f('s: Seat', 'bigint', 'return s.n'), 'S100'],
  ['that not all variants left have', f('s: Seat', 'bigint', "if (s.kind === 'open') return 0n", 'return s.seats'), 'S100'],
])('a field cannot be read %s', (_, source, code) => {
  expect(codes(source)).toStrictEqual([code])
})

test('a recursive call may pass a field of the variants that are left', () => {
  const tree =
    "export type Tree = { readonly kind: 'leaf' } | { readonly kind: 'one'; readonly next: Tree } | { readonly kind: 'two'; readonly next: Tree; readonly n: bigint }\n"
  expect(codes(tree + f('t: Tree', 'bigint', "if (t.kind === 'leaf') return 0n", 'return f(t.next) + 1n'))).toStrictEqual([])
  expect(codes(tree + f('t: Tree', 'bigint', "if (t.kind === 'leaf') return 0n", 'return f(t) + 1n'))).toStrictEqual(['S131'])
})

test('a switch needs a case only for the variants that are left', () => {
  const cases = ['switch (s.kind) {', "case 'worker':", 'return s.id === id', "case 'team':", 'return s.seats > 1n', '}']
  const body = bodyOf(f('s: Seat, id: Id', 'boolean', TESTED_ONCE, ...cases))
  expect(body).toMatchObject({
    kind: 'match',
    arms: [{ tag: 'open' }],
    default: { kind: 'match', arms: [{ tag: 'worker' }], default: { kind: 'cmp', left: { kind: 'field', name: 'seats' } } },
  })
  expect(codes(f('s: Seat, id: Id', 'boolean', TESTED_ONCE, ...cases.slice(0, 3), '}', 'return true'))).toContain('S121')
})

test('a switch with one variant left is the body of its case', () => {
  const body = bodyOf(f('s: Pair, id: Id', 'boolean', TESTED_ONCE, 'switch (s.kind) {', "case 'worker':", 'return s.id === id', '}'))
  expect(body).toMatchObject({ kind: 'match', arms: [{ tag: 'open' }], default: { kind: 'cmp' } })
})

test('a switch on fixed text needs a case only for the values that are left', () => {
  const rest = ['switch (c) {', "case 'part':", 'return 1n', "case 'off':", 'return 0n', '}']
  expect(codes(f('c: Cover', 'bigint', "if (c === 'all') return 2n", ...rest))).toStrictEqual([])
  expect(codes(f('c: Cover', 'bigint', ...rest, 'return 3n'))).toContain('S121')
})

const SWITCH_REST = ['switch (s.kind) {', "case 'worker':", 'return s.n', "case 'team':", 'return s.seats', '}']

test.each([
  ['a switch', f('s: Seat, on: boolean', 'bigint', "if (s.kind === 'open' || (s.kind === 'worker' && on)) return 1n", ...SWITCH_REST)],
  [
    'another tag test',
    f('s: Seat, n: bigint', 'bigint', "if (s.kind === 'worker' && s.n === n) return 1n", "if (s.kind === 'team') return s.seats", 'return 0n'),
  ],
  [
    'a null check',
    f('s: Pair | null, id: Id', 'bigint', "if (s !== null && s.kind === 'worker' && s.id === id) return 1n", 'if (s === null) return 2n', 'return 3n'),
  ],
  [
    'a null check, and what is left',
    f('s: Seat | null', 'bigint', "if (s !== null && s.kind === 'open') return 0n", 'if (s === null) return 1n', 'return s.n'),
  ],
])('%s after a joined condition compiles on every path that leads there', (_, source) => {
  expect(codes(source)).toStrictEqual([])
})

test.each([
  ['with ||', f('c: Cover', 'bigint', "if (c === 'all' || c === 'part') return 1n", 'switch (c) {', "case 'off':", 'return 0n', '}')],
  [
    'in the branch',
    f(
      'c: Cover',
      'bigint',
      "if (c === 'all' || c === 'part') {",
      'switch (c) {',
      "case 'all':",
      'return 1n',
      "case 'part':",
      'return 2n',
      '}',
      '}',
      'return 0n',
    ),
  ],
  [
    'when it may be null',
    f(
      'c: Cover | null',
      'bigint',
      "if (c === 'all') return 1n",
      'if (c === null) return 0n',
      'switch (c) {',
      "case 'part':",
      'return 2n',
      "case 'off':",
      'return 3n',
      '}',
    ),
  ],
])('fixed text is ruled out %s', (_, source) => {
  expect(codes(source)).toStrictEqual([])
})

test('a nullable field that TypeScript has narrowed is S105, as its type in Lean is still the wider one', () => {
  const result = compiled(f('row: Row, n: bigint', 'bigint', 'if (row.n === n) return row.n', 'return 0n'))
  expect(result.ok ? [] : result.diagnostics.map((d) => [d.code, d.rewrite])).toStrictEqual([
    ['S105', 'Put `row.n` in a const, test that and read it: const value = row.n.'],
  ])
  expect(codes(f('row: Row, d: bigint | null', 'bigint | null', 'if (row.n !== null) return row.n', 'return d ?? row.n'))).toStrictEqual([])
})

test('a chain of tests that reads no such field keeps a match over the whole union for each', () => {
  const body = bodyOf(
    f('s: Seat', 'bigint', "if (s.kind === 'open') return 0n", "if (s.kind === 'worker') return 1n", "if (s.kind === 'team') return 2n", 'return 3n'),
  )
  expect(body).toMatchObject({ default: { kind: 'match', default: { kind: 'match', arms: [{ tag: 'team' }], default: { kind: 'int', value: '3' } } } })
})

test('a callback read outside the arms stays outside when only an inner arm reads a field of its variant', () => {
  const body = bodyOf(
    `export function add(a: bigint, b: bigint): bigint {\n  return a + b\n}\n` +
      f('s: Seat, xs: readonly bigint[]', 'bigint', "return s.kind === 'open' ? 0n : xs.reduce(add, 0n) + (s.kind === 'team' ? s.seats : 0n)"),
  )
  expect(body).toMatchObject({ kind: 'let', name: 'callback__1', body: { kind: 'match' } })
})

test.each([
  ['in the arm', f('s: Pair, id: Id', 'boolean', "if (s.kind === 'worker') {", 'const id2 = s.id', 'return id2 === id', '}', 'return true')],
  ['the same name in the arm', f('s: Seat', 'bigint', "if (s.kind === 'team') {", 'const seats = s.seats', 'return seats', '}', 'return 0n')],
  ['the same name in what is left', f('s: Seat', 'bigint', "if (s.kind === 'open') return 0n", 'const n = s.n', 'return n + s.n')],
])('a local may have the name of a field: %s', (_, source) => {
  expect(codes(source)).toStrictEqual([])
})

const nullCheck = { kind: 'ifNull', value: { kind: 'var', name: 'c' } }

test.each([
  ['fixed text', 'c: Cover | null', "c === 'all'"],
  ['fixed text on the left', 'c: Cover | null', "'all' !== c"],
  ['an id', 'c: Id | null, id: Id', 'c === id'],
  ['a whole number', 'c: bigint | null, n: bigint', 'n === c'],
  ['a boolean', 'c: boolean | null, b: boolean', 'c !== b'],
  ['a boolean literal', 'c: boolean | null', 'c === true'],
])('a T | null compared with a value is a null check: %s', (_, params, compared) => {
  expect(bodyOf(f(params, 'boolean', `return ${compared}`))).toMatchObject(nullCheck)
  expect(bodyOf(f(params, 'bigint', `return ${compared} ? 1n : 2n`))).toMatchObject(nullCheck)
})

test('the null side of a comparison gives what a difference gives', () => {
  expect(bodyOf(f('c: bigint | null', 'boolean', 'return c === 1n'))).toMatchObject({ then: { kind: 'bool', value: false } })
  expect(bodyOf(f('c: bigint | null', 'boolean', 'return c !== 1n'))).toMatchObject({ then: { kind: 'bool', value: true } })
})

test.each([
  ['a call that takes the value', f('c: bigint | null, n: bigint', 'bigint', 'if (c === n) return c + 1n', 'return 0n')],
  ['after !==', f('c: Id | null, id: Id', 'Id', 'if (c !== id) return id', 'return c')],
  ['after &&', f('c: bigint | null, n: bigint', 'boolean', 'return c === n && c > 3n')],
  ['a second test', f('c: Cover | null', 'bigint', "if (c === 'all') return 1n", "if (c === 'part') return 2n", 'return c === null ? 0n : 3n')],
])('where a T | null equals a value, it is that value: %s', (_, source) => {
  expect(codes(source)).toStrictEqual([])
})

test('two values that may both be null are equal when both are', () => {
  expect(bodyOf(f('c: Id | null, d: Id | null', 'boolean', 'return c === d'))).toMatchObject({
    ...nullCheck,
    then: { kind: 'ifNull', value: { name: 'd' }, then: { value: true }, else: { value: false } },
    else: { kind: 'ifNull', value: { name: 'd' }, then: { value: false }, else: { kind: 'cmp', op: 'eq' } },
  })
})

test('a field or a call that may be null is evaluated once, the left side first', () => {
  const first = 'export function first(rows: readonly Row[]): Id | null {\n  return rows.reduce<Id | null>((acc, row) => row.id, null)\n}\n'
  const body = bodyOf(first + f('a: readonly Row[], b: readonly Row[]', 'boolean', 'return first(a) === first(b)'))
  expect(body).toMatchObject({
    kind: 'let',
    value: { kind: 'call', args: [{ name: 'a' }] },
    body: { kind: 'let', value: { kind: 'call', args: [{ name: 'b' }] } },
  })
  expect(JSON.stringify(body).match(/"first"/g)).toHaveLength(2)
  expect(codes(f('row: Row, d: Cover | null', 'bigint', "return row.cover === 'all' && d !== null ? 1n : 0n"))).toStrictEqual([])
})

test.each([
  ['an id that may be null with a literal', f('c: Id | null', 'boolean', "return c === ('x' as Id)"), 'S140'],
  ['a string that may be null with a literal', f('c: string | null', 'boolean', "return c === 'x'"), 'S140'],
  ['records', f('c: Row | null, r: Row', 'boolean', 'return c === r'), 'S107'],
  ['two records that may be null', f('c: Row | null, r: Row | null', 'boolean', 'return c === r'), 'S107'],
])('still rejected: %s', (_, source, code) => {
  expect(codes(source)).toContain(code)
})

test('more null checks than the limit of paths are S138, also when a comparison makes them', () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'g']
  const source = (count: number) => {
    const used = names.slice(0, count)
    return f(
      `${used.map((name) => `${name}: bigint | null`).join(', ')}, n: bigint`,
      'bigint',
      `if (${used.map((name) => `${name} === n`).join(' || ')}) return 1n`,
      'return n',
    )
  }
  expect(codes(source(5))).toStrictEqual([])
  expect(codes(source(6))).toStrictEqual(['S138'])
})

test.each([
  ['fixed text', 'cs: readonly (Cover | null)[]', "cs.includes('all')"],
  ['an id', 'ids: readonly (Id | null)[], id: Id', 'ids.includes(id)'],
  ['an id that may be null', 'ids: readonly (Id | null)[], id: Id | null', 'ids.includes(id)'],
  ['null', 'ns: readonly (bigint | null)[]', 'ns.includes(null)'],
  ['a boolean', 'bs: readonly (boolean | null)[]', 'bs.includes(true)'],
])('includes on a list that can hold null: %s', (_, params, call) => {
  expect(bodyOf(f(params, 'boolean', `return ${call}`))).toMatchObject({ kind: 'some', item: 'includes__item' })
})

test('includes binds a computed value before the list is read, also with null in the list', () => {
  expect(bodyOf(f('ns: readonly (bigint | null)[], n: bigint', 'boolean', 'return ns.includes(n + 1n)'))).toMatchObject({
    kind: 'let',
    name: 'includes__value',
    body: { kind: 'some' },
  })
})

test('includes on a list of records that can hold null is S107', () => {
  expect(codes(f('rows: readonly (Row | null)[], row: Row', 'boolean', 'return rows.includes(row)'))).toStrictEqual(['S107'])
})

test('a test for the only variant left is decided on the path that leaves it', () => {
  const body = ["if (t.kind === 'b' && t.m === n) return 1n", "if (t.kind === 'a') return t.n", 'return t.m ?? 0n']
  const type = "export type Two = { readonly kind: 'a'; readonly n: bigint } | { readonly kind: 'b'; readonly m: bigint | null }\n"
  expect(bodyOf(`${type}${f('t: Two, n: bigint', 'bigint', ...body)}`)).toMatchObject({
    kind: 'match',
    default: { kind: 'field', record: { name: 't' }, name: 'n' },
  })
  const text = "export type Way = 'in' | 'out'\n"
  const rest = ["if (w === 'in' && m === n) return 1n", "if (w === 'out') return 2n", 'switch (w) {', "case 'in':", 'return 3n', '}']
  expect(codes(`${text}${f('w: Way, m: bigint | null, n: bigint', 'bigint', ...rest)}`)).toStrictEqual([])
})

test('a test for a fixed value that is ruled out is decided on that path', () => {
  const type = "export type Size = 'a' | 'b' | 'c'\n"
  const inner = ["if (m === 'b') return 1n", 'switch (m) {', "case 'a':", 'return 2n', "case 'c':", 'return 3n', '}']
  const body = bodyOf(`${type}${f('m: Size, on: boolean', 'bigint', "if (m === 'a' || on) {", ...inner, '}', 'return 4n')}`)
  expect(body).toMatchObject({ kind: 'match', arms: [{ body: { kind: 'int', value: '2' } }] })
})

test('a fixed text compares with a field a test has found to hold a value', () => {
  const type = "export type Size = 'a' | 'b'\nexport type Box = { readonly side: Size | null }\n"
  expect(codes(`${type}${f('p: Box, q: Box', 'bigint', 'if (q.side === null) return 0n', 'return p.side === q.side ? 1n : 2n')}`)).toStrictEqual([])
})

test('v ?? null is v', () => {
  expect(bodyOf(f('v: bigint | null', 'bigint | null', 'return v ?? null'))).toStrictEqual({ kind: 'var', name: 'v' })
  expect(bodyOf(f('row: Row', 'bigint | null', 'return row.n ?? null'))).toMatchObject({ kind: 'field', name: 'n' })
})

test('a field every variant has is read from a union that is itself a field, bound first', () => {
  expect(bodyOf(f('row: Row', 'bigint', 'return row.stock.value'))).toMatchObject({
    kind: 'let',
    name: 'union__read',
    value: { kind: 'field', name: 'stock' },
    body: { kind: 'field', record: { name: 'union__read' }, name: 'value' },
  })
})

test('a literal other than zero, written in place, divides', () => {
  expect(bodyOf(f('a: bigint', 'bigint', 'return a / 10000n'))).toMatchObject({ kind: 'bin', op: 'div', right: { kind: 'int', value: '10000' } })
  expect(bodyOf(f('a: bigint', 'bigint', 'return a % (60n)'))).toMatchObject({ kind: 'bin', op: 'mod' })
  expect(codes(f('a: bigint', 'bigint', 'return a / 0n'))).toStrictEqual(['S110'])
  expect(codes(f('a: bigint', 'bigint', 'const n = 5n', 'return a / n'))).toStrictEqual(['S110'])
})
