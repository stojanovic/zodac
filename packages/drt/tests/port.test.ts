import fc from 'fast-check'
import { expect, test } from 'vitest'
import { type Comparison, comparePort, comparisonOf } from '../src/port.ts'

type Input = { readonly cap: number; readonly used: number }

const inputs = fc.record({ cap: fc.nat(100), used: fc.nat(100) })
const left = ({ cap, used }: Input): number => Math.max(cap - used, 0)
const options = { runs: 500, seed: 7 }

const comparing = (changed: Partial<Comparison>): Comparison => ({ inputs, original: left, port: left, ...changed }) as Comparison

test('two sides that agree are equal on every input, and nothing is unexplained', () => {
  const report = comparePort(comparing({}), options)
  expect(report).toEqual({ seed: 7, inputs: 500, equal: 500, refused: undefined, named: [], unexplained: undefined, cases: [] })
})

test('a wrong boundary is unexplained, with the smallest input that shows it and what each side gives', () => {
  const port = ({ cap, used }: Input): number => (used >= cap ? 0 : cap - used + (used === 10 ? 1 : 0))
  const { unexplained, equal } = comparePort(comparing({ port }), { runs: 5000, seed: 7 })
  expect(unexplained?.count).toBe(5000 - equal)
  expect(unexplained?.smallest).toEqual({ input: { cap: 11, used: 10 }, original: { value: 1 }, port: { value: 2 } })
})

test('a difference with a name is counted under the first name that fits, with its own smallest input', () => {
  const report = comparePort(
    comparing({
      port: (input) => left(input as Input) + ((input as Input).cap > 50 ? 1e-12 : 0),
      differences: { 'floating point': (a, b) => Math.abs((a as number) - (b as number)) < 1e-9, other: () => true },
    }),
    options,
  )
  expect(report.unexplained).toBeUndefined()
  expect(report.named.map(({ name, count }) => [name, count > 0])).toEqual([
    ['floating point', true],
    ['other', false],
  ])
  expect(report.named[1]).toEqual({ name: 'other', count: 0 })
  expect(report.named[0]?.smallest?.input).toEqual({ cap: 51, used: 0 })
  expect(report.equal + (report.named[0]?.count ?? 0)).toBe(500)
})

test('two exceptions agree, whatever they say, and are counted apart from equal results', () => {
  const refuse = (message: string) => (input: unknown) => {
    if ((input as Input).cap === 0) throw new Error(message)
    return left(input as Input)
  }
  const { refused, equal, unexplained } = comparePort(comparing({ original: refuse('no cap'), port: refuse('cap is 0') }), options)
  expect(unexplained).toBeUndefined()
  expect(refused?.count).toBe(500 - equal)
  expect(refused?.smallest).toMatchObject({ input: { cap: 0, used: 0 }, original: { error: new Error('no cap') }, port: { error: new Error('cap is 0') } })
})

test('an exception on one side only is a difference, and a named difference is given the error', () => {
  const port = (input: unknown) => {
    if ((input as Input).used > 90) throw new RangeError('too much')
    return left(input as Input)
  }
  expect(comparePort(comparing({ port }), options).unexplained?.smallest.port).toEqual({ error: new RangeError('too much') })
  const named = comparePort(comparing({ port, differences: { refused: (_, b: unknown) => b instanceof RangeError } }), options)
  expect(named.unexplained).toBeUndefined()
  expect(named.named[0]?.smallest?.input).toEqual({ cap: 0, used: 91 })
})

const known = ({ cap, used }: Input): number | undefined => (used > cap ? 0 : undefined)

test('a mistake both sides share is found where the right result is known', () => {
  const both = ({ cap, used }: Input): number => (used > cap ? -1 : cap - used)
  const { equal, judged, unexplained } = comparePort(comparing({ original: both, port: both, expected: known }), options)
  expect(unexplained).toBeUndefined()
  expect(judged?.wrong?.count).toBe(judged?.count)
  expect(equal + (judged?.count ?? 0)).toBe(500)
  expect(judged?.wrong?.smallest).toEqual({ input: { cap: 0, used: 1 }, original: { value: -1 }, port: { value: -1 }, expected: { value: 0 } })
})

test('a right port is not wrong, and a port that throws where the result is known is', () => {
  expect(comparePort(comparing({ expected: known }), options).judged).toEqual({ count: expect.any(Number) as number, wrong: undefined })
  const port = ({ cap, used }: Input): number => {
    if (used > cap) throw new Error('over the cap')
    return cap - used
  }
  expect(comparePort(comparing({ port, expected: known }), options).judged?.wrong?.smallest.port).toEqual({ error: new Error('over the cap') })
  const cases = [{ name: 'over', input: { cap: 1, used: 2 } }]
  expect(comparePort(comparing({ port, expected: known, cases }), { runs: 1, seed: 1 }).cases[0]?.verdict).toBe('wrong')
})

test('a difference can say why it is expected', () => {
  const report = comparePort(comparing({ port: () => -1, differences: { missing: { when: () => true, because: 'The port is right.' } } }), options)
  expect(report.named[0]).toMatchObject({ name: 'missing', because: 'The port is right.', count: 500 })
})

