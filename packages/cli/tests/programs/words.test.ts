import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compileFiles, RESERVED_NAMES } from '@zodacjs/frontend'
import { afterAll, expect, test } from 'vitest'
import { ADJECTIVES, LEAN_WORDS, NOUNS, VERBS } from '../../src/programs/words.ts'

const JAVASCRIPT_KEYWORDS = (
  'abstract any arguments as async await bigint boolean break case catch class const continue debugger declare default delete do else enum eval ' +
  'export extends false finally for from function get if implements import in instanceof interface is keyof let module namespace never new null ' +
  'number object of package private protected public readonly return satisfies set static string super switch symbol this throw true try type ' +
  'typeof undefined unique unknown var void while with yield'
).split(' ')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-words-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

/** The codes reported for each word as the field of a type on a line of its own. */
function reports(words: readonly string[]): readonly (readonly [string, readonly string[]])[] {
  const file = path.join(dir, 'words.theorem.ts')
  fs.writeFileSync(file, words.map((word, k) => `export type T${k} = { readonly ${word}: bigint }\n`).join(''))
  const { diagnostics } = compileFiles([file], { sourceRoot: dir })
  return words.map((word, k) => [word, diagnostics.filter((d) => d.line === k + 1).map((d) => d.code)])
}

const ordinary = [...NOUNS, ...VERBS, ...ADJECTIVES]

test('there are enough words, each a lowercase one listed once', () => {
  expect(NOUNS.length).toBeGreaterThanOrEqual(60)
  expect(VERBS.length).toBeGreaterThanOrEqual(30)
  expect(ADJECTIVES.length).toBeGreaterThanOrEqual(30)
  expect(ordinary.filter((word) => !/^[a-z]+$/.test(word))).toEqual([])
  expect(ordinary.filter((word, k) => ordinary.indexOf(word) !== k)).toEqual([])
})

test('no ordinary word is reserved or a JavaScript keyword', () => {
  expect(ordinary.filter((word) => RESERVED_NAMES.has(word) || JAVASCRIPT_KEYWORDS.includes(word))).toEqual([])
})

test('every ordinary word is accepted as the name of a field', () => {
  expect(reports(ordinary).filter(([, codes]) => codes.length > 0)).toEqual([])
})

// Only this direction: a word that is gone from lean-tokens.json has to stay in the copy.
test('the copy has every word of lean-tokens.json', () => {
  const tokens: readonly string[] = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../frontend/src/lean-tokens.json'), 'utf8'))
  expect(tokens.length).toBeGreaterThan(200)
  expect(tokens.filter((word) => !LEAN_WORDS.includes(word))).toEqual([])
})

test('every word of Lean is accepted as the name of a field, where the translator quotes it', () => {
  expect(LEAN_WORDS.length).toBeGreaterThan(200)
  expect(reports(LEAN_WORDS).filter(([, codes]) => codes.length > 0)).toEqual([])
})
