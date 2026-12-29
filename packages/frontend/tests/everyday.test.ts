import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import type { AstExpr, AstFunction } from '../src/ast.ts'
import { compileFile, type CompileResult } from '../src/index.ts'

const TYPES = `import { type Brand, uncons } from '@zodacjs/stdlib'
export type State = 'open' | 'closed'
export type Line = { readonly price: bigint; readonly count: bigint; readonly state: State }
export type Order = { readonly lines: readonly Line[]; readonly credit: bigint | null; readonly first: Line }
export type Pay = { readonly kind: 'card'; readonly fee: bigint; readonly total: bigint } | { readonly kind: 'cash'; readonly total: bigint }
`

/** Compiles `main.theorem.ts`, and beside it `shared.theorem.ts` when it is given. */
function compiled(body: string, shared?: string): CompileResult {
  const dir = fs.mkdtempSync(path.join(import.meta.dirname, 'tmp-everyday-'))
  try {
    fs.writeFileSync(path.join(dir, 'main.theorem.ts'), TYPES + body)
    if (shared !== undefined) fs.writeFileSync(path.join(dir, 'shared.theorem.ts'), shared)
    return compileFile(path.join(dir, 'main.theorem.ts'), { sourceRoot: dir, modules: { 'shared.theorem.ts': 'Shared' } })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const f = (params: string, result: string, ...body: readonly string[]): string => `export function f(${params}): ${result} {\n  ${body.join('\n  ')}\n}\n`

function functionOf(source: string, shared?: string): AstFunction {
  const result = compiled(source, shared)
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics))
  const found = result.module.functions.find(({ name }) => name === 'f')
  if (found === undefined) throw new Error('no f')
  return found
}

const bodyOf = (source: string, shared?: string): AstExpr => functionOf(source, shared).body

function rejected(source: string): readonly (readonly [string, string])[] {
  const result = compiled(source)
  return result.ok ? [] : result.diagnostics.map(({ code, rewrite }) => [code, rewrite] as const)
}

const read = (record: string, name: string) => ({ kind: 'field', record: { kind: 'var', name: record }, name })

test('a const takes a record apart, one let per name in the written order', () => {
  expect(bodyOf(f('line: Line', 'bigint', 'const { count, price: each } = line', 'return each * count'))).toMatchObject({
    kind: 'let',
    name: 'count',
    value: read('line', 'count'),
    body: { kind: 'let', name: 'each', value: read('line', 'price'), body: { kind: 'bin', op: 'mul' } },
  })
})

test('a value that is no variable is bound once, before its fields are read', () => {
  expect(bodyOf(f('order: Order', 'bigint', 'const { price, count } = order.first', 'return price * count'))).toMatchObject({
    kind: 'let',
    name: 'fields__read',
    value: read('order', 'first'),
    body: { kind: 'let', name: 'price', value: read('fields__read', 'price'), body: { kind: 'let', name: 'count', value: read('fields__read', 'count') } },
  })
})

test('a name taken from a record is a variable like any other: a test narrows it', () => {
  const body = ['const { credit } = order', 'if (credit === null) return 0n', 'return credit']
  expect(bodyOf(f('order: Order', 'bigint', ...body))).toMatchObject({ kind: 'let', name: 'credit', body: { kind: 'ifNull' } })
})

test('what every variant has can be taken from a union, and the rest once a test has found the variant', () => {
  expect(bodyOf(f('pay: Pay', 'bigint', 'const { total } = pay', 'return total'))).toMatchObject({ kind: 'let', value: read('pay', 'total') })
  expect(bodyOf(f('pay: Pay', 'bigint', "if (pay.kind === 'cash') return 0n", 'const { fee, total } = pay', 'return fee + total'))).toMatchObject({
    kind: 'match',
    default: { kind: 'let', name: 'fee' },
  })
  const [[code, rewrite] = []] = rejected(f('pay: Pay', 'bigint', 'const { kind } = pay', "return kind === 'card' ? 1n : 2n"))
  expect(code).toBe('S112')
  expect(rewrite).toContain("pay.kind === 'card'")
})

test('a parameter taken apart is called params, or by its place when that name is taken', () => {
  const one = functionOf(f('{ price, count }: Line, extra: bigint', 'bigint', 'return price * count + extra'))
  expect(one.params.map(({ name }) => name)).toEqual(['params', 'extra'])
  expect(one.body).toMatchObject({ kind: 'let', name: 'price', value: read('params', 'price') })
  const two = functionOf(f('{ price }: Line, { count }: Line', 'bigint', 'return price * count'))
  expect(two.params.map(({ name }) => name)).toEqual(['params', 'params__2'])
  expect(functionOf(f('{ price }: Line, params: bigint', 'bigint', 'return price + params')).params.map(({ name }) => name)).toEqual(['params__1', 'params'])
})

