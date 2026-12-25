import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { expect, test } from 'vitest'
import { loadPrograms, saveProgram } from '../../src/programs/regressions.ts'
import { temporaryDir } from '../lean-project.ts'

const source = `// arithmetic
export function twice(a: bigint): bigint {
  return a * 2n
}
`

const savedDir = () => join(temporaryDir('zodac-saved-'), 'regressions')

test('a directory that does not exist has no programs', () => {
  expect(loadPrograms(savedDir())).toEqual([])
})

test('a saved failure is read back with the same source, comment on top included', () => {
  const dir = savedDir()
  const file = saveProgram(dir, { source, kind: 'unbuilt', detail: 'Programs/A.lean:3: unknown\nmore' })
  expect(basename(file)).toMatch(/^[0-9a-f]{12}\.theorem\.ts\.txt$/)
  expect(readFileSync(file, 'utf8')).toBe(`// unbuilt: Programs/A.lean:3: unknown\n${source}`)
  expect(loadPrograms(dir)).toEqual([{ file, source }])
})

test('saving a program twice makes one file, whatever the detail', () => {
  const dir = savedDir()
  const first = saveProgram(dir, { source, kind: 'unbuilt', detail: 'one' })
  expect(saveProgram(dir, { source, kind: 'disagrees', detail: 'two' })).toBe(first)
  expect(readdirSync(dir)).toEqual([basename(first)])
})

test.each(['\n', '\r', '\r\n', '\u2028', '\u2029'])('a detail with the line end %j puts nothing but a comment above the source', (end) => {
  const dir = savedDir()
  const file = saveProgram(dir, { source, kind: 'unbuilt', detail: `one${end}export const x = 1` })
  expect(readFileSync(file, 'utf8')).toBe(`// unbuilt: one\n${source}`)
})

test.each(['', '\n\nexport type A = bigint', 'export type A = bigint\r\n'])('the source %j survives', (each) => {
  const dir = savedDir()
  saveProgram(dir, { source: each, kind: 'rejected', detail: '' })
  expect(loadPrograms(dir).map((program) => program.source)).toEqual([each])
})

test('programs come sorted by file name, and other files are left out', () => {
  const dir = savedDir()
  for (const n of [1, 2, 3, 4, 5]) saveProgram(dir, { source: `export type A${n} = bigint\n`, kind: 'rejected', detail: 'x' })
  writeFileSync(join(dir, 'README.md'), '')
  const files = loadPrograms(dir).map((program) => basename(program.file))
  expect(files).toHaveLength(5)
  expect(files).toEqual(files.toSorted())
})
