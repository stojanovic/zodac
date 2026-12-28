import { expect, test } from 'vitest'
import { ORDINARY_SHAPES } from '../../src/programs/shapes-ordinary.ts'
import { examples, fixtureFor, SEEDS } from './shape-fixture.ts'

/** What makes each shape that shape. The reference example has to match too, so a pattern cannot drift from it. */
const STRUCTURE: Readonly<Record<string, RegExp>> = {
  'variant-left': /\((\w+): \w+, \w+: bigint\): bigint \{\n( {2}if \(\1\.kind === '\w+'\) return .+\n)+ {2}return .*\b\1\.\w+.*\n\}$/,
  'variant-left-joined':
    /return (\w+)\.kind (=== '\w+' (\|\| \1\.kind === '\w+' )*\|\| \1\.\w+ [<>]=? |!== '\w+' (&& \1\.kind !== '\w+' )*&& \1\.\w+ [<>]=? .+ \? )/,
  'variant-left-switched':
    /if \((\w+)\.kind === '(\w+)'\) return .+\n {2}switch \(\1\.kind\) \{\n(?!(.*\n)*.*case '\2')( {4}case '\w+':\n {6}return .+\n)+ {2}\}\n\}$/,
  'nullable-compared': /\((\w+): \S+ \| null, (\w+): \w+, \w+: bigint\)[^]*\b\1 [!=]== \2\b/,
  'nullables-compared': /\((\w+): \w+, (\w+): \w+ \| null\)[^]*return \1\.\w+ [!=]== \2\b/,
  'nullable-included': /\((\w+): readonly \(\w+ \| null\)\[\], (\w+): \w+( \| null)?, \w+: boolean\)[^]*\b\1\.includes\(\2\)/,
  'union-field-read': /\((\w+): \w+\): bigint \{\n {2}return (\1\.\w+)\.\w+ \? .*\2\.\w+.* : \2\.\w+\n\}$/,
  'keyword-field': /\((\w+): \w+, \w+: bigint\): bigint \{\n {2}return \1\.\w+ \? .*\1\.\w+.* : \1\.\w+\n\}$/,
  'const-destructured': /\((\w+): \w+, (\w+): bigint\): bigint \{\n {2}const \{ .+ \} = \1\n {2}return \w+ \? .*\b\2\b.* : \w+\n\}$/,
  'parameter-destructured': /(\(\{ .+ \}: \w+, \w+: bigint\)|for \(const \{ .+ \} of \w+\)|\.reduce\(\(\w+, \{ .+ \}\) => )/,
  constant: /\((\w+): bigint, (\w+): bigint\): bigint \{\n {2}return \2 [<>]=? (\w+) \? \1 [/%+*] \3 : \3\n\}$/,
  'literal-divisor': /\) [/%] \d+n\b/,
  'local-named-as-field': /if \((\w+)\.kind [!=]== '\w+'\)[^]*const (\w+) = .+\n {2}return .*\b\1\.\2\b/,
}
const NAMES = Object.keys(STRUCTURE)

const { writer, worldOf, writtenAlone, expectAccepted } = fixtureFor(ORDINARY_SHAPES, 'ordinary test')

test('ORDINARY_SHAPES has exactly the 13 names, each once, and the reference file has an example of each', () => {
  expect(NAMES).toHaveLength(13)
  expect(ORDINARY_SHAPES.map(({ shape }) => shape).toSorted()).toEqual(NAMES.toSorted())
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
  ['variant-left-joined', [' || ', ' && ']],
  ['nullable-compared', [' === ', ' !== ', 'if (', ': boolean {']],
  ['nullable-included', [': boolean {', '!', ' && ', 'includes(null)']],
  ['literal-divisor', [' / ', ' % ']],
  ['const-destructured', [' - ', ' + ']],
  ['parameter-destructured', ['for (const {', '.reduce(', '({ ']],
  ['constant', [' / ', ' % ']],
  ['local-named-as-field', [' === ', ' !== ']],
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
