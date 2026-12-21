import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'
import { type CompileResult, compileFile } from '../src/index.ts'

function lines(...text: readonly string[]): string {
  return text.join('\n') + '\n'
}

const header = lines(
  'export type P = {',
  '  readonly x: bigint',
  '}',
  'export type Q = {',
  '  readonly p: P',
  '  readonly n: bigint',
  '}',
  'export function take(p: P): bigint {',
  '  return p.x',
  '}',
)

function compileCase(...text: readonly string[]): CompileResult {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expected-'))
  try {
    const file = path.join(dir, 'case.theorem.ts')
    fs.writeFileSync(file, header + lines(...text))
    return compileFile(file, { sourceRoot: dir })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

function found(result: CompileResult): readonly string[] {
  return result.ok ? [] : result.diagnostics.map((d) => `${d.code}:${d.line}:${d.column}`)
}

const accepted: readonly { readonly name: string; readonly source: readonly string[] }[] = [
  { name: 'a returned literal', source: ['export function f(a: bigint): P {', '  return { x: a }', '}'] },
  { name: 'an annotated const', source: ['export function f(a: bigint): bigint {', '  const p: P = { x: a }', '  return p.x', '}'] },
  { name: 'a call argument', source: ['export function f(a: bigint): bigint {', '  return take({ x: a })', '}'] },
  { name: 'a nested field value', source: ['export function f(a: bigint): Q {', '  return { p: { x: a }, n: a }', '}'] },
  { name: '?: branches in a return', source: ['export function f(a: bigint): P {', '  return a > 0n ? { x: a } : { x: 0n }', '}'] },
  {
    name: '?: branches in an annotated const',
    source: ['export function f(a: bigint): bigint {', '  const p: P = a > 0n ? { x: a } : { x: 0n }', '  return p.x', '}'],
  },
  {
    name: 'both branches of an if statement',
    source: ['export function f(a: bigint): P {', '  if (a > 0n) {', '    return { x: a }', '  }', '  return { x: 0n }', '}'],
  },
  { name: 'a parenthesised return', source: ['export function f(a: bigint): P {', '  return ({ x: a })', '}'] },
  {
    name: 'a fold with reduce<P> and a literal init',
    source: ['export function f(xs: readonly bigint[]): P {', '  return xs.reduce<P>((acc, v) => ({ x: acc.x + v }), { x: 0n })', '}'],
  },
  {
    name: 'a fold with a variable init and a literal expression body',
    source: ['export function f(xs: readonly bigint[], p: P): P {', '  return xs.reduce((acc, v) => ({ x: acc.x + v }), p)', '}'],
  },
  {
    name: 'a fold with a variable init and a literal returned from a block body',
    source: ['export function f(xs: readonly bigint[], p: P): P {', '  return xs.reduce((acc, v) => {', '    return { x: acc.x + v }', '  }, p)', '}'],
  },
  {
    name: 'a literal passed to take inside an int fold',
    source: ['export function f(xs: readonly bigint[]): bigint {', '  return xs.reduce((acc, v) => acc + take({ x: v }), 0n)', '}'],
  },
  {
    name: 'an arrow bound to a const of function type',
    source: ['export function f(a: bigint): bigint {', '  const g: (p: P) => bigint = (p) => p.x + a', '  return g({ x: a })', '}'],
  },
  {
    name: 'an arrow passed for a parameter of function type',
    source: [
      'export function call(g: (p: P) => bigint, p: P): bigint {',
      '  return g(p)',
      '}',
      'export function f(a: bigint): bigint {',
      '  return call((p) => p.x + a, { x: a })',
      '}',
    ],
  },
  {
    name: 'an arrow returned for a function result, its literal body typed by the result',
    source: ['export function f(a: bigint): (p: P) => P {', '  return (p) => ({ x: p.x + a })', '}'],
  },
  { name: 'an array literal item', source: ['export function f(a: bigint): readonly P[] {', '  return [{ x: a }, { x: 0n }]', '}'] },
  { name: 'an item after an array spread', source: ['export function f(ps: readonly P[], a: bigint): readonly P[] {', '  return [...ps, { x: a }]', '}'] },
  { name: 'an override after a record spread', source: ['export function f(q: Q, a: bigint): Q {', '  return { ...q, p: { x: a } }', '}'] },
  { name: 'a spread source', source: ['export function f(a: bigint): P {', '  return { ...{ x: a } }', '}'] },
]

test.each(accepted)('$name takes its record type from the expected type', ({ source }) => {
  expect(found(compileCase(...source))).toStrictEqual([])
})

const rejected: readonly { readonly name: string; readonly source: readonly string[]; readonly diagnostics: readonly string[] }[] = [
  {
    name: 'an unannotated const',
    source: ['export function f(a: bigint): bigint {', '  const p = { x: a }', '  return p.x', '}'],
    diagnostics: ['S114:12:13'],
  },
  {
    name: 'a field read on a literal',
    source: ['export function f(a: bigint): bigint {', '  return ({ x: a }).x', '}'],
    diagnostics: ['S114:12:11'],
  },
  {
    name: 'a fold with a literal init and no type argument, in a return',
    source: ['export function f(xs: readonly bigint[]): P {', '  return xs.reduce((acc, v) => ({ x: acc.x + v }), { x: 0n })', '}'],
    diagnostics: ['S114:12:33', 'S114:12:52'],
  },
  {
    name: 'a fold with a literal init and no type argument, in an annotated const',
    source: ['export function f(xs: readonly bigint[]): P {', '  const p: P = xs.reduce((acc, v) => ({ x: acc.x + v }), { x: 0n })', '  return p', '}'],
    diagnostics: ['S114:12:39', 'S114:12:58'],
  },
]

test.each(rejected)('$name has no expected type, so its literal is S114', ({ source, diagnostics }) => {
  expect(found(compileCase(...source))).toStrictEqual(diagnostics)
})

test('an arrow in a record field takes the field type, and calling the field is apply', () => {
  const result = compileCase(
    'export type R = {',
    '  readonly test: (p: P) => boolean',
    '  readonly n: bigint',
    '}',
    'export function make(a: bigint): R {',
    '  return { test: (p) => p.x > a, n: a }',
    '}',
    'export function check(r: R, p: P): boolean {',
    '  return r.test(p)',
    '}',
  )
  const functions = result.ok ? result.module.functions : []
  const a = { kind: 'var', name: 'a' }
  const p = { kind: 'var', name: 'p' }
  expect(JSON.stringify(functions.slice(1))).toBe(
    JSON.stringify([
      {
        name: 'make__lambda1',
        params: [
          { name: 'a', type: { kind: 'int' } },
          { name: 'p', type: { kind: 'record', name: 'P' } },
        ],
        result: { kind: 'bool' },
        lifted: { parent: 'make', captures: ['a'] },
        body: { kind: 'cmp', op: 'gt', left: { kind: 'field', record: p, name: 'x' }, right: a },
      },
      {
        name: 'make',
        params: [{ name: 'a', type: { kind: 'int' } }],
        result: { kind: 'record', name: 'R' },
        body: {
          kind: 'record',
          type: 'R',
          fields: [
            { name: 'test', value: { kind: 'closure', fn: 'make__lambda1', captures: ['a'] } },
            { name: 'n', value: a },
          ],
        },
      },
      {
        name: 'check',
        params: [
          { name: 'r', type: { kind: 'record', name: 'R' } },
          { name: 'p', type: { kind: 'record', name: 'P' } },
        ],
        result: { kind: 'bool' },
        body: { kind: 'apply', fn: { kind: 'field', record: { kind: 'var', name: 'r' }, name: 'test' }, args: [p] },
      },
    ]),
  )
})

test.each([
  {
    name: 'a block-bodied arrow with no result type and no expected type is S118',
    source: ['export function f(a: bigint): bigint {', '  const g = (x: bigint) => {', '    return x', '  }', '  return g(a)', '}'],
    diagnostics: ['S118:12:13'],
  },
  {
    name: 'an arrow taking fewer parameters than its expected function type is S112, as the Lean types would differ',
    source: ['export function f(a: bigint): bigint {', '  const g: (x: bigint) => bigint = () => a', '  return g(a)', '}'],
    diagnostics: ['S112:12:36'],
  },
])('$name', ({ source, diagnostics }) => {
  expect(found(compileCase(...source))).toStrictEqual(diagnostics)
})

test('the fold type argument types the literal init', () => {
  const result = compileCase('export function f(xs: readonly bigint[]): P {', '  return xs.reduce<P>((acc, v) => ({ x: acc.x + v }), { x: 0n })', '}')
  const body = result.ok ? result.module.functions.find((fn) => fn.name === 'f')?.body : undefined
  expect(body).toMatchObject({ kind: 'fold', init: { kind: 'record', type: 'P', fields: [{ name: 'x', value: { kind: 'int', value: '0' } }] } })
})

test('a literal argument keeps the parameter type when another parameter of the callee is rejected', () => {
  const result = compileCase(
    'export function g(p: P, n: unknown): bigint {',
    '  return p.x',
    '}',
    'export function f(a: bigint): bigint {',
    '  return g({ x: a }, a)',
    '}',
  )
  expect(found(result)).toStrictEqual(['S105:11:28'])
  const withThis = compileCase(
    'export function g(this: void, p: P): bigint {',
    '  return p.x',
    '}',
    'export function f(a: bigint): bigint {',
    '  return g({ x: a })',
    '}',
  )
  expect(found(withThis)).toStrictEqual(['S112:11:19'])
})

test('a comparison outside a condition is a boolean value, and a condition that is not a boolean is S106 alone', () => {
  const comparison = compileCase('export function f(a: bigint, b: bigint): bigint {', '  const t = a < b', '  return a', '}')
  expect(found(comparison)).toStrictEqual([])
  const body = comparison.ok ? comparison.module.functions.find((fn) => fn.name === 'f')?.body : undefined
  expect(body).toMatchObject({ kind: 'let', name: 't', type: { kind: 'bool' }, value: { kind: 'cmp', op: 'lt' } })
  const truthy = compileCase('export function f(a: bigint, b: bigint): bigint {', '  if (a && b) {', '    return a', '  }', '  return b', '}')
  expect(found(truthy)).toStrictEqual(['S106:12:7'])
})
