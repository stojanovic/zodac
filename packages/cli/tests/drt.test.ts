import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { drt } from '../src/drt.ts'

const root = resolve(import.meta.dirname, '../../..')

test('drt agrees on the golden example and writes no regression file', { timeout: 600_000 }, async () => {
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const code = await drt({
    command: 'drt',
    file: join(root, 'examples/golden/src/purchase.theorem.ts'),
    module: 'Golden.Purchase',
    leanProject: join(root, 'lean'),
    runs: 20,
    seed: 1,
  })
  const printed = stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  stdout.mockRestore()
  expect(code, printed).toBe(0)
  expect(printed).toContain('seed 1\n')
  expect(printed).toMatch(/^decideRequest: \d+ cases agree$/m)
  expect(printed).toMatch(/^decideMonth: \d+ cases agree$/m)
  expect(existsSync(join(root, 'lean/Golden/Purchase.regressions.json'))).toBe(false)
})

test('drt refuses a file with no functions instead of reporting agreement on nothing', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'zodac-drt-test-')), 'empty.theorem.ts')
  writeFileSync(file, 'export type Pair = { readonly left: bigint; readonly right: bigint }\n')
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  const code = await drt({ command: 'drt', file, module: 'Empty', leanProject: join(root, 'lean'), runs: 20, seed: 1 })
  const printed = stderr.mock.calls.map(([chunk]) => String(chunk)).join('')
  stderr.mockRestore()
  expect(code, printed).toBe(2)
  expect(printed).toContain('declares no functions')
})