test('a call and a function value take a parameter that is taken apart', () => {
  const each = 'export function each({ price, count }: Line): bigint {\n  return price * count\n}\n'
  expect(bodyOf(each + f('line: Line', 'bigint', 'return each(line)'))).toMatchObject({ kind: 'call', fn: 'each' })
  const lifted = compiled(f('lines: readonly Line[]', 'readonly bigint[]', 'const of = ({ price }: Line): bigint => price', 'return lines.map(of)'))
  expect(lifted.ok && lifted.module.functions[0]).toMatchObject({ name: 'f__lambda1', params: [{ name: 'params' }], body: { kind: 'let', name: 'price' } })
})

test.each([
  ['lines.map(({ price, count }) => price * count)', 'readonly bigint[]', { kind: 'map', item: 'item__fields' }],
  ["lines.filter(({ state }) => state === 'open')", 'readonly Line[]', { kind: 'filter', item: 'item__fields' }],
  ['lines.reduce((sum, { price }) => sum + price, 0n)', 'bigint', { kind: 'fold', acc: 'sum', item: 'item__fields' }],
])('an inline callback takes its item apart: %s', (call, result, expected) => {
  expect(bodyOf(f('lines: readonly Line[]', result, `return ${call}`))).toMatchObject({ ...expected, body: { kind: 'let' } })
})

test('for…of takes its item apart, also beside a const that does', () => {
  const loop = ['let sum = 0n', 'for (const { price, count } of lines) {', 'sum += price * count', '}', 'return sum']
  expect(bodyOf(f('lines: readonly Line[]', 'bigint', ...loop))).toMatchObject({
    body: { value: { kind: 'fold', item: 'item__fields', body: { kind: 'let' } } },
  })
  const inside = ['let sum = 0n', 'for (const line of lines) {', 'const { price } = line', 'sum += price', '}', 'return sum']
  expect(bodyOf(f('lines: readonly Line[]', 'bigint', ...inside))).toMatchObject({ body: { value: { kind: 'fold', item: 'line', body: { kind: 'let' } } } })
})

test('head and tail can be taken from what uncons gives', () => {
  const body = ['const next = uncons(ns)', 'if (next === null) return 0n', 'const { head, tail } = next', 'return tail.reduce((sum, n) => sum + n, head)']
  expect(rejected(f('ns: readonly bigint[]', 'bigint', ...body))).toEqual([])
})

test.each([
  ['const { price = 1n } = line', 'default'],
  ['const { price, ...others } = line', 'others'],
  ['const { first: { price } } = order', 'one level at a time'],
  ['const [a, b] = ns', 'elementAt(xs, 0n)'],
])('%s is S112 and says what to write', (declaration, advice) => {
  const [[code, rewrite] = []] = rejected(f('line: Line, order: Order, ns: readonly bigint[]', 'bigint', declaration, 'return 1n'))
  expect(code).toBe('S112')
  expect(rewrite).toContain(advice)
})

test('a field with a name Lean keeps for itself needs another one as a variable', () => {
  const type = 'export type Hold = { readonly until: bigint }\n'
  expect(rejected(type + f('hold: Hold', 'bigint', 'const { until } = hold', 'return until'))).toEqual([
    ['S116', 'Give it another name here: { until: untilValue }.'],
  ])
  expect(rejected(type + f('hold: Hold', 'bigint', 'const { until: end1 } = hold', 'return end1'))).toEqual([])
})

test('a name taken from a record that is in use already is S116', () => {
  expect(rejected(`const count = 1n\n${f('line: Line', 'bigint', 'const { count } = line', 'return count')}`).map(([code]) => code)).toEqual(['S116'])
})

test('a constant stands for its value, also negative, as a divisor and in a condition', () => {
  expect(bodyOf(`const MOST = 12n\n${f('n: bigint', 'boolean', 'return n >= MOST')}`)).toMatchObject({ kind: 'cmp', right: { kind: 'int', value: '12' } })
  expect(bodyOf(`export const LEAST: bigint = -3n\n${f('n: bigint', 'bigint', 'return n - LEAST')}`)).toMatchObject({ right: { kind: 'int', value: '-3' } })
  expect(bodyOf(`const SCALE = 10000n\n${f('n: bigint', 'bigint', 'return n / SCALE')}`)).toMatchObject({ kind: 'bin', op: 'div', right: { kind: 'int' } })
  expect(bodyOf(`const ON = true\n${f('on: boolean', 'boolean', 'return on && ON')}`)).toMatchObject({ kind: 'and', right: { kind: 'bool', value: true } })
  expect(bodyOf(`const START: State = 'open'\n${f('', 'State', 'return START')}`)).toMatchObject({ kind: 'str', value: 'open' })
})

