import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compileFiles, formatDiagnostic } from '@zodacjs/frontend'
import { afterAll, expect, test } from 'vitest'
import { type FunctionDecl, type Program, printProgram, type Type, type TypeDecl, typeText, without } from '../../src/programs/program.ts'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-program-'))
fs.mkdirSync(path.join(dir, 'node_modules/@zodacjs'), { recursive: true })
fs.symlinkSync(path.resolve(import.meta.dirname, '../../../stdlib'), path.join(dir, 'node_modules/@zodacjs/stdlib'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

function reports(source: string): readonly string[] {
  const file = path.join(dir, 'program.theorem.ts')
  fs.writeFileSync(file, source)
  return compileFiles([file], { sourceRoot: dir }).diagnostics.map(formatDiagnostic)
}

const int: Type = { kind: 'int' }
const line: Type = { kind: 'record', name: 'Line', fields: [{ name: 'price', type: int }] }
const nullable = (of: Type): Type => ({ kind: 'nullable', of })
const array = (of: Type): Type => ({ kind: 'array', of })
const text = (written: string): Type => ({ kind: 'text', text: written })

const type = (name: string, ...uses: readonly string[]): TypeDecl => ({ name, text: `export type ${name} = { readonly in${name}: bigint }`, uses })
const fn = (name: string, ...uses: readonly string[]): FunctionDecl => ({
  name,
  shape: 'arithmetic',
  params: [],
  result: int,
  text: `export function ${name}(): bigint {\n  return 1n\n}`,
  uses,
})
const written = (body: string): Program => ({ types: [], functions: [{ ...fn('sample'), text: body }] })
const names = (program: Program) => [program.types.map((decl) => decl.name), program.functions.map((decl) => decl.name)]

test.each<[Type, string]>([
  [int, 'bigint'],
  [{ kind: 'bool' }, 'boolean'],
  [line, 'Line'],
  [{ kind: 'union', name: 'Status', variants: [] }, 'Status'],
  [{ kind: 'id' }, 'string'],
  [{ kind: 'id', name: 'WorkerId' }, 'WorkerId'],
  [{ kind: 'choice', name: 'State', values: ['open', 'in-progress'] }, 'State'],
  [array({ kind: 'id' }), 'readonly string[]'],
  [nullable(line), 'Line | null'],
  [nullable(nullable(int)), 'bigint | null'],
  [array(int), 'readonly bigint[]'],
  [array(nullable(int)), 'readonly (bigint | null)[]'],
  [array(array(int)), 'readonly (readonly bigint[])[]'],
  [nullable(array(int)), '(readonly bigint[]) | null'],
  [array(text('Result<bigint, Refusal>')), 'readonly (Result<bigint, Refusal>)[]'],
  [nullable(text('(x: bigint) => bigint')), '((x: bigint) => bigint) | null'],
])('the text of %j is %s', (of, expected) => {
  expect(typeText(of)).toBe(expected)
})

test('the frontend reads nested types as they are printed', () => {
  const types = [nullable(array(int)), array(array(nullable(int))), array(text('OrderedMap<bigint>')), nullable(array(nullable(line)))]
  const functions = types.map((of, k) => ({
    ...fn(`same${k}`),
    text: `export function same${k}(given: ${typeText(of)}): ${typeText(of)} {\n  return given\n}`,
  }))
  const lineDecl = { name: 'Line', text: 'export type Line = { readonly price: bigint }', uses: [] }
  expect(reports(printProgram({ types: [lineDecl], functions }))).toEqual([])
})

test('a program that uses nothing of the library has no import', () => {
  expect(printProgram({ types: [type('Line')], functions: [fn('first'), fn('second')] })).toBe(
    [
      'export type Line = { readonly inLine: bigint }',
      'export function first(): bigint {\n  return 1n\n}',
      'export function second(): bigint {\n  return 1n\n}\n',
    ].join('\n\n'),
  )
})

test('the import names what the types and functions use, sorted, with the types marked', () => {
  const points = "export type Points = Checked<bigint, 'Points'>"
  const constructor = 'export function points(n: bigint): Points | null {\n  return n >= 0n ? (n as Points) : null\n}'
  const between = 'export function between(n: bigint): bigint {\n  return min(max(n, 0n), 9n)\n}'
  const functions = [
    { ...fn('points'), text: constructor },
    { ...fn('between'), text: between },
  ]
  const source = printProgram({ types: [{ name: 'Points', text: points, uses: [] }], functions })
  expect(source.split('\n')[0]).toBe("import { type Checked, max, min } from '@zodacjs/stdlib'")
  expect(reports(source)).toEqual([])
})

test('a field, a string, a comment and a part of a word are no use of the library', () => {
  const body = "// set\n/* get\n size */ const x = result.ok ? { kind: 'remove' } : maxPrice + minimum"
  expect(printProgram(written(body))).toBe(`${body}\n`)
})

test('a name after the dots of a spread is a use', () => {
  expect(printProgram(written('[...sortBy(xs, f)]'))).toMatch(/^import \{ sortBy \} from/)
})

test('without removes what uses the function through others and the types only that needed, and keeps the order', () => {
  const program = {
    types: [type('Inner'), type('Middle', 'Inner'), type('Shared'), type('Outer', 'Shared'), type('Own', 'Own')],
    functions: [fn('last', 'Shared'), fn('base', 'Middle'), fn('direct', 'base'), fn('through', 'direct', 'Own'), fn('other', 'Outer', 'last')],
  }
  expect(names(without(program, 'base'))).toEqual([
    ['Shared', 'Outer'],
    ['last', 'other'],
  ])
  expect(names(without(program, 'through'))).toEqual([
    ['Inner', 'Middle', 'Shared', 'Outer'],
    ['last', 'base', 'direct', 'other'],
  ])
  expect(names(without(program, 'last'))).toEqual([
    ['Inner', 'Middle', 'Own'],
    ['base', 'direct', 'through'],
  ])
})

test('without removes a type that names the function, and what uses that type', () => {
  const program = { types: [type('Points', 'points')], functions: [fn('points', 'Points'), fn('double', 'Points'), fn('other')] }
  expect(names(without(program, 'points'))).toEqual([[], ['other']])
  expect(names(without(program, 'other'))).toEqual([['Points'], ['points', 'double']])
})

test('without can leave nothing, and refuses a function the program does not have', () => {
  const program = { types: [type('Line')], functions: [fn('only', 'Line')] }
  expect(without(program, 'only')).toEqual({ types: [], functions: [] })
  expect(() => without(program, 'Line')).toThrow('no function Line')
})
