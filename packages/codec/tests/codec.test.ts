import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { CodecError, FunctionRef, decode, encode, fromJson, toJson, type Value } from '../src/index.ts'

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
    expect(messageOf(() => encode({ a: [1n, { b: 1 }] } as never))).toMatch(/^\$\.a\[1\]\.b:/)
  })

  test('names the root for undefined', () => {
    expect(messageOf(() => encode(undefined as never))).toMatch(/^\$:/)
  })

  test('passes strings, booleans and null through', () => {
    expect(toJson(['1', true, false, null, ''])).toStrictEqual(['1', true, false, null, ''])
    expect(encode({ s: '15000' })).toBe('{"s":"15000"}')
  })

  test('names the path of a lone surrogate', () => {
    expect(messageOf(() => encode({ s: ['ok', 'a\uD800'] }))).toMatch(/^\$\.s\[1\]: .*surrogate/)
  })

  test.each([
    ['a number', 1],
    ['NaN', Number.NaN],
    ['a boxed string', Object('s')],
    ['a boxed boolean', Object(true)],
    ['a function', () => 1n],
    ['a symbol', Symbol('s')],
    ['a class instance', new Map()],
    ['a boxed bigint', Object(1n)],
    ['an invalid key', { 'a b': 1n }],
    ['a dollar key', { $bigint: '1' }],
    ['a plain object spelling the function tag', { $fn: 'f' }],
    ['a function with an empty zodacName', Object.assign(() => 1n, { zodacName: '' })],
    ['a function with a zodacName that is not a string', Object.assign(() => 1n, { zodacName: 1n })],
    ['a function with a lone surrogate zodacName', Object.assign(() => 1n, { zodacName: 'f\uD800' })],
    ['a FunctionRef with an empty name', new FunctionRef('')],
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

  test('tags a function by its zodacName, not its JavaScript name', () => {
    function double(x: bigint): bigint {
      return x * 2n
    }
    expect(encode({ f: Object.assign(double, { zodacName: 'twice' }) })).toBe('{"f":{"$fn":"twice"}}')
    expect(toJson([new FunctionRef('g')])).toStrictEqual([{ $fn: 'g' }])
  })

  test('names the path of a function without a zodacName', () => {
    expect(messageOf(() => encode({ a: [0n, () => 1n] } as never))).toMatch(/^\$\.a\[1\]: .*zodacName/)
  })

  test('rejects a zodacName getter without running it', () => {
    let ran = false
    const getter = Object.defineProperty(() => 1n, 'zodacName', {
      get: () => {
        ran = true
        return 'f'
      },
    })
    expect(messageOf(() => encode(getter as never))).toMatch(/^\$: .*zodacName/)
    expect(ran).toBe(false)
  })

  test('ignores a zodacName inherited from a prototype', () => {
    const inherited = Object.setPrototypeOf(
      () => 1n,
      Object.assign(() => 0n, { zodacName: 'f' }),
    ) as () => bigint
    expect(() => encode(inherited as never)).toThrow(CodecError)
  })
})

describe('decode', () => {
  test('turns a syntax error into a CodecError at the root', () => {
    expect(messageOf(() => decode('{'))).toMatch(/^\$:/)
  })

  test('names the path of a bad element', () => {
    expect(messageOf(() => decode('{"a":[{"$bigint":"1"},1]}'))).toMatch(/^\$\.a\[1\]:/)
  })

  test('accepts strings, booleans and null', () => {
    expect(decode('[true,null,"a"]')).toStrictEqual([true, null, 'a'])
    expect(fromJson('15000')).toBe('15000')
  })

  test('keeps a string that looks like an integer a string', () => {
    expect(decode('{"$bigint":"1"}')).toBe(1n)
    expect(decode('"1"')).toBe('1')
  })

  test('rejects a lone surrogate escape at its path', () => {
    expect(messageOf(() => decode('{"x":"\\ud800"}'))).toMatch(/^\$\.x: .*surrogate/)
  })

  test('accepts a surrogate pair', () => {
    expect(decode('"\\ud83d\\ude00"')).toBe('\u{1F600}')
  })

  test.each([
    ['{"$bigint":"1","$bigint":"2"}', /^\$: .*duplicate key "\$bigint"/],
    ['{"x":[{"a":{"b":null},"a":null}]}', /^\$\.x\[0\]: .*duplicate key "a"/],
    ['[null,{"a":[],"b":{"c":null,"c":null}}]', /^\$\[1\]\.b: .*duplicate key "c"/],
  ])('names the object holding a duplicate key in %s', (input, message) => {
    expect(messageOf(() => decode(input))).toMatch(message)
  })

  test('fromJson rejects a number and undefined', () => {
    expect(messageOf(() => fromJson(1))).toMatch(/^\$:/)
    expect(messageOf(() => fromJson(undefined))).toMatch(/^\$:/)
  })

  test('keeps a __proto__ field as data', () => {
    const value = decode('{"__proto__":{"$bigint":"7"}}')
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype)
    expect(Object.keys(value as object)).toStrictEqual(['__proto__'])
    expect(encode(value)).toBe('{"__proto__":{"$bigint":"7"}}')
  })

  test('fromJson rejects a raw bigint and a class instance', () => {
    expect(() => fromJson(1n)).toThrow(CodecError)
    expect(() => fromJson(new Date(0))).toThrow(CodecError)
  })

  test('turns the function tag into a FunctionRef', () => {
    expect(decode('{"g":{"$fn":"double"}}')).toStrictEqual({ g: new FunctionRef('double') })
    expect(decode('{"$fn":"double"}')).toBeInstanceOf(FunctionRef)
  })

  test('fromJson rejects a function and a FunctionRef, which are not JSON', () => {
    expect(() => fromJson(Object.assign(() => 1n, { zodacName: 'f' }))).toThrow(CodecError)
    expect(() => fromJson(new FunctionRef('f'))).toThrow(CodecError)
  })

  test.each([
    ['{"a":[{"$fn":1}]}', /^\$\.a\[0\]\.\$fn: a number, which is not a function name/],
    ['{"$fn":""}', /^\$\.\$fn: "", which is not a function name/],
    ['{"$fn":"f","x":null}', /^\$: .*"\$fn"/],
  ])('names the path of a bad function tag in %s', (input, message) => {
    expect(messageOf(() => decode(input))).toMatch(message)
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
    { kind: 'approved', amount: 500n },
    { ok: true, value: 1n },
    { ok: false, error: { kind: 'divisionByZero' } },
    [true, null, 'a', false, ''],
    { name: null, count: 0n },
    '',
    'with "quotes" and \\ and \n and \u{1F600}',
    true,
    false,
    null,
    new FunctionRef('double'),
    { f: new FunctionRef('lifted'), n: [new FunctionRef('g'), 1n] },
  ]
  for (const value of values) {
    expect(decode(encode(value))).toStrictEqual(value)
  }
})
