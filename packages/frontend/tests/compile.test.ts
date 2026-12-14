import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { type AstModule, type CompileResult, compileFile, formatDiagnostic } from '../src/index.ts'

const repoRoot = path.resolve(import.meta.dirname, '../../..')
const goldenText = fs.readFileSync(path.join(repoRoot, 'lean/Golden/Purchase.ast.json'), 'utf8')

function moduleOf(result: CompileResult): AstModule {
  if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
  return result.module
}

test('compiles the golden purchase file to the checked-in AST', () => {
  const result = compileFile(path.join(repoRoot, 'examples/golden/src/purchase.theorem.ts'), { sourceRoot: repoRoot })
  const module = moduleOf(result)
  expect(module).toStrictEqual(JSON.parse(goldenText))
  expect(JSON.stringify(module, null, 2) + '\n').toBe(goldenText)
})

test('accepts every construct of the subset tour', () => {
  const module = moduleOf(compileFile(path.join(import.meta.dirname, 'fixtures/subset-tour.theorem.ts'), { sourceRoot: repoRoot }))
  expect(module.source).toBe('packages/frontend/tests/fixtures/subset-tour.theorem.ts')
  expect(module.functions.map((fn) => fn.name)).toStrictEqual(['negate', 'larger', 'clamp', 'sum', 'pathTotal'])
  const pathType = module.types.find((type) => type.name === 'Path')
  expect(pathType?.fields.find((field) => field.name === 'points')?.type).toStrictEqual({
    kind: 'array',
    element: { kind: 'record', name: 'Point' },
  })
  expect(module.functions[0]?.body).toStrictEqual({
    kind: 'record',
    fields: [
      {
        name: 'x',
        value: {
          kind: 'bin',
          op: 'sub',
          left: { kind: 'int', value: '0' },
          right: { kind: 'field', record: { kind: 'var', name: 'p' }, name: 'x' },
        },
      },
      {
        name: 'y',
        value: {
          kind: 'bin',
          op: 'sub',
          left: { kind: 'int', value: '0' },
          right: { kind: 'field', record: { kind: 'var', name: 'p' }, name: 'y' },
        },
      },
    ],
  })
})

test('reports a missing file as a TypeScript error instead of an empty module', () => {
  const result = compileFile(path.join(import.meta.dirname, 'fixtures/no-such-file.theorem.ts'), { sourceRoot: repoRoot })
  expect(result.ok).toBe(false)
  expect(result.ok ? [] : result.diagnostics.map((d) => d.code)).toContain('S100')
})
