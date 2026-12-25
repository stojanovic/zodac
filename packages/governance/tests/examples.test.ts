import { expect, test } from 'vitest'
import { exampleCases, type HeldCase, judge, type KilledCase, printedExamples } from '../src/index.ts'

const big = (value: number | bigint) => ({ $bigint: String(value) })
const sides = (left: number, right: number) => `left ${JSON.stringify(big(left))}, right ${JSON.stringify(big(right))}`
const one = (text: string) => [{ part: 'p', sides: text }]
const held = (input: number, gap = 0): HeldCase => ({ input: [big(input)], outcome: 'held', parts: one(sides(input, input + gap)) })
const killed = (input: number, part = 'p'): KilledCase => ({ input: [big(input)], part, sides: sides(input, input - 1) })
const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i)

const manyHeld = range(0, 40).map((n) => held(n))
const manyKilled = range(100, 40).map((n) => killed(n))
const origins = (examples: ReturnType<typeof exampleCases>) => examples.cases.map((c) => c.origin)

test('half the cases are held and half are killed, without a note', () => {
  const examples = exampleCases({ held: manyHeld, killed: manyKilled, count: 6, seed: 1 })
  expect(origins(examples).toSorted()).toEqual(['held', 'held', 'held', 'killed', 'killed', 'killed'])
  expect(examples).not.toHaveProperty('note')
})

test('held cases whose sides are equal or nearest come first, and unreadable sides last', () => {
  const unreadable: HeldCase = { input: [big(9)], outcome: 'held', parts: one('member of the list') }
  const examples = exampleCases({ held: [unreadable, held(1, 500), held(2, -1), held(3), held(4, 90)], killed: manyKilled, count: 4, seed: 1 })
  const inputs = examples.cases.filter((c) => c.origin === 'held').map((c) => c.input)
  expect(inputs).toHaveLength(2)
  expect(inputs).toEqual(expect.arrayContaining([[2], [3]]))
})

test('the difference of two records is the sum over their fields', () => {
  const record = (input: number, right: object): HeldCase => ({
    input: [big(input)],
    outcome: 'held',
    parts: one(`left ${JSON.stringify({ a: big(5), s: ', right ' })}, right ${JSON.stringify(right)}`),
  })
  const near = record(1, { s: ', right ', a: big(6) })
  const far = record(2, { a: big(50), s: ', right ' })
  const otherShape = record(3, { a: big(5) })
  const examples = exampleCases({ held: [otherShape, far, near], killed: [killed(100)], count: 2, seed: 1 })
  expect(examples.cases.find((c) => c.origin === 'held')?.input).toEqual([1])
})

test('only held outcomes with a part are used', () => {
  const unusable: HeldCase[] = [
    { input: [big(0)], outcome: 'held', parts: [] },
    { input: [big(1)], outcome: 'held' },
    { input: [big(2)], outcome: 'failed', parts: one(sides(2, 2)) },
    { input: [big(3)], outcome: 'no-premise' },
    { input: [big(4)], outcome: 'invalid' },
  ]
  expect(exampleCases({ held: [...unusable, held(5)], killed: [], count: 4, seed: 1 }).cases.map((c) => c.input)).toEqual([[5]])
})

test('a part without sides is shown for both kinds', () => {
  const real = range(0, 9).map((n): HeldCase => ({ input: [big(n)], outcome: 'held', parts: [{ part: 'n ≠ 50', sides: '' }] }))
  const broken = range(50, 9).map((n): KilledCase => ({ input: [big(n)], part: 'n ≠ 50', sides: '' }))
  const examples = exampleCases({ held: real, killed: broken, count: 6, seed: 1 })
  expect(origins(examples).toSorted()).toEqual(['held', 'held', 'held', 'killed', 'killed', 'killed'])
})

test('no input is shown twice, whatever the order of its fields', () => {
  const twice: HeldCase = { input: [{ a: big(1), b: true }], outcome: 'held', parts: one(sides(1, 1)) }
  const kills: KilledCase[] = [
    { input: [{ b: true, a: big(1) }], part: 'p', sides: sides(1, 2) },
    { input: [{ a: big(1), b: true }], part: 'q', sides: sides(1, 3) },
  ]
  expect(exampleCases({ held: [twice, twice], killed: kills, count: 6, seed: 1 }).cases).toHaveLength(1)
})

