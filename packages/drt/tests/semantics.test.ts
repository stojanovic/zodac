import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { coverage, printModule, runSemantics, sampleProgramModule } from '../src/semantics.ts'

const LEAN_PROJECT = fileURLToPath(new URL('../../../lean', import.meta.url))

test('re-exports the generator and the printer', () => {
  const module = sampleProgramModule({ programs: 2, seed: 1 })
  expect(module.functions.length).toBeGreaterThan(0)
  expect(printModule(module)).toContain(`export function ${module.functions[0]?.name}(`)
  expect(Object.keys(coverage(module))).toContain('fold')
})

test('eval agrees with Node on 200 generated programs, and every expression kind and operator ran', async () => {
  const result = await runSemantics({ leanProject: LEAN_PROJECT, programs: 200, runs: 20, seed: 1, nodes: ['node', 'node22'] })
  const module = sampleProgramModule({ programs: 200, seed: 1 })
  expect(result.disagreements).toEqual([])
  expect(result.seed).toBe(1)
  expect(result.programs).toBe(200)
  expect(result.cases).toBe(module.functions.length * 20)
  expect(result.coverage).toEqual(coverage(module))
  const missing = Object.entries(result.coverage).filter(([, count]) => count === 0)
  expect(missing).toEqual([])
  expect(Object.keys(result.coverage)).toEqual(
    expect.arrayContaining([
      'int',
      'var',
      'bin',
      'cmp',
      'if',
      'let',
      'record',
      'field',
      'call',
      'fold',
      'map',
      'filter',
      'concat',
      'length',
      'elementAt',
      'slice',
      'range',
      'sortBy',
      'equals',
      'emptyMap',
      'get',
      'set',
      'remove',
      'size',
      'entries',
      'bin:add',
      'bin:sub',
      'bin:mul',
      'cmp:lt',
      'cmp:le',
      'cmp:gt',
      'cmp:ge',
      'cmp:eq',
      'cmp:ne',
      'cmp:text',
      'cmp:choice',
      'match:choice',
    ]),
  )
}, 600000)
