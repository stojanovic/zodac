import { expect, test } from 'vitest'
import { printProgram } from '../../src/programs/program.ts'
import { VALUE_SHAPES } from '../../src/programs/shapes-values.ts'
import { examples, fixtureFor, SEEDS } from './shape-fixture.ts'

/** What makes each shape that shape. The reference example has to match too, so a pattern cannot drift from it. */
const STRUCTURE: Readonly<Record<string, RegExp>> = {
  arithmetic: /const (\w+) = .+\n {2}return \w+\.\w+ \? .*\b\1\b.* : .*\b\1\b/,
  'early-return': /\{\n( {2}if \(.+\) return .+\n)+ {2}return .+\n\}$/,
  'nullable-field': /const (\w+) = \w+\.\w+\n {2}if \(\1 === null\) return .+\n {2}return \1 [<>]=? .+ \? .+ : .+/,
  'nullish-default': /return \w+\.\w+ \?\? .+/,
  'record-build': /\): \w+ \{\n {2}return \{ .+ \}\n/,
  'record-update': /return \{ \.\.\.(\w+), (?=.*: null).*: .*\b\1\.\w+/,
  'union-switch': /\((\w+): \w+, .+\n {2}switch \(\1\.kind\) \{\n( {4}case '\w+':\n {6}return .+\n){2,} {2}\}\n\}$/,
  'union-switch-default': /switch \(\w+\.kind\) \{\n( {4}case '\w+':\n {6}return (true|false)\n)+ {4}default:\n {6}return (true|false)\n/,
  'union-build': /if \(\w+\) return \{ kind: .+\}\n {2}return \w+ [<>]=? .+ \? \{ kind: .+ : \{ kind: /,
  'union-tag-if': /if \((\w+)\.kind === '\w+'\) return .*\b\1\.\w+.*\n {2}return \d+n/,
  'union-passed-whole': /\((\w+): \w+, .*\n {2}return .*\w+\(\1, /,
  'tag-chosen-passed': /\((\w+): \w+\): bigint \{\n {2}const (\w+) = \1\.kind === '\w+' \? \d+n : \d+n\n {2}return \w+\(\1, \2\)\n\}$/,
  'shared-field-read': /\((\w+): \w+, (\w+): bigint\): bigint \{\n {2}return \1\.\w+ \? .*\b\1\.(\w+).* : \1\.\3\n\}$/,
  'shared-field-in-callback':
    /\((\w+): readonly \w+\[\]\): boolean \{\n {2}return \1\.(every|some)\(\((\w+)\) => (?=.*\3\.\w+ [<>]=? \d+n).*(&&|\|\|).*\)\n\}$/,
  'union-field-passed': /\{\n {2}return \w+\(\w+\.\w+, .+\)\n\}$/,
  'union-field-switch': /\{\n {2}const (\w+) = \w+\.\w+\n {2}switch \(\1\.kind\) \{\n( {4}case '\w+':\n {6}return .+\n){2,}/,
  'union-field-switch-after-check': /if \(!\w+\(\w+\.\w+\)\) return null\n {2}const (\w+) = \w+\.\w+\n {2}switch \(\1\.kind\) \{[^]* \? null : /,
  'nullable-record-returned': /\((\w+): (\w+), .*\): \2 \| null \{\n {2}return \w+\(\1\.\w+\) && \1\.\w+ [<>]=? .+ \? \1 : null/,
  'null-check-returned': /const (\w+) = \w+\(.+\)\n {2}return \1 [!=]== null/,
  'recursive-union': /function (\w+)\(.*\n {2}switch[^]* [+-] \1\(\w+\.\w+\)/,
  'result-build': /Result<bigint, \w+> \{\n( {2}if \(.+\) return err\(\{ kind: .+ \}\)\n){2} {2}return ok\(.+\)/,
  'result-read': /const (\w+) = \w+\(.+\)\n {2}return \1\.ok \? .*\b\1\.value.* : .+/,
  'result-error-switch': /if \((\w+)\.ok\) return .+\n {2}const (\w+) = \1\.error\n {2}switch \(\2\.kind\) \{/,
  'division-guarded': /const (\w+) = nonZero\(\w+\)\n {2}if \(\1 === null\) return .+\n {2}return .+ [/%] \1\n/,
  'division-result': /Result<bigint, DivisionByZero> \{\n {2}return (divide|remainder)\(.+, \w+\)/,
  'brand-constructor': /\((\w+): bigint\): (\w+) \| null \{\n {2}return .*\b\1\b.* && .*\b\1\b.* \? \(\1 as \2\) : null/,
  'brand-used': /const (\w+) = \w+\(\w+\)\n {2}if \(\1 === null\) return .+\n {2}return .*\b\1\b/,
  'brand-parameter': /\(\w+: bigint, (\w+): [A-Z]\w*\): bigint \{\n {2}return .*\b\1\b/,
  'brand-passed': /\(\w+: bigint, (\w+): [A-Z]\w*\): bigint \{\n {2}return .*\w+\(\w+, \1\)/,
  'records-equal': /\((\w+): (\w+), (\w+): \2\): boolean \{\n {2}return !?equals\((\1, \3|\3, \1)\)/,
  'boolean-mix': /return \((?=.*\w+\(\w+\.\w+\)).+ (&&|\|\|) .+\) (?!\1)(&&|\|\|) \w+\.\w+ [!=]== null/,
  'function-passed-on':
    /\((\w+): readonly bigint\[\], (\w+): \(\w+: bigint\) => bigint\): bigint \{\n {2}return \1\.reduce\(\((\w+), (\w+)\) => .*\b\3\b.*\w+\(\4, \2\).*, 0n\)/,
  'function-chosen': /\((\w+): boolean\): \(\w+: bigint\) => bigint \{\n {2}if \(\1\) return \((\w+)\) => .*\b\2\b.*\n {2}return \((\w+)\) => .*\b\3\b/,
  'booleans-compared': /: boolean \{\n {2}return (\w+\.\w+ [!=]== \(.+\)|\(.+\) [!=]== \w+\.\w+)$/m,
  'nullable-list': /: readonly \(bigint \| null\)\[\] \{\n {2}return \[(?=.*\bnull\b).*\w+\.\w+.*\]/,
  'function-and-split': /\((\w+): bigint \| null, (\w+): \(\w+: bigint\) => bigint\): bigint \{\n {2}if \(\1 === null\) return .+\n {2}return .*\b\2\(.*\b\1\b/,
  'null-check-then-call': /const (\w+) = \w+\.\w+\n {2}if \(\1 === null\) return .+\n {2}(const (\w+) = \w+\(\1, .+\)\n {2}return .*\b\3\b|return .*\w+\(\1, )/,
  'nullable-parameter': /\((\w+): bigint \| null, \w+: bigint\): bigint \{\n {2}if \(\1 === null\) return .+\n {2}return .*\b\1\b/,
  'plain-to-nullable': /\((\w+): \w+\): bigint \{\n {2}return .*\w+\(.+, .+\)/,
  'boolean-parameter': /\((\w+): bigint, (\w+): boolean\): bigint \{\n {2}return \2 \? .*\b\1\b.* : .*\b\1\b/,
  'null-check-of-boolean': /const (\w+) = \w+\.\w+\n {2}if \(\1 === null\) return (true|false)\n {2}return \1 (&&|\|\|) \w+\(\w+\.\w+, \1\) [<>]=? /,
  'tag-compared': /\((\w+): \w+, \w+: boolean\): boolean \{\n {2}return .*\b\1\.kind [!=]== '\w+'/,
  'tag-in-condition': /if \((\w+)\.kind (===|!==) '\w+' (&&|\|\|) \1\.\w+ [<>]=? .+\) return .+\n {2}return .+/,
  'tag-through-field': /return (\w+)\.\w+\.kind [!=]== '\w+' \? .*\b\1\.\w+.* : /,
  'two-null-checks':
    /const (\w+) = \w+\.\w+\n {2}const (\w+) = \w+\.\w+\n {2}if \(\1 (=== null \|\| \2 === null|!== null && \2 !== null).*\) return .+\n {2}return .+/,
  'null-check-in-condition': /const (\w+) = \w+\.\w+\n {2}return \1 (=== null \|\||!== null &&) \1 [<>]=? /,
  'boolean-passed': /return .*\w+\(\w+\.\w+, (true|false|\w+\.\w+|.+ [<>]=? .+)\)/,
}
const NAMES = Object.keys(STRUCTURE)

const { writer, worldOf, writtenAlone, expectAccepted } = fixtureFor(VALUE_SHAPES, 'values test')

test('VALUE_SHAPES has exactly the 47 names, each once, and the reference file has an example of each', () => {
  expect(NAMES).toHaveLength(47)
  expect(VALUE_SHAPES.map(({ shape }) => shape).toSorted()).toEqual(NAMES.toSorted())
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

// In a run several shapes share a program, and with it records and unions made for another shape.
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
