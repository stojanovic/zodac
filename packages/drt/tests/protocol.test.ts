import { describe, expect, test } from 'vitest'
import { parseReply, requestLine } from '../src/protocol.ts'

describe('requestLine', () => {
  test('writes the function name and the codec JSON of each argument', () => {
    const line = requestLine({ function: 'f', args: [1n, { b: [2n], a: -3n }] })
    expect(line).toBe('{"function":"f","args":[{"$bigint":"1"},{"a":{"$bigint":"-3"},"b":[{"$bigint":"2"}]}]}')
  })

  test('writes an empty argument list', () => {
    expect(requestLine({ function: 'g', args: [] })).toBe('{"function":"g","args":[]}')
  })

  test('keeps an integer beyond 64 bits exact', () => {
    expect(requestLine({ function: 'f', args: [2n ** 70n] })).toBe(`{"function":"f","args":[{"$bigint":"${2n ** 70n}"}]}`)
  })
})

describe('parseReply', () => {
  test('re-encodes an ok value canonically, with sorted keys', () => {
    expect(parseReply('{"ok":{"b":{"$bigint":"2"},"a":[]}}')).toEqual({ kind: 'ok', value: '{"a":[],"b":{"$bigint":"2"}}' })
  })

  test('reads an ok null', () => {
    expect(parseReply('{"ok":null}')).toEqual({ kind: 'ok', value: 'null' })
  })

  test('reads an error message', () => {
    expect(parseReply('{"error":"RangeError: no"}')).toEqual({ kind: 'error', message: 'RangeError: no' })
  })

  test.each([
    ['invalid JSON', '{"ok":'],
    ['null', 'null'],
    ['an array', '[{"ok":{"$bigint":"1"}}]'],
    ['no key', '{}'],
    ['both keys', '{"ok":{"$bigint":"1"},"error":"x"}'],
    ['an extra key', '{"ok":{"$bigint":"1"},"extra":1}'],
    ['an unknown key', '{"result":{"$bigint":"1"}}'],
    ['an ok number', '{"ok":1}'],
    ['an ok non-canonical integer', '{"ok":{"$bigint":"01"}}'],
    ['an ok negative zero', '{"ok":{"$bigint":"-0"}}'],
    ['an error that is not a string', '{"error":{"message":"x"}}'],
  ])('rejects %s', (_, line) => {
    expect(() => parseReply(line)).toThrow()
  })
})