test('an input both sides have goes to the side that needs it', () => {
  for (const seed of range(0, 20)) {
    const examples = exampleCases({ held: [held(1)], killed: [killed(1), killed(2)], count: 2, seed })
    expect(origins(examples).toSorted()).toEqual(['held', 'killed'])
  }
})

test('a side with too few cases is filled from the other, and the note does not say which side it was', () => {
  const fewKilled = exampleCases({ held: manyHeld, killed: [killed(100)], count: 6, seed: 1 })
  const fewHeld = exampleCases({ held: [held(0)], killed: manyKilled, count: 6, seed: 1 })
  expect(origins(fewKilled).filter((o) => o === 'held')).toHaveLength(5)
  expect(origins(fewHeld).filter((o) => o === 'killed')).toHaveLength(5)
  expect(fewKilled.note).toContain('filled from the other')
  expect(fewHeld.note).toBe(fewKilled.note)
})

test('the note says when there are fewer cases than asked for', () => {
  const examples = exampleCases({ held: [held(1)], killed: [killed(2)], count: 6, seed: 1 })
  expect(examples.cases).toHaveLength(2)
  expect(examples.note).toContain('2 of 6')
})

test('the seed fixes the cases and their order, whatever the order of the kills', () => {
  const pick = (seed: number, kills = manyKilled) => exampleCases({ held: manyHeld, killed: kills, count: 6, seed })
  expect(pick(1)).toEqual(pick(1, manyKilled.toReversed()))
  expect(pick(1)).not.toEqual(pick(2))
})

test('the position of a case does not tell its origin', () => {
  const first = range(0, 200).map((seed) => origins(exampleCases({ held: manyHeld, killed: manyKilled, count: 6, seed }))[0])
  const killedFirst = first.filter((origin) => origin === 'killed').length
  expect(killedFirst).toBeGreaterThan(60)
  expect(killedFirst).toBeLessThan(140)
})

const PARTS = ['a', 'b', 'c']
const whole = (input: number, gaps: readonly number[] = [0, 0, 0]): HeldCase => ({
  input: [big(input)],
  outcome: 'held',
  parts: PARTS.map((part, i) => ({ part, sides: sides(input, input + (gaps[i] ?? 0)) })),
})
const manyWhole = range(0, 40).map((n) => whole(n))
const partsOf = (examples: ReturnType<typeof exampleCases>, origin: 'held' | 'killed') =>
  examples.cases.flatMap((c) => (c.origin === origin ? [c.part] : [])).toSorted()

test('real cases show the part the kills show first, then the other parts in turn', () => {
  const kills = range(100, 40).map((n) => killed(n, 'b'))
  const shown = (count: number) => partsOf(exampleCases({ held: manyWhole, killed: kills, count, seed: 1 }), 'held')
  expect([2, 4, 6, 8].map(shown)).toEqual([['b'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'b', 'b', 'c']])
})

test('without kills the parts take turns', () => {
  const shown = (count: number) => partsOf(exampleCases({ held: manyWhole, killed: [], count, seed: 1 }), 'held')
  expect([1, 4, 6].map(shown)).toEqual([['a'], ['a', 'a', 'b', 'c'], ['a', 'a', 'b', 'b', 'c', 'c']])
})

test('every part a kill shows is shown by a real case too, whatever the seed', () => {
  const kills = range(100, 40).map((n) => killed(n, PARTS[n % 3]))
  for (const seed of range(0, 50)) {
    const examples = exampleCases({ held: manyWhole, killed: kills, count: 6, seed })
    expect(partsOf(examples, 'held')).toEqual(expect.arrayContaining(partsOf(examples, 'killed')))
  }
})

test('a real case is the nearest one of its part, not the nearest of all', () => {
  const cases = [whole(1, [0, 9, 9]), whole(2, [5, 1, 5]), whole(3, [5, 7, 5])]
  const examples = exampleCases({ held: cases, killed: [killed(100, 'b')], count: 2, seed: 1 })
  expect(examples.cases.find((c) => c.origin === 'held')).toMatchObject({ input: [2], part: 'b', sides: sides(2, 3) })
})

test('a statement with one part takes the nearest real cases, whatever part the turn is at', () => {
  const nearest = [held(1), held(2, 1), held(3, 2)]
  const { cases } = exampleCases({ held: [held(4, 90), held(5, 80), ...nearest], killed: manyKilled, count: 6, seed: 1 })
  expect(new Set(cases.map((c) => c.part))).toEqual(new Set(['p']))
  expect(cases.flatMap((c) => (c.origin === 'held' ? [c.input] : [])).toSorted()).toEqual([[1], [2], [3]])
})

