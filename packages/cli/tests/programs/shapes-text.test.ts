import { expect, test } from 'vitest'
import { printProgram } from '../../src/programs/program.ts'
import { TEXT_SHAPES } from '../../src/programs/shapes-text.ts'
import { examples, fixtureFor, SEEDS } from './shape-fixture.ts'

/** What makes each shape that shape. The reference example has to match too, so a pattern cannot drift from it. */
const STRUCTURE: Readonly<Record<string, RegExp>> = {
  'id-compared': /\((\w+): \w+, (\w+): \w+\): (bigint \{\n {2}return \1\.\w+ === \2 \? .+ : .+|boolean \{\n {2}return \1\.\w+ === \2 && .+ [<>]=? .+)\n\}$/,
  'id-kept': /\((\w+): \w+, (\w+): readonly (\w+)\[\]\): \3 \| null \{\n {2}return \2\.includes\((\1\.\w+)\) \? \4 : null\n\}$/,
  'choice-switched':
    /\((\w+): \w+, \w+: bigint\): bigint \{\n {2}switch \(\1\) \{\n( {4}case '[^'\n]+':\n {6}return .+\n)+( {4}default:\n {6}return .+\n)? {2}\}\n\}$/,
  'choice-compared': /\((\w+): \w+, (\w+): boolean\): boolean \{\n {2}return \1\.\w+ [!=]== '[^'\n]+' (&&|\|\|) \2\n\}$/,
  'choice-or-null': /\((\w+): \w+, (\w+): bigint\): \w+ \| null \{\n {2}if \(\1\.\w+ [<>]=? \2\) return null\n {2}return \1\.\w+\n\}$/,
  'choice-in-list': /\((\w+): readonly (\w+)\[\], (\w+): \2\): boolean \{\n {2}return \1\.includes\('[^'\n]+'\) \|\| \1\.includes\(\3\)\n\}$/,
}
const NAMES = Object.keys(STRUCTURE)

const { writer, worldOf, writtenAlone, expectAccepted } = fixtureFor(TEXT_SHAPES, 'text test')

test('TEXT_SHAPES has exactly the 6 names, each once, and the reference file has an example of each', () => {
  expect(NAMES).toHaveLength(6)
  expect(TEXT_SHAPES.map(({ shape }) => shape).toSorted()).toEqual(NAMES.toSorted())
  expect(NAMES.filter((shape) => !examples.has(shape))).toEqual([])
})

test.each(NAMES)('%s: the frontend accepts it for 60 seeds, and it keeps the structure of the example', { timeout: 120_000 }, (shape) => {
  const pattern = STRUCTURE[shape] as RegExp
  expect(examples.get(shape)).toMatch(pattern)
  const written = writtenAlone(shape)
  for (const { fn, program } of written) {
    expect(fn.shape).toBe(shape)
    expect(program.functions.at(-1)).toBe(fn)
    expect(fn.text).toMatch(pattern)
  }
  expect(new Set(written.map(({ fn }) => fn.text)).size).toBeGreaterThanOrEqual(10)
  expectAccepted(
    shape,
    written.map(({ program }) => program),
  )
})

test.each([
  ['id-compared', [' ? ', ' && ', ': string)']],
  ['id-kept', ['readonly string[]']],
  ['choice-switched', ['default:']],
  ['choice-compared', [' === ', ' !== ', ' && ', ' || ']],
])('%s: some seeds write each variation and some do not', (shape, variations) => {
  const texts = writtenAlone(shape).map(({ fn }) => fn.text)
  for (const variation of variations) {
    const having = texts.filter((text) => text.includes(variation)).length
    expect(having, variation).toBeGreaterThan(0)
    expect(having, variation).toBeLessThan(texts.length)
  }
})

// In a run several shapes share a program, and with it records and choices made for another shape.
test('all shapes together in one program are accepted, for 60 seeds', { timeout: 120_000 }, () => {
  const programs = SEEDS.map((seed) => {
    const world = worldOf('together', seed)
    for (const shape of world.random.shuffled(NAMES)) writer(shape).write(world)
    return world.program()
  })
  for (const { functions } of programs) for (const fn of functions) expect(fn.text).toMatch(STRUCTURE[fn.shape] as RegExp)
  expectAccepted('together', programs)
})

test('the same seed writes the same program', () => {
  const texts = (seed: number) =>
    NAMES.map((shape) => {
      const world = worldOf(shape, seed)
      writer(shape).write(world)
      return printProgram(world.program())
    })
  expect(texts(7)).toEqual(texts(7))
})
