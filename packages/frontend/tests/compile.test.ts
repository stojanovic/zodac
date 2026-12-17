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

test('accepts every construct of the subset tour', () => {
  const module = moduleOf(compileFile(path.join(import.meta.dirname, 'fixtures/subset-tour.theorem.ts'), { sourceRoot: repoRoot }))
  expect(module.source).toBe('packages/frontend/tests/fixtures/subset-tour.theorem.ts')
  expect(module.functions.map((fn) => fn.name)).toStrictEqual(['negate', 'larger', 'clamp', 'sum', 'pathTotal'])
  expect(module.version).toBe(4)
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
