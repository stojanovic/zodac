import fs from 'node:fs'
import path from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { compileFile, DIAGNOSTICS, formatDiagnostic } from '../src/index.ts'

const doc = (name: string) => fs.readFileSync(path.resolve(import.meta.dirname, '../../../docs', name), 'utf8')
const guide = doc('writing-theorem-files.md')
const table = doc('diagnostics.md')

const fences = [...guide.matchAll(/^```ts( rejected)?\n([\s\S]*?)^```$/gm)].map(([, rejected, text = '']) => ({ rejected: rejected !== undefined, text }))
const accepted = fences.filter((fence) => !fence.rejected).map(({ text }) => ({ text, file: /^\/\/ (\S+\.theorem\.ts)\n/.exec(text)?.[1] }))
const rejected = fences
  .filter((fence) => fence.rejected)
  .flatMap(({ text }) => text.split(/^(?=\/\/ S\d{3}: )/m))
  .map((text) => ({ code: text.slice(3, 7), text }))

// Inside the package, so that @zodacjs/stdlib resolves through its dependencies.
const dir = fs.mkdtempSync(path.join(import.meta.dirname, 'tmp-guide-'))
for (const { file, text } of accepted) if (file !== undefined) fs.writeFileSync(path.join(dir, file), text)
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

function reports(name: string, text: string): readonly { readonly code: string; readonly shown: string }[] {
  const file = path.join(dir, name)
  fs.writeFileSync(file, text)
  const result = compileFile(file, { sourceRoot: dir, modules: { 'money.theorem.ts': 'Money' } })
  return result.ok ? [] : result.diagnostics.map((d) => ({ code: d.code, shown: formatDiagnostic(d) }))
}

test('the guide has examples of both kinds', () => {
  expect(accepted.length).toBeGreaterThan(8)
  expect(rejected.length).toBeGreaterThan(25)
})

test.each(accepted.map(({ file, text }, k) => ({ k, file: file ?? `example${k}.theorem.ts`, text })))('accepted example $k compiles', ({ file, text }) => {
  expect(reports(file, text).map((r) => r.shown)).toEqual([])
})

test.each(rejected.map(({ code, text }, k) => ({ k, code, text })))('the example of $code reports it first', ({ k, code, text }) => {
  const found = reports(`rejected${k}.theorem.ts`, text)
  expect(found[0]?.code, found.map((r) => r.shown).join('\n')).toBe(code)
})

test('the guide names every code the frontend can report', () => {
  const retired = [...table.matchAll(/^\| (S\d{3}) \| retired/gm)].map(([, code]) => code)
  expect(Object.keys(DIAGNOSTICS).filter((code) => !retired.includes(code) && !guide.includes(code))).toEqual([])
})
