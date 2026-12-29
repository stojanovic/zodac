import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FunctionRef } from '@zodacjs/codec'
import type { AstFunction } from '@zodacjs/frontend'
import { describe, expect, test } from 'vitest'
import { loadRegressions, saveRegressions } from '../src/regressions.ts'

const file = (): string => join(mkdtempSync(join(tmpdir(), 'zodac-regressions-')), 'cases.json')

describe('loadRegressions', () => {
  test('returns no calls for a missing file', () => {
    expect(loadRegressions(file())).toEqual([])
  })

  test('decodes the args of each case', () => {
    const path = file()
    writeFileSync(path, '{"cases":[{"function":"f","args":[{"$bigint":"-5"},{"a":[]}]}]}')
    expect(loadRegressions(path)).toEqual([{ function: 'f', args: [-5n, { a: [] }] }])
  })

  test.each([
    ['invalid JSON', '{"cases":'],
    ['a missing cases key', '{}'],
    ['an extra top-level key', '{"cases":[],"seed":1}'],
    ['cases that are not an array', '{"cases":{}}'],
    ['a case that is not an object', '{"cases":[1]}'],
    ['a case without args', '{"cases":[{"function":"f"}]}'],
    ['a case with an extra key', '{"cases":[{"function":"f","args":[],"note":"x"}]}'],
    ['a function that is not a string', '{"cases":[{"function":1,"args":[]}]}'],
    ['args that are not an array', '{"cases":[{"function":"f","args":{"$bigint":"1"}}]}'],
    ['an arg that does not decode', '{"cases":[{"function":"f","args":[1]}]}'],
  ])('rejects %s', (_, text) => {
    const path = file()
    writeFileSync(path, text)
    expect(() => loadRegressions(path)).toThrow()
  })
})

describe('saveRegressions', () => {
  test('writes 2-space JSON with a trailing newline that loads back', () => {
    const path = file()
    saveRegressions(path, [{ function: 'f', args: [2n ** 70n, { b: 1n, a: 2n }] }])
    const text = readFileSync(path, 'utf8')
    expect(text).toBe(
      `${JSON.stringify({ cases: [{ function: 'f', args: [{ $bigint: (2n ** 70n).toString() }, { a: { $bigint: '2' }, b: { $bigint: '1' } }] }] }, null, 2)}\n`,
    )
    expect(loadRegressions(path)).toEqual([{ function: 'f', args: [2n ** 70n, { a: 2n, b: 1n }] }])
  })

  test('merges with the saved cases and drops duplicates by function and canonical args', () => {
    const path = file()
    saveRegressions(path, [
      { function: 'f', args: [1n] },
      { function: 'g', args: [{ a: 1n, b: 2n }] },
    ])
    saveRegressions(path, [
      { function: 'g', args: [{ b: 2n, a: 1n }] },
      { function: 'f', args: [2n] },
      { function: 'g', args: [1n] },
      { function: 'f', args: [2n] },
    ])
    expect(loadRegressions(path)).toEqual([
      { function: 'f', args: [1n] },
      { function: 'g', args: [{ a: 1n, b: 2n }] },
      { function: 'f', args: [2n] },
      { function: 'g', args: [1n] },
    ])
  })

  test('keeps the applications of a call whose result is a function, and tells calls apart by them', () => {
    const path = file()
    saveRegressions(path, [
      { function: 'adder', args: [1n], then: [[2n]] },
      { function: 'adder', args: [1n], then: [[3n], [4n]] },
      { function: 'adder', args: [1n], then: [[2n]] },
    ])
    expect(loadRegressions(path)).toEqual([
      { function: 'adder', args: [1n], then: [[2n]] },
      { function: 'adder', args: [1n], then: [[3n], [4n]] },
    ])
  })

  test('saves the pool functions a case passes, by their definitions, so a replay does not depend on pool order', () => {
    const path = file()
    const double: AstFunction = {
      name: 'pool__1',
      params: [{ name: 'x0', type: { kind: 'int' } }],
      result: { kind: 'int' },
      body: { kind: 'bin', op: 'mul', left: { kind: 'var', name: 'x0' }, right: { kind: 'int', value: '2' } },
    }
    const unused: AstFunction = { ...double, name: 'pool__0', body: { kind: 'int', value: '0' } }
    saveRegressions(path, [{ function: 'apply', args: [new FunctionRef('pool__1'), 5n] }], [unused, double])
    expect(loadRegressions(path)).toEqual([{ function: 'apply', args: [new FunctionRef('pool__1'), 5n], functions: [double] }])
  })

  test('writes an empty case list for no calls', () => {
    const path = file()
    saveRegressions(path, [])
    expect(readFileSync(path, 'utf8')).toBe('{\n  "cases": []\n}\n')
  })

  test('refuses to overwrite a malformed file', () => {
    const path = file()
    writeFileSync(path, '{"cases":[{"function":"f","args":[],"note":"kept"}]}')
    expect(() => saveRegressions(path, [{ function: 'f', args: [] }])).toThrow()
    expect(readFileSync(path, 'utf8')).toContain('kept')
  })
})
