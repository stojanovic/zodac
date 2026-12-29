import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { compileFile, DIAGNOSTICS } from '../src/index.ts'

const TYPES = `import { type Brand } from '@zodacjs/stdlib'
export type Scope = { readonly kind: 'guest' } | { readonly kind: 'member'; readonly id: bigint } | { readonly kind: 'owner'; readonly id: bigint; readonly since: bigint }
export type Box = { readonly scope: Scope }
export type Mixed = { readonly kind: 'a'; readonly v: bigint } | { readonly kind: 'b'; readonly v: boolean }
`

/** The reason and the rewrite of the only diagnostic. */
function message(body: string): readonly [string, string, string] {
  const dir = fs.mkdtempSync(path.join(import.meta.dirname, 'tmp-messages-'))
  try {
    const file = path.join(dir, 'case.theorem.ts')
    fs.writeFileSync(file, TYPES + body)
    const result = compileFile(file, { sourceRoot: dir })
    if (result.ok) throw new Error('it compiles')
    expect(result.diagnostics).toHaveLength(1)
    const [d] = result.diagnostics
    return [d?.code ?? '', d?.reason ?? '', d?.rewrite ?? '']
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const f = (params: string, result: string, ...body: readonly string[]): string => `export function f(${params}): ${result} {\n${body.join('\n')}\n}\n`

test('S112 on a field of a variant names the check that is missing', () => {
  const inValue = (test_: string, field: string) =>
    f('scope: Scope', 'bigint', `if (${test_}) return 0n`, `const g = (n: bigint): bigint => n + scope.${field}`, 'return g(1n)')
  expect(message(inValue("scope.kind !== 'owner'", 'since'))).toEqual([
    'S112',
    '`scope` is not known to be an owner here, and `since` is a field of that variant only.',
    'A function value keeps nothing a test outside it found: test `scope.kind` inside it, or put `scope.since` in a const after the test and read that.',
  ])
  expect(message(inValue("scope.kind === 'guest'", 'id'))[1]).toBe(
    '`scope` is not known to be a member or an owner here, and `id` is a field of those variants only.',
  )
})

test('S112 on a variant of a union that is a field says to put the union in a const', () => {
  expect(message(f('box: Box', 'bigint', "return box.scope.kind === 'owner' ? box.scope.since : 0n"))).toEqual([
    'S112',
    '`box.scope` is not known to be an owner here, and `since` is a field of that variant only.',
    'Put `box.scope` in a const and test the `kind` of that const: a test narrows only a variable.',
  ])
})

test('S112 on a field whose type differs between the variants says to use a switch', () => {
  expect(message(f('m: Mixed', 'boolean', 'return m.v === true'))).toEqual([
    'S112',
    '`v` has another type in another variant of `Mixed`.',
    'Read it in a switch on `m.kind`, where each case knows the variant.',
  ])
})

test('S112 on a field of another type in the variants that are left names the types, not a missing test', () => {
  const three = "export type Three = { readonly kind: 'a'; readonly v: bigint } | { readonly kind: 'b'; readonly v: boolean } | { readonly kind: 'c' }\n"
  const [, reason] = message(three + f('t: Three', 'boolean', "if (t.kind === 'c') return true", 'return t.v === true'))
  expect(reason).toBe('`v` has another type in another variant of `Three`.')
  const held = 'export type Held = { readonly m: Mixed }\n'
  expect(message(held + f('h: Held', 'boolean', 'return h.m.v === true'))[2]).toBe(
    'Put `h.m` in a const and read it in a switch on the `kind` of that const, where each case knows the variant.',
  )
})

test('S112 after a test kept in a const does not speak of a function value', () => {
  expect(message(f('scope: Scope', 'bigint', "const isOwner = scope.kind === 'owner'", 'if (isOwner) return scope.since', 'return 0n'))[2]).toBe(
    'Test `scope.kind` itself where the field is read: a test kept in a const does not count.',
  )
})

test('S107 does not advise equals where it is refused', () => {
  const advice = (body: string) => message(body).slice(1).join(' ')
  expect(advice('export function f<T>(a: T, b: T): boolean {\n  return a === b\n}\n')).toBe(
    'A value of a type parameter can be of any type, also one that JavaScript compares by reference. Write the function for the type it is used with, or take the comparison as a parameter: isSame: (a: T, b: T) => boolean.',
  )
  expect(advice('export function f<T>(a: T): boolean {\n  return a === null\n}\n')).toContain('Write the function for the type')
  expect(advice(f('a: (x: bigint) => bigint, b: (x: bigint) => bigint', 'boolean', 'return a === b'))).toContain('Compare what the functions return.')
  const tree = "export type Tree = { readonly kind: 'leaf' } | { readonly kind: 'node'; readonly next: Tree }\n"
  expect(advice(tree + f('a: Tree, b: Tree', 'boolean', 'return a === b'))).toContain('For a type that contains itself, it calls itself.')
})

test('a constant whose function would not compile gets an example instead', () => {
  const example = 'Write a function without parameters and call it where the constant is used, such as function maxAmount(): bigint { return 100n }.'
  for (const constant of ['xs = [1n, 2n]', 'pair = { a: 1n }', 'max: bigint = 2n * 3n', '[x, y] = [1n, 2n]', 'rate = 5']) {
    expect(message(`const ${constant}\n`)[2], constant).toBe(example)
  }
})

test('S112 on a top-level const names the function to write', () => {
  expect(message('export const maxAmount: bigint = 10n * 10n\n')).toEqual([
    'S112',
    'At the top level, a const holds a whole number, a boolean or a fixed text, written as a literal.',
    'Write a function without parameters: export function maxAmount(): bigint { return 10n * 10n }',
  ])
  expect(message('const held: Box | null = null\n')[2]).toBe('Write a function without parameters: function held(): Box | null { return null }')
})

test('S107 on a strict comparison and on includes does not speak of loose equality', () => {
  const [code, reason, rewrite] = message(f('a: Box, b: Box', 'boolean', 'return a === b'))
  expect([code, reason]).toEqual(['S107', 'JavaScript compares records, lists and functions by reference, not by what they hold.'])
  expect(rewrite).toBe(
    'Use equals(a, b) from @zodacjs/stdlib. Where only one of the two can be null, check it for null first. === and !== compare bigint, boolean, text, a tag, and any of these with null.',
  )
  expect(message(f('as: readonly Box[], b: Box', 'boolean', 'return as.includes(b)'))).toEqual([
    'S107',
    'JavaScript finds a record or a list by reference, not by what it holds.',
    'Use some with equals from @zodacjs/stdlib: xs.some((x) => equals(x, y)).',
  ])
  expect(message(f('a: bigint', 'boolean', 'return a === null'))).toEqual([
    'S107',
    'This value can never be null.',
    'Remove the test, or type the value T | null.',
  ])
  expect(message(f('a: bigint, b: bigint', 'boolean', 'return a == b')).slice(1)).toEqual([DIAGNOSTICS.S107.reason, DIAGNOSTICS.S107.rewrite])
})

test('S116 on a name that is taken says so', () => {
  expect(message(f('a: bigint', 'bigint', 'if (a > 0n) {', 'const a = 1n', 'return a', '}', 'return 0n'))).toEqual([
    'S116',
    '`a` is already the name of something else here, and Lean would read one for the other.',
    'Give one of the two another name.',
  ])
  const reason = (name: string) => message(f(`${name}: bigint`, 'bigint', `return ${name}`))[1]
  expect(reason('until')).toBe('`until` is a word Lean keeps for itself.')
  expect(reason('length')).toBe('`length` is a name of @zodacjs/stdlib, and taken in every theorem file.')
  expect(reason('limit')).toBe('`limit` is a name the generated Lean uses itself.')
  expect(reason('a__b')).toBe(DIAGNOSTICS.S116.reason)
})

test.each([
  ['a tuple', f('a: readonly [bigint, bigint]', 'bigint', 'return 1n'), 'a record with a name for each part'],
  ['a tuple as the result', f('a: bigint', 'readonly [bigint, bigint]', 'return [a, a]'), 'a record with a name for each part'],
  ['an empty list without a type', f('a: bigint', 'bigint', 'const found = []', 'return a'), 'readonly bigint[] = []'],
  ['a let without a value', f('a: bigint', 'bigint', 'let due: bigint', 'if (a > 0n) due = 1n', 'else due = 2n', 'return due'), 'const due = isLong ? a : b'],
])('%s says what to write', (_, source, advice) => {
  const [code, , rewrite] = message(source)
  expect(code).toBe('S112')
  expect(rewrite).toContain(advice)
})
