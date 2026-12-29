import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compileFiles, formatDiagnostic } from '@zodacjs/frontend'
import { afterAll, expect, test } from 'vitest'
import { generateProgram, SHAPES, SHAPES_PER_PROGRAM } from '../../src/programs/generate.ts'
import { type Program, printProgram } from '../../src/programs/program.ts'
import { randomFrom } from '../../src/programs/random.ts'
import { LIST_SHAPES } from '../../src/programs/shapes-lists.ts'
import { ORDINARY_SHAPES } from '../../src/programs/shapes-ordinary.ts'
import { TEXT_SHAPES } from '../../src/programs/shapes-text.ts'
import { VALUE_SHAPES } from '../../src/programs/shapes-values.ts'

const SEED = 1
const run = (seed: number, count: number): readonly Program[] => Array.from({ length: count }, (_, index) => generateProgram(seed, index))
const shapesIn = (program: Program): ReadonlySet<string> => new Set(program.functions.map((fn) => fn.shape))

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-generate-'))
fs.mkdirSync(path.join(dir, 'node_modules/@zodacjs'), { recursive: true })
fs.symlinkSync(path.resolve(import.meta.dirname, '../../../stdlib'), path.join(dir, 'node_modules/@zodacjs/stdlib'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

test('SHAPES has every shape once: values, then lists, then texts, then ordinary comparisons', () => {
  expect(SHAPES).toEqual([...VALUE_SHAPES, ...LIST_SHAPES, ...TEXT_SHAPES, ...ORDINARY_SHAPES].map((writer) => writer.shape))
  expect(SHAPES).toHaveLength(98)
  expect(new Set(SHAPES).size).toBe(98)
})

test('the frontend accepts 300 programs of one seed', { timeout: 300_000 }, () => {
  const sources = run(SEED, 300).map((program, index) => ({ index, file: `program${index}.theorem.ts`, text: printProgram(program) }))
  for (const { file, text } of sources) fs.writeFileSync(path.join(dir, file), text)
  const { diagnostics } = compileFiles(
    sources.map(({ file }) => path.join(dir, file)),
    { sourceRoot: dir },
  )
  const rejected = sources.flatMap(({ index, file, text }) => {
    const found = diagnostics.filter((diagnostic) => path.basename(diagnostic.file) === file).map(formatDiagnostic)
    return found.length === 0 ? [] : [`seed ${SEED}, program ${index}\n${found.join('\n')}\n\n${text}`]
  })
  if (rejected.length > 0) throw new Error(`${rejected.length} of ${sources.length} programs rejected\n\n${rejected.slice(0, 3).join('\n')}`)
  expect(diagnostics).toEqual([])
})

test('a program made alone is the one a run makes, whatever was made before it', () => {
  const alone = generateProgram(SEED, 17)
  expect(run(SEED, 20)[17]).toEqual(alone)
  expect([19, 18, 17].map((index) => generateProgram(SEED, index))[2]).toEqual(alone)
})

test.each([
  [1, 0],
  [2024, 143],
])('seed %i, program %i has the same text twice, and its neighbours another', (seed, index) => {
  const text = printProgram(generateProgram(seed, index))
  expect(printProgram(generateProgram(seed, index))).toBe(text)
  expect(printProgram(generateProgram(seed, index + 1))).not.toBe(text)
  expect(printProgram(generateProgram(seed + 1, index))).not.toBe(text)
})

test('a program has the shapes of its six slots in the deck, also where one round ends and the next begins', () => {
  const deck = [0, 1, 2, 3].flatMap((round) => randomFrom(SEED, 'deck', round).shuffled(SHAPES))
  expect(SHAPES_PER_PROGRAM).toBe(6)
  expect(SHAPES.length % SHAPES_PER_PROGRAM).not.toBe(0)
  for (const [index, program] of run(SEED, deck.length / 6).entries()) {
    const dealt = deck.slice(index * 6, index * 6 + 6)
    expect(dealt.filter((shape) => !shapesIn(program).has(shape))).toEqual([])
  }
})

test('350 programs have every shape at least 20 times', () => {
  const written = run(SEED, 350).flatMap((program) => program.functions.map((fn) => fn.shape))
  const counts = SHAPES.map((shape) => ({ shape, count: written.filter((other) => other === shape).length }))
  expect(counts.filter(({ count }) => count < 20)).toEqual([])
})

test('no program has a function twice, by name or by shape, and every shape is a known one', () => {
  for (const program of run(SEED, 290)) {
    const names = program.functions.map((fn) => fn.name)
    expect(new Set(names).size).toBe(names.length)
    expect(shapesIn(program).size).toBe(names.length)
    expect([...shapesIn(program)].filter((shape) => !SHAPES.includes(shape))).toEqual([])
  }
})

test.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY])('there is no program %d', (index) => {
  expect(() => generateProgram(SEED, index)).toThrow(RangeError)
})
