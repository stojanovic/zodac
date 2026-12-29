import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { type AstExpr, type AstModule, type CompileResult, compileFile, formatDiagnostic } from '../src/index.ts'

// The directory sits inside the package so that @zodacjs/stdlib resolves through the package's own dependencies.
function compileSource(source: string): CompileResult {
  const dir = fs.mkdtempSync(path.join(import.meta.dirname, 'tmp-text-'))
  try {
    const file = path.join(dir, 'case.theorem.ts')
    fs.writeFileSync(file, source)
    return compileFile(file, { sourceRoot: dir })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const TYPES = `import { type Brand, type Checked, equals, length } from '@zodacjs/stdlib'
export type WorkerId = Brand<string, 'WorkerId'>
export type State = 'open' | 'in-progress' | 'done'
export type Paid = 'open' | 'done'
export type Hold = { readonly owner: string; readonly state: State; readonly kind: State | null }
`
const FIRST_LINE = TYPES.split('\n').length

function moduleOf(source: string): AstModule {
  const result = compileSource(TYPES + source)
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  return result.module
}

function bodyOf(source: string): AstExpr | undefined {
  return moduleOf(source).functions.at(-1)?.body
}

/** The codes reported, each with its line counted from the first line after TYPES. */
function reports(source: string): readonly string[] {
  const result = compileSource(TYPES + source)
  return result.ok ? [] : result.diagnostics.map((d) => `${d.code}:${d.line - FIRST_LINE + 1}`)
}

const text = { kind: 'text' } as const
const state = { kind: 'choice', name: 'State' } as const
const read = (name: string) => ({ kind: 'var', name }) as const
const truth = (value: boolean) => ({ kind: 'bool', value }) as const

test('string, a brand over it and a union of texts are text types, in every position', () => {
  const module = moduleOf('export function f(a: string, b: WorkerId, c: State | null, d: readonly State[]): string {\n  return a\n}\n')
  expect(module.version).toBe(6)
  expect(module.types.slice(0, 2)).toStrictEqual([
    { kind: 'brand', name: 'WorkerId', base: text, check: null },
    { kind: 'choice', name: 'State', values: ['open', 'in-progress', 'done'] },
  ])
  expect(module.functions[0]?.params.map((param) => param.type)).toStrictEqual([
    text,
    { kind: 'brand', name: 'WorkerId' },
    { kind: 'nullable', inner: state },
    { kind: 'array', element: state },
  ])
  expect(module.functions[0]?.result).toStrictEqual(text)
})

test('fixed text written out where it is used is the declared type with the same values, in any order', () => {
  const module = moduleOf("export function f(a: 'done' | 'open', b: 'in-progress' | 'done' | 'open' | null): bigint {\n  return 0n\n}\n")
  expect(module.functions[0]?.params.map((param) => param.type)).toStrictEqual([
    { kind: 'choice', name: 'Paid' },
    { kind: 'nullable', inner: state },
  ])
  expect(reports("export function f(a: 'open' | 'closed'): bigint {\n  return 0n\n}\n")).toStrictEqual(['S119:1'])
  expect(reports("export function f(a: 'open' | 'closed' | null): bigint {\n  return 0n\n}\n")).toStrictEqual(['S119:1'])
})

test.each(['', ' ', '2xx', 'people:read', 'a.b', "it's", '«', 'é', '🙂', 'true', 'open', 'encode', 'none', 'State', '_', 'below', 'a\nb'])(
  'the value %j is accepted in a fixed text type and as a tag',
  (value) => {
    const written = JSON.stringify(value)
    const module = moduleOf(`export type T = ${written} | 'other'\nexport type U = { readonly kind: ${written} } | { readonly kind: 'other' }\n`)
    expect(module.types.find((type) => type.name === 'T')).toStrictEqual({ kind: 'choice', name: 'T', values: [value, 'other'] })
  },
)

test.each([
  ...['rec', 'recOn', 'casesOn', 'noConfusion', 'noConfusionType', 'ctorIdx', 'ctorElim', 'ctorElimType', 'ofNat', 'ofNat_ctorIdx'],
  ...['a»b', '\ud83d', 'a\udc00', 'a\r\nb', 'encode__x', 'text__x', 'true__', 'false__'],
])('the value %j, which Lean cannot name, is S139 in a fixed text type and as a tag', (value) => {
  const written = JSON.stringify(value)
  expect(reports(`export type T = ${written} | 'other'\n`)).toStrictEqual(['S139:1'])
  expect(reports(`export type U = { readonly kind: ${written} } | { readonly kind: 'other' }\n`)).toStrictEqual(['S139:1'])
})

test.each(['below', 'brecOn'])('the tag %s is S139 only in a union that contains itself', (tag) => {
  expect(reports(`export type U = { readonly kind: '${tag}' } | { readonly kind: 'node'; readonly next: U }\n`)).toStrictEqual(['S139:1'])
  expect(reports(`export type U = { readonly kind: '${tag}' } | { readonly kind: 'node'; readonly next: bigint }\n`)).toStrictEqual([])
})

test('two ids compare, and so do two values of one fixed text type', () => {
  expect(bodyOf('export function f(a: WorkerId, b: WorkerId): boolean {\n  return a !== b\n}\n')).toStrictEqual({
    kind: 'cmp',
    op: 'ne',
    left: read('a'),
    right: read('b'),
  })
  expect(bodyOf('export function f(a: State, h: Hold): boolean {\n  return a === h.state\n}\n')).toStrictEqual({
    kind: 'cmp',
    op: 'eq',
    left: read('a'),
    right: { kind: 'field', record: read('h'), name: 'state' },
  })
})

test('fixed text compared with a literal is a match, on a variable or on a value bound first', () => {
  const match = (on: string) => ({ kind: 'match', on, union: 'State', arms: [{ tag: 'in-progress', body: truth(true) }], default: truth(false) }) as const
  expect(bodyOf("export function f(s: State): boolean {\n  return 'in-progress' === s\n}\n")).toStrictEqual(match('s'))
  expect(bodyOf("export function f(h: Hold): boolean {\n  return h.state === 'in-progress'\n}\n")).toStrictEqual({
    kind: 'let',
    name: 'choice__read',
    type: state,
    value: { kind: 'field', record: read('h'), name: 'state' },
    body: match('choice__read'),
  })
})

test('a string literal takes the fixed text type its context expects, and names it', () => {
  expect(bodyOf("export function f(flag: boolean): State | null {\n  return flag ? 'done' : null\n}\n")).toStrictEqual({
    kind: 'if',
    cond: read('flag'),
    then: { kind: 'str', value: 'done', type: 'State' },
    else: { kind: 'null' },
  })
})

test('a switch on fixed text covers every value or has a default', () => {
  const body = bodyOf("export function f(p: Paid): bigint {\n  switch (p) {\n    case 'open':\n      return 1n\n    case 'done':\n      return 2n\n  }\n}\n")
  expect(body).toStrictEqual({
    kind: 'match',
    on: 'p',
    union: 'Paid',
    arms: [
      { tag: 'open', body: { kind: 'int', value: '1' } },
      { tag: 'done', body: { kind: 'int', value: '2' } },
    ],
    default: null,
  })
  // tsc --strict reports the missing return of a switch that is not exhaustive, so S121 shows where a statement cannot be reached.
  const doubled =
    "export function f(p: Paid): bigint {\n  switch (p) {\n    case 'open':\n      return 1n\n    case 'open':\n      return 2n\n    default:\n      return 3n\n  }\n}\n"
  expect(reports(doubled)).toStrictEqual(['S126:5'])
})

test('includes is some with an equality, and a computed value is bound before the list is read', () => {
  const item = read('includes__item')
  const some = (right: AstExpr) => ({ kind: 'some', array: read('xs'), item: item.name, body: { kind: 'cmp', op: 'eq', left: item, right } }) as const
  expect(bodyOf('export function f(xs: readonly string[], id: string): boolean {\n  return xs.includes(id)\n}\n')).toStrictEqual(some(read('id')))
  expect(bodyOf("export function f(xs: readonly State[]): boolean {\n  return xs.includes('done')\n}\n")).toStrictEqual(
    some({ kind: 'str', value: 'done', type: 'State' }),
  )
  expect(bodyOf('export function f(xs: readonly bigint[], n: bigint): boolean {\n  return xs.includes(n + 1n)\n}\n')).toStrictEqual({
    kind: 'let',
    name: 'includes__value',
    type: { kind: 'int' },
    value: { kind: 'bin', op: 'add', left: read('n'), right: { kind: 'int', value: '1' } },
    body: some(read('includes__value')),
  })
})

test('a branch on two ids of different types is a string', () => {
  const picked = 'export function f(a: WorkerId, b: string, flag: boolean): string {\n  const id = flag ? a : b\n  return id\n}\n'
  expect(bodyOf(picked)).toMatchObject({ kind: 'let', name: 'id', type: text })
})

const f = (params: string, result: string, value: string) => `export function f(${params}): ${result} {\n  return ${value}\n}\n`

test.each([
  ['an id compared with a literal', f('id: string', 'boolean', "id === 'system'"), 'S140:2'],
  ['a branded id compared with a plain one', f('a: WorkerId, b: string', 'boolean', 'a === b'), 'S140:2'],
  ['a branded id made up', f('n: bigint', 'WorkerId', "'w1' as WorkerId"), 'S140:2'],
  ['an id made up', f('n: bigint', 'string', "'w1'"), 'S140:2'],
  ['a switch on an id', 'export function f(id: string): bigint {\n  switch (id) {\n    default:\n      return 0n\n  }\n}\n', 'S140:2'],
  ['fixed text where an id is expected', f('s: State', 'string', 's'), 'S140:2'],
  ['fixed text of another type', f('p: Paid', 'State', 'p'), 'S140:2'],
  ['fixed text of another type in a list', f('ps: readonly Paid[]', 'readonly State[]', 'ps'), 'S140:2'],
  ['fixed text of another type compared', f('p: Paid, s: State', 'boolean', 'p === s'), 'S140:2'],
  ['fixed text of another type looked for', f('ss: readonly State[], p: Paid', 'boolean', 'ss.includes(p)'), 'S140:2'],
  ['fixed text of another type in a record', f('state: Paid, owner: string', 'Hold', '({ owner, state, kind: null })'), 'S140:2'],
  ['joined ids', f('a: string, b: string', 'string', 'a + b'), 'S115:2'],
  ['a template', f('a: string', 'string', '`${a}-x`'), 'S115:2'],
  ['ordered ids', f('a: string, b: string', 'boolean', 'a < b'), 'S115:2'],
  ['a character of an id', f('a: string', 'boolean', "a[0] === 'x'"), 'S115:2'],
  ['a search inside an id', f('a: string', 'boolean', "a.includes('x')"), 'S115:2'],
  ['a method of an id', f('a: string', 'boolean', "a.startsWith('x')"), 'S115:2'],
  ['a literal with no type', "export function f(n: bigint): bigint {\n  const s = 'open'\n  return n\n}\n", 'S115:2'],
  ['fixed text that may be null compared with another type', f('s: State | null, p: Paid', 'boolean', 's === p'), 'S140:2'],
  ['a record looked for in a list', f('hs: readonly Hold[], h: Hold', 'boolean', 'hs.includes(h)'), 'S107:2'],
  ['includes with a start index', f('xs: readonly bigint[]', 'boolean', 'xs.includes(1n, 0)'), 'S112:2'],
  ['a checked brand over text', "export type Code = Checked<string, 'Code'>\n", 'S112:1'],
  ['one value written twice', "export type T = 'a' | 'a'\n", 'S115:1'],
  ['fixed text with type parameters', "export type T<A> = 'a' | 'b'\n", 'S112:1'],
])('%s is rejected', (_, source, at) => {
  expect(reports(source)[0]).toBe(at)
  expect(new Set(reports(source).map((report) => report.slice(0, 4)))).toStrictEqual(new Set([at.slice(0, 4)]))
})

test('the length of an id is S115, which does not advise the length of an array', () => {
  expect(reports('export function f(a: string): bigint {\n  const n = a.length\n  return 0n\n}\n')).toStrictEqual(['S115:2'])
})

test.each([
  ['two fixed text types', 'flag: boolean, s: State, p: Paid', 'flag ? s : p'],
  ['fixed text and an id', 'flag: boolean, s: State, id: string', 'flag ? id : s'],
  ['two lists', 'flag: boolean, ss: readonly State[], ps: readonly Paid[]', 'flag ? ss : ps'],
  ['the sides of a null check', 's: State | null, p: Paid', 's === null ? p : s'],
  ['a null check joined with a comparison', 's: State | null, p: Paid', "s !== null && s === 'open' ? s : p"],
])('branches that mix %s are rejected where no type is expected', (_, params, value) => {
  expect(reports(`export function f(${params}): bigint {\n  const x = ${value}\n  return 0n\n}\n`)).toStrictEqual(['S140:2'])
})

test('a switch in a callback that mixes two text types is rejected', () => {
  const source =
    "export function f(ps: readonly Paid[], s: State): bigint {\n  const xs = ps.map((p) => {\n    switch (p) {\n      case 'open':\n        return p\n      default:\n        return s\n    }\n  })\n  return length(xs)\n}\n"
  expect(reports(source)).toStrictEqual(['S140:3'])
})

test('a null check and a comparison with a fixed value narrow in one condition', () => {
  expect(reports(f('k: State | null', 'boolean', "k !== null && (k === 'open' || k === 'done')"))).toStrictEqual([])
  expect(
    reports("export function f(h: Hold, id: string): State | null {\n  if (h.owner !== id || h.state === 'open') return null\n  return h.state\n}\n"),
  ).toStrictEqual([])
})