test.each([
  { original: [1, 2, 3], port: [1, 5, 3], path: '[1]', values: [2, 5] },
  { original: { a: 1, list: [{ on: 1n, paid: 2 }] }, port: { a: 1, list: [{ on: 1n, paid: 3 }] }, path: '.list[0].paid', values: [2, 3] },
  { original: [1, 2], port: [1], path: '.length', values: [2, 1] },
  { original: { a: 1 }, port: { a: 1, b: undefined }, path: '.b', values: [undefined, undefined] },
  { original: { a: [0] }, port: { a: [-0, 1] }, path: '.a.length', values: [1, 2] },
])('the first place where two results differ: $path', ({ original, port, path, values }) => {
  const { unexplained } = comparePort({ inputs: fc.constant(null), original: () => original, port: () => port }, { runs: 1, seed: 1 })
  expect(unexplained?.smallest.at).toEqual({ path, other: 'original', values })
})

test('a difference between two plain values has no place, and one with the expected result names it', () => {
  expect(comparePort(comparing({ port: () => -1 }), options).unexplained?.smallest).not.toHaveProperty('at')
  const { judged } = comparePort({ inputs: fc.constant(1), original: () => [1], port: () => [1], expected: () => [2] }, { runs: 1, seed: 1 })
  expect(judged?.wrong?.smallest.at).toEqual({ path: '[0]', other: 'expected', values: [2, 1] })
})

test('fixed cases are judged on their own, by name and in order', () => {
  const port = ({ cap, used }: Input): number => left({ cap, used }) + (used === 3 ? 1 : 0)
  const cases = [
    { name: 'nothing used', input: { cap: 5, used: 0 } },
    { name: 'three used', input: { cap: 5, used: 3 } },
  ]
  const report = comparePort(comparing({ port, cases }), { runs: 1, seed: 1 })
  expect(report.cases).toEqual([
    { name: 'nothing used', verdict: 'equal', input: { cap: 5, used: 0 }, original: { value: 5 }, port: { value: 5 } },
    { name: 'three used', verdict: 'unexplained', input: { cap: 5, used: 3 }, original: { value: 2 }, port: { value: 3 } },
  ])
})

test('a side that changes its input changes it for nobody else', () => {
  const lists = fc.array(fc.nat(9), { minLength: 1, maxLength: 5 })
  const original = (input: unknown) => (input as number[]).sort((a, b) => a - b)[0]
  const port = (input: unknown) => (input as number[])[0]
  const { unexplained } = comparePort({ inputs: lists, original, port }, options)
  expect(unexplained?.smallest).toEqual({ input: [1, 0], original: { value: 0 }, port: { value: 1 } })
})

test.each([
  [0, -0, true],
  [Number.NaN, Number.NaN, true],
  [{ a: [1, -0] }, { a: [1, 0] }, true],
  [new Date(5), new Date(5), true],
  [new Date(5), new Date(6), false],
  [1, 1n, false],
  [{ a: undefined }, {}, false],
  [[1, 2], [2, 1], false],
])('%o and %o are equal: %s', (original, port, isEqual) => {
  const report = comparePort({ inputs: fc.constant(null), original: () => original, port: () => port }, { runs: 1, seed: 1 })
  expect(report.equal === 1).toBe(isEqual)
})

test('the same seed gives the same report, and progress is told now and then', () => {
  const comparison = comparing({ port: ({ cap, used }: Input) => left({ cap, used }) + (cap % 7 === 0 ? 1 : 0) } as Partial<Comparison>)
  expect(comparePort(comparison, options)).toEqual(comparePort(comparison, options))
  const told: number[] = []
  comparePort(comparing({}), { ...options, progress: (done) => told.push(done), everyMs: 0 })
  expect(told.at(0)).toBe(1)
})

test('a promise is an error, not a result that never differs', () => {
  expect(() => comparePort(comparing({ port: async () => 1 }), options)).toThrow('port returns a promise')
})

test('a named difference that throws or gives no boolean is an error that names it', () => {
  const port = () => -1
  const thrown = { rounding: () => { throw new Error('x is not a number') } } // prettier-ignore
  expect(() => comparePort(comparing({ port, differences: thrown }), options)).toThrow("the difference 'rounding' failed: x is not a number")
  const text = { rounding: () => 'yes' as unknown as boolean }
  expect(() => comparePort(comparing({ port, differences: text }), options)).toThrow("the difference 'rounding' gives 'yes', not true or false")
})

test.each([
  [undefined, "export 'comparison'"],
  [{ inputs, original: left }, "'port' has to be a function"],
  [{ inputs: () => 1, original: left, port: left }, "'inputs' has to be a fast-check arbitrary"],
  [{ inputs, original: left, port: left, cases: [{ input: 1 }] }, "every case needs a 'name'"],
  [{ inputs, original: left, port: left, cases: [{ name: 'a' }] }, "the case 'a' has no 'input'"],
  [
    {
      inputs,
      original: left,
      port: left,
      cases: [
        { name: 'a', input: 1 },
        { name: 'a', input: 2 },
      ],
    },
    "two cases are called 'a'",
  ],
  [{ inputs, original: left, port: left, differences: { rounding: true } }, "the difference 'rounding' has to be a function"],
  [{ inputs, original: left, port: left, differences: { rounding: { when: () => true } } }, "'because', a text"],
  [{ inputs, original: left, port: left, differences: { equal: () => true } }, "a difference cannot be called 'equal'"],
  [{ inputs, original: left, port: left, expected: 3 }, "'expected' has to be a function"],
  [{ inputs, original: left, port: left, difference: {} }, "unknown key 'difference'"],
])('a comparison is checked before it runs: %#', (value, message) => {
  expect(() => comparisonOf(value)).toThrow(message)
})
