import { chmodSync, existsSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { semantics } from '../src/semantics.ts'
import { stubPathWithoutNode22 } from './lean-project.ts'

const root = resolve(import.meta.dirname, '../../..')

test('semantics agrees on generated programs and writes no regression file', { timeout: 600_000 }, async () => {
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const code = await semantics({ command: 'semantics', leanProject: join(root, 'lean'), programs: 5, runs: 3, seed: 1 })
  const printed = stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  stdout.mockRestore()
  expect(code, printed).toBe(0)
  expect(printed).toMatch(/^seed 1\n\d+ cases agree over 5 programs\ncoverage: .*\n$/)
  expect(existsSync(join(root, 'lean/semantics.regressions.json'))).toBe(false)
})

test('without node22, semantics says so after the seed', { timeout: 600_000 }, async () => {
  stubPathWithoutNode22()
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const code = await semantics({ command: 'semantics', leanProject: join(root, 'lean'), programs: 5, runs: 3, seed: 1 })
  const printed = stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  stdout.mockRestore()
  expect(code, printed).toBe(0)
  expect(printed).toMatch(
    /^seed 1\nnote: compared with Node v\S+ only, because there is no node22 on the PATH\n\d+ cases agree over 5 programs\ncoverage: .*\n$/,
  )
})

test('semantics fails on a broken node22 instead of comparing with one Node', async () => {
  const broken = join(stubPathWithoutNode22(), 'node22')
  writeFileSync(broken, '#!/bin/sh\nexit 1\n')
  chmodSync(broken, 0o755)
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  const code = await semantics({ command: 'semantics', leanProject: join(root, 'lean'), programs: 5, runs: 3, seed: 1 })
  const [printed, errors] = [stdout, stderr].map((spy) => spy.mock.calls.map(([chunk]) => String(chunk)).join(''))
  stdout.mockRestore()
  stderr.mockRestore()
  expect(code).toBe(2)
  expect(printed).toBe('seed 1\n')
  expect(errors).toContain('zodac semantics: node22 --version exited with 1')
})
