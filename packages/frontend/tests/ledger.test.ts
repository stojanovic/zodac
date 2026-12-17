import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { compileFile, formatDiagnostic } from '../src/index.ts'

const repoRoot = path.resolve(import.meta.dirname, '../../..')
const fixture = path.join(import.meta.dirname, 'fixtures/ledger.theorem.ts')
const expectedText = fs.readFileSync(path.join(repoRoot, 'lean/Golden/Ledger.ast.json'), 'utf8')

test('the fixture is a copy of the golden ledger file', () => {
  expect(fs.readFileSync(fixture, 'utf8')).toBe(fs.readFileSync(path.join(repoRoot, 'examples/golden/src/ledger.theorem.ts'), 'utf8'))
})

test('compiles the ledger file to the expected AST, key order included, apart from source', () => {
  const result = compileFile(fixture, { sourceRoot: path.dirname(fixture) })
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  expect(result.module.source).toBe('ledger.theorem.ts')
  const expected: unknown = JSON.parse(expectedText)
  const module = { ...result.module, source: 'examples/golden/src/ledger.theorem.ts' }
  expect(module).toStrictEqual(expected)
  expect(JSON.stringify(module, null, 2) + '\n').toBe(expectedText)
})