test('an imported constant has its value, and one that is not imported does not', () => {
  const shared = 'export const MOST = 12n\nexport function one(): bigint {\n  return 1n\n}\n'
  expect(bodyOf(`import { MOST } from './shared.theorem.ts'\n${f('n: bigint', 'boolean', 'return n > MOST')}`, shared)).toMatchObject({
    right: { value: '12' },
  })
  expect(rejected(f('n: bigint', 'boolean', 'return n > MOST')).map(([code]) => code)).toEqual(['S100'])
})

test.each([
  ['const DAYS = [1n, 2n]', 'function without parameters'],
  ['const LIMIT = 2n * 3n', 'function without parameters'],
  ["const NAME = 'x'", 'type'],
  ['let count = 1n', 'function without parameters'],
  ['const A = 1n, B = 2n', 'const of its own'],
])('%s at the top of a file is rejected with what to write', (declaration, advice) => {
  const [[code, rewrite] = []] = rejected(`${declaration}\n${f('n: bigint', 'bigint', 'return n')}`)
  expect(code).toMatch(/^S1(12|15)$/)
  expect(rewrite).toContain(advice)
})

test('a constant that is rejected, or declared too low, is reported once and as a constant', () => {
  expect(rejected(`const LIMIT = 2n * 3n\n${f('n: bigint', 'bigint', 'return n + LIMIT')}`).map(([code]) => code)).toEqual(['S112'])
  expect(rejected(`${f('n: bigint', 'bigint', 'return n + LATER')}const LATER = 3n\n`)).toEqual([['S108', 'Move LATER to the top of the file.']])
})

test('a constant guards a recursion as its literal does', () => {
  const body = ['if (n <= NONE) return 0n', 'return n + f(n - ONE)']
  expect(rejected(`const NONE = 0n\nconst ONE = 1n\n${f('n: bigint', 'bigint', ...body)}`)).toEqual([])
  expect(rejected(`const NONE = -1n\nconst ONE = 1n\n${f('n: bigint', 'bigint', ...body)}`).map(([code]) => code)).toEqual(['S131'])
})

test('an entry of a map is taken apart like a record', () => {
  const imported = "import { entries, type OrderedMap } from '@zodacjs/stdlib'\n"
  const body = 'return entries(m).reduce((sum: bigint, { key, value }) => sum + key * value, 0n)'
  expect(rejected(imported + f('m: OrderedMap<bigint>', 'bigint', body))).toEqual([])
})

test('a constant is a name like any other: nothing else in the file has it', () => {
  expect(rejected(`const MOST = 1n\n${f('MOST: bigint', 'bigint', 'return MOST')}`).map(([code]) => code)).toEqual(['S116'])
  expect(rejected(`const until = 1n\n${f('n: bigint', 'bigint', 'return n')}`).map(([code]) => code)).toEqual(['S116'])
})

test.each([
  ['lines.toSorted((a, b) => (a.price < b.price ? -1 : 1))', 'readonly Line[]', 'sortBy'],
  ['ns.toSorted()', 'readonly bigint[]', 'sortBy'],
  ['ns.reduce((sum, n, i) => sum + n, 0n)', 'bigint', 'for...of'],
])('%s names what to use', (call, result, advice) => {
  const found = rejected(f('lines: readonly Line[], ns: readonly bigint[]', result, `return ${call}`))
  expect(found[0]?.[1]).toContain(advice)
})

test.each([
  ['Math.min(a, b)', 'min(a, b) from @zodacjs/stdlib'],
  ['Math.max(1n, b)', 'max(a, b) from @zodacjs/stdlib'],
  ['Math.abs(a - b)', '-n : n'],
  ['Math.floor(a)', 'a / b'],
  ['Math.sqrt(a)', 'outside the theorem file'],
])('%s on whole numbers says what to write, though TypeScript stops first', (call, advice) => {
  const [[code, rewrite] = []] = rejected(f('a: bigint, b: bigint', 'number', `return ${call}`))
  expect(code).toBe('S100')
  expect(rewrite).toContain(advice)
})

test('Math on numbers names what to write too, and another TypeScript error keeps its own text', () => {
  const found = rejected(f('a: number, b: number', 'number', 'return Math.min(a, b)'))
  expect(found.find(([code]) => code === 'S108')?.[1]).toContain('min(a, b) from @zodacjs/stdlib')
  expect(rejected(f('a: bigint', 'number', 'return Math.min(missing, 1)'))).toEqual([['S100', 'Fix the TypeScript error first.']])
})

test('the tag of a union used as a value says to compare it', () => {
  const [[code, rewrite] = []] = rejected(f('pay: Pay, other: Pay', 'boolean', 'const kind = pay.kind', "return kind === 'card'"))
  expect(code).toBe('S112')
  expect(rewrite).toContain("pay.kind === 'card'")
})
