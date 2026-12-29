import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { compileFile, formatDiagnostic } from '@zodacjs/frontend'

const repoRoot = path.resolve(import.meta.dirname, '../../..')

test.each([
  { file: 'patterns.theorem.ts', module: 'Patterns' },
  { file: 'pattern-variants.theorem.ts', module: 'PatternVariants' },
  { file: 'brands.theorem.ts', module: 'Brands' },
  { file: 'closed-limits.theorem.ts', module: 'ClosedLimits' },
  { file: 'null-checks.theorem.ts', module: 'NullChecks' },
  { file: 'tag-checks.theorem.ts', module: 'TagChecks' },
  { file: 'text-values.theorem.ts', module: 'TextValues' },
  { file: 'ordinary-comparisons.theorem.ts', module: 'OrdinaryComparisons' },
  { file: 'everyday.theorem.ts', module: 'Everyday' },
])('compiles $file to the committed acceptance AST', ({ file, module }) => {
  const expected = fs.readFileSync(path.join(repoRoot, `lean/Acceptance/${module}.ast.json`), 'utf8')
  const result = compileFile(path.join(repoRoot, 'examples/golden/fixtures', file), { sourceRoot: repoRoot })
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  expect(JSON.stringify(result.module, null, 2) + '\n').toBe(expected)
})
