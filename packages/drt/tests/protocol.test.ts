import { constants } from 'node:buffer'
import { FunctionRef } from '@zodacjs/codec'
import { describe, expect, test } from 'vitest'
import { exchange, parseReply, requestLine } from '../src/protocol.ts'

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

  test('writes a function value as its pool name', () => {
    expect(requestLine({ function: 'f', args: [[new FunctionRef('pool__3')]] })).toBe('{"function":"f","args":[[{"$fn":"pool__3"}]]}')
  })

  test('writes the argument lists to apply a returned function to under then, after args', () => {
    const line = requestLine({ function: 'adder', args: [1n], then: [[2n], [], [new FunctionRef('pool__0'), true]] })
    expect(line).toBe('{"function":"adder","args":[{"$bigint":"1"}],"then":[[{"$bigint":"2"}],[],[{"$fn":"pool__0"},true]]}')
    expect(requestLine({ function: 'adder', args: [], then: [] })).toBe('{"function":"adder","args":[],"then":[]}')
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

describe('exchange', () => {
  test('sends more request text than one string can hold', { timeout: 120_000 }, async () => {
    const countsLines = String.raw`let n = 0
process.stdin.on('data', (d) => { for (let at = d.indexOf(10); at !== -1; at = d.indexOf(10, at + 1)) n += 1 })
process.stdin.on('end', () => process.stdout.write('{"ok":null}\n'.repeat(n)))`
    const call = { function: 'f', args: ['x'.repeat(2 ** 20)] }
    const calls = Array.from({ length: Math.ceil(constants.MAX_STRING_LENGTH / 2 ** 20) + 1 }, () => call)
    const outcomes = await exchange({ label: 'counter', command: process.execPath, args: ['-e', countsLines], calls })
    expect(outcomes).toHaveLength(calls.length)
  })

  test('kills a process that stops answering and names the pending call', async () => {
    const answersOnce = String.raw`process.stdin.once('data', () => process.stdout.write('{"ok":null}\n')); setInterval(() => {}, 1000)`
    const calls = [
      { function: 'a', args: [] },
      { function: 'b', args: [1n] },
    ]
    await expect(exchange({ label: 'stuck', command: process.execPath, args: ['-e', answersOnce], calls, timeoutMs: 300 })).rejects.toThrow(
      'stuck gave no reply for 300 ms after 1 of 2 calls; the pending call was {"function":"b","args":[{"$bigint":"1"}]}',
    )
  })

  test('the limit is on each reply, so a batch that keeps answering may run longer than it', async () => {
    const steady = String.raw`let n = 0
process.stdin.on('data', (d) => { n += String(d).split('\n').filter(Boolean).length })
process.stdin.on('end', () => {
  let i = 0
  const t = setInterval(() => { process.stdout.write('{"ok":null}\n'); if (++i === n) clearInterval(t) }, 150)
})`
    const calls = [1, 2, 3, 4].map(() => ({ function: 'f', args: [] }))
    const outcomes = await exchange({ label: 'steady', command: process.execPath, args: ['-e', steady], calls, timeoutMs: 300 })
    expect(outcomes).toHaveLength(4)
  })
})
