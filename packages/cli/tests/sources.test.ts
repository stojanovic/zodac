import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { hashOf, LIBRARY_ROOTS, libraryLines, PACKAGES, packageLines } from '../src/sources.ts'

const root = resolve(import.meta.dirname, '../../..')
const dir = mkdtempSync(join(tmpdir(), 'zodac-sources-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function write(file: string, text: string): void {
  mkdirSync(dirname(join(dir, file)), { recursive: true })
  writeFileSync(join(dir, file), text)
}

test('packageLines gives one line per source file, nested ones included, and leaves stray files out', async () => {
  for (const file of ['a.ts', 'deep/er/b.mjs', 'c.json']) write(`package/${file}`, file)
  for (const file of ['.DS_Store', 'a.ts~', 'notes.md', 'deep/d.js']) write(`package/${file}`, 'stray')
  const expected = [`demo/a.ts ${hashOf('a.ts')}`, `demo/c.json ${hashOf('c.json')}`, `demo/deep/er/b.mjs ${hashOf('deep/er/b.mjs')}`]
  expect((await packageLines('demo', join(dir, 'package'))).toSorted()).toEqual(expected)
  expect((await packageLines('demo', `${join(dir, 'package')}/`)).toSorted()).toEqual(expected)
})

test('libraryLines leaves Tests.lean and stray files out, and has the file beside the directory only when there is one', async () => {
  for (const file of ['Core.lean', 'Deep/More.lean']) write(`lean/Lib/${file}`, file)
  for (const file of ['Tests.lean', 'Deep/Tests.lean', 'DeepTests.lean', '.DS_Store', 'Core.lean~', 'data.json']) write(`lean/Lib/${file}`, 'stray')
  write('lean/Other.lean', 'another library')
  const modules = [`Lib/Core.lean ${hashOf('Core.lean')}`, `Lib/Deep/More.lean ${hashOf('Deep/More.lean')}`]
  expect((await libraryLines(join(dir, 'lean'), 'Lib')).toSorted()).toEqual(modules)
  write('lean/Lib.lean', 'import Lib.Core')
  expect((await libraryLines(join(dir, 'lean'), 'Lib')).toSorted()).toEqual([`Lib.lean ${hashOf('import Lib.Core')}`, ...modules])
})

test('a directory without source files, and a missing one, throws', async () => {
  write('empty/lean/Lib/Tests.lean', 'stray')
  write('empty/lean/Lib.lean', 'import Lib.Core')
  mkdirSync(join(dir, 'empty/package'), { recursive: true })
  await expect(packageLines('demo', join(dir, 'empty/package'))).rejects.toThrow('no source files under')
  await expect(libraryLines(join(dir, 'empty/lean'), 'Lib')).rejects.toThrow('no source files under')
  await expect(packageLines('demo', join(dir, 'missing'))).rejects.toThrow('ENOENT')
  await expect(libraryLines(join(dir, 'empty/lean'), 'Missing')).rejects.toThrow('ENOENT')
})

test('every listed library root and package is in this repository', () => {
  for (const [library, module] of Object.entries(LIBRARY_ROOTS)) {
    expect(module.split('.')[0]).toBe(library)
    expect(existsSync(join(root, 'lean', `${module.replaceAll('.', '/')}.lean`)), module).toBe(true)
  }
  for (const name of PACKAGES) expect(existsSync(join(root, 'packages', name, 'src')), name).toBe(true)
})

test('sources.ts imports only Node built-ins, since a build script loads it before anything is built', () => {
  const text = readFileSync(join(root, 'packages/cli/src/sources.ts'), 'utf8')
  const imported = [...text.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map((found) => found[1] ?? '')
  expect(imported.length).toBeGreaterThan(0)
  expect(imported.filter((name) => !name.startsWith('node:') || !builtinModules.includes(name.slice('node:'.length)))).toEqual([])
})
