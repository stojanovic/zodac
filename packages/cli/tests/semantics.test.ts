import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { semantics } from '../src/semantics.ts'

const root = resolve(import.meta.dirname, '../../..')

test('semantics agrees on generated programs and writes no regression file', { timeout: 600_000 }, async () => {
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const code = await semantics({ command: 'semantics', leanProject: join(root, 'lean'), programs: 5, runs: 3, seed: 1 })
  const printed = stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  stdout.mockRestore()
  expect(code, printed).toBe(0)
  expect(printed).toMatch(/^seed 1\n/)
  expect(printed).toMatch(/^\d+ cases agree over 5 programs$/m)
  expect(printed).toMatch(/^coverage: /m)
  expect(existsSync(join(root, 'lean/semantics.regressions.json'))).toBe(false)
})
