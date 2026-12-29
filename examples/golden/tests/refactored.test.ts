import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { compileFile, formatDiagnostic } from '@zodacjs/frontend'

const repoRoot = path.resolve(import.meta.dirname, '../../..')

test('compiles the refactored golden file to the committed acceptance AST', () => {
  const expected = fs.readFileSync(path.join(repoRoot, 'lean/Acceptance/Refactored.ast.json'), 'utf8')
  const result = compileFile(path.join(repoRoot, 'examples/golden/fixtures/refactored.theorem.ts'), { sourceRoot: repoRoot })
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  expect(JSON.stringify(result.module, null, 2) + '\n').toBe(expected)
})
