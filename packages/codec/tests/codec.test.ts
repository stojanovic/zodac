import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { CodecError, decode, encode, fromJson, toJson, type Value } from '../src/index.ts'

interface Vectors {
  valid: { input: string; canonical: string }[]
  invalid: { input: string; why: string }[]
}

const vectors = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url), 'utf8')) as Vectors

function messageOf(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(CodecError)
    return (error as CodecError).message
  }
  throw new Error('expected a CodecError, but nothing was thrown')
}

describe('shared vectors', () => {
  test.each(vectors.valid)('valid $input', ({ input, canonical }) => {
    expect(encode(decode(input))).toBe(canonical)
    expect(encode(decode(canonical))).toBe(canonical)
  })

  test.each(vectors.invalid)('invalid $input ($why)', ({ input }) => {
    expect(() => decode(input)).toThrow(CodecError)
  })
})

describe('encode', () => {
  test('sorts keys and tags bigints', () => {
    expect(encode({ b: 1n, a: [2n] })).toBe('{"a":[{"$bigint":"2"}],"b":{"$bigint":"1"}}')
  })

  test('names the root for a number', () => {
    expect(messageOf(() => encode(1 as never))).toMatch(/^\$:/)
  })

  test('names the field for undefined', () => {
    expect(messageOf(() => encode({ x: undefined } as never))).toMatch(/^\$\.x:/)
  })

  test('names nested element and field paths', () => {
    expect(messageOf(() => encode({ a: [1n, { b: 's' }] } as never))).toMatch(/^\$\.a\[1\]\.b:/)
  })

  test.each([
    ['a string', '1'],
    ['a boolean', true],
    ['null', null],
    ['a function', () => 1n],
    ['a symbol', Symbol('s')],
    ['a class instance', new Map()],
    ['a boxed bigint', Object(1n)],
    ['an invalid key', { 'a b': 1n }],
    ['a dollar key', { $bigint: '1' }],
    ['a symbol key', { [Symbol('k')]: 1n }],
    ['an accessor', Object.defineProperty({}, 'x', { get: () => 1n, enumerable: true })],
    ['a sparse array', Object.assign(new Array<Value>(3), { 0: 1n, 2: 2n })],
  ])('rejects %s', (_, value) => {
    expect(() => encode(value as never)).toThrow(CodecError)
  })

  test('rejects a cycle instead of overflowing the stack', () => {
    const cyclic: Value[] = []
    cyclic.push(cyclic)
    expect(messageOf(() => encode(cyclic))).toMatch(/^\$\[0\]:/)
  })

  test('accepts a shared reference that is not a cycle', () => {
    const shared = { n: 1n }
    expect(encode([shared, shared])).toBe('[{"n":{"$bigint":"1"}},{"n":{"$bigint":"1"}}]')
  })

  test('accepts a null-prototype object', () => {
    const record = Object.assign(Object.create(null) as Record<string, Value>, { z: 0n, a: -1n })
    expect(encode(record)).toBe('{"a":{"$bigint":"-1"},"z":{"$bigint":"0"}}')
  })

  test('toJson builds the tagged form', () => {
    expect(toJson([-3n])).toStrictEqual([{ $bigint: '-3' }])
  })
})

describe('decode', () => {
  test('turns a syntax error into a CodecError at the root', () => {
    expect(messageOf(() => decode('{'))).toMatch(/^\$:/)
  })

  test('names the path of a bad element', () => {
    expect(messageOf(() => decode('{"a":[{"$bigint":"1"},true]}'))).toMatch(/^\$\.a\[1\]:/)
  })

  test('keeps a __proto__ field as data', () => {
    const value = decode('{"__proto__":{"$bigint":"7"}}')
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype)
    expect(Object.keys(value)).toStrictEqual(['__proto__'])
    expect(encode(value)).toBe('{"__proto__":{"$bigint":"7"}}')
  })

  test('fromJson rejects a raw bigint and a class instance', () => {
    expect(() => fromJson(1n)).toThrow(CodecError)
    expect(() => fromJson(new Date(0))).toThrow(CodecError)
  })
})

test('hand-written values round-trip', () => {
  const values: Value[] = [
    0n,
    -1n,
    2n ** 200n,
    -(2n ** 200n),
    [],
    {},
    [[[]]],
    [{}, [0n]],
    { a: { b: { c: [1n, -2n, { d: 3n }] } } },
    { _: 0n, Z: 1n, a9: [] },
    { approved: 24000n, escalated: 0n, rejected: 0n },
    { items: [{ id: 1n, amount: 5n }], total: 5n },
  ]
  for (const value of values) {
    expect(decode(encode(value))).toStrictEqual(value)
  }
})