test('when no unused input has the part, the best one of any part fills the place', () => {
  const kills = range(100, 3).map((n) => killed(n, 'gone'))
  const examples = exampleCases({ held: [held(1, 50), held(2, 40), held(3), held(4)], killed: kills, count: 6, seed: 1 })
  expect(examples.cases.flatMap((c) => (c.origin === 'held' ? [c.input] : [])).toSorted()).toEqual([[2], [3], [4]])
  expect(examples).not.toHaveProperty('note')
})

test('an input with several parts is shown for one of them only', () => {
  const examples = exampleCases({ held: [whole(1), whole(2)], killed: [killed(1, 'a'), killed(9, 'b')], count: 6, seed: 1 })
  expect(new Set(examples.cases.map((c) => JSON.stringify(c.input))).size).toBe(examples.cases.length)
  expect(examples.cases).toHaveLength(3)
})

test('the id depends on the part', () => {
  const id = (part: string) => exampleCases({ held: [], killed: [killed(1, part)], count: 2, seed: 1 }).cases[0]?.id
  expect(id('a')).not.toBe(id('b'))
})

test('the printed form gives both kinds the same keys and formatting', () => {
  // The same record, with its fields in the order each source happens to write them.
  const heldCase: HeldCase = { input: [{ amount: big(1), owner: 'a' }], outcome: 'held', parts: one(sides(1, 1)) }
  const kill = { input: [{ owner: 'a', amount: big(2) }], part: 'p', sides: sides(2, 3), theorem: 'spend', change: '+ to -' }
  const examples = exampleCases({ held: [heldCase], killed: [kill], count: 2, seed: 1 })
  const printed = printedExamples('Golden.CreditWallet.spend', examples)
  expect(Object.keys(printed)).toEqual(['theorem', 'cases'])
  const shapes = printed.cases.map((c) =>
    JSON.stringify(c)
      .replace(/"id":"[0-9a-f]{12}"/, '"id":"ID"')
      .replaceAll(/\d+/g, 'N'),
  )
  expect(shapes[0]).toBe(shapes[1])
  expect(Object.keys(printed.cases[0] ?? {})).toEqual(['id', 'input', 'part', 'sides'])
  expect(JSON.stringify(printed)).not.toMatch(/held|kill|origin|mutant/i)
})

test('the printed form keeps the note', () => {
  const examples = exampleCases({ held: manyHeld, killed: [], count: 6, seed: 1 })
  const printed = printedExamples('A.b', examples)
  expect(printed.note).toBe(examples.note)
  expect(JSON.stringify(printed)).not.toMatch(/held|kill|origin|mutant/i)
})

test('inputs are readable: integers without their tag, exact beyond the safe range, fields in the codec order', () => {
  const input = [{ z: [big(-3)], a: null, f: { $fn: 'double' } }, big(2n ** 64n)]
  const [only] = exampleCases({ held: [{ input, outcome: 'held', parts: one(sides(1, 1)) }], killed: [], count: 1, seed: 1 }).cases
  expect(JSON.stringify(only?.input)).toBe('[{"a":null,"f":{"$fn":"double"},"z":[-3]},"18446744073709551616"]')
})

test('correct answers give no differences', () => {
  const { cases } = exampleCases({ held: manyHeld, killed: manyKilled, count: 6, seed: 1 })
  const answers = Object.fromEntries(cases.map((c) => [c.id, c.origin === 'held' ? 'right' : 'wrong']))
  expect(judge({ cases, answers })).toEqual([])
})

test('a wrong answer of either kind, a missing id, an unknown id and an unreadable answer are differences', () => {
  const of = (id: string, origin: 'held' | 'killed') => ({ id, origin, input: [], part: '', sides: '' })
  const cases = [of('a', 'held'), of('b', 'killed'), of('toString', 'held'), of('d', 'held'), of('e', 'killed')]
  expect(judge({ cases, answers: { a: 'wrong', b: 'right', d: 'rigth', e: 'wrong', z: 'right' } })).toEqual([
    { id: 'a', expected: 'right', answer: 'wrong' },
    { id: 'b', expected: 'wrong', answer: 'right' },
    { id: 'toString', expected: 'right' },
    { id: 'd', expected: 'right', answer: 'rigth' },
    { id: 'z', answer: 'right' },
  ])
})
