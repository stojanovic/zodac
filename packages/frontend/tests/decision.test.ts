import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { compileFile, formatDiagnostic } from '../src/index.ts'

const repoRoot = path.resolve(import.meta.dirname, '../../..')
const fixture = path.join(import.meta.dirname, 'fixtures/decision.theorem.ts')
const expectedText = fs.readFileSync(path.join(repoRoot, 'roadmap/zodac-phase-2.decision.ast.json'), 'utf8')

test('the fixture is the plan copy of the decision file', () => {
  expect(fs.readFileSync(fixture, 'utf8')).toBe(fs.readFileSync(path.join(repoRoot, 'roadmap/zodac-phase-2.decision.theorem.ts.txt'), 'utf8'))
})

test('compiles the decision file to the expected AST, key order included, apart from source', () => {
  const result = compileFile(fixture, { sourceRoot: path.dirname(fixture) })
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  expect(result.module.source).toBe('decision.theorem.ts')
  const expected: unknown = JSON.parse(expectedText)
  const module = { ...result.module, source: 'examples/golden/src/decision.theorem.ts' }
  expect(module).toStrictEqual(expected)
  expect(JSON.stringify(module, null, 2) + '\n').toBe(expectedText)
})
