import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'zodac-lake-'))
const bin = join(dir, 'bin')
mkdirSync(bin)
afterAll(() => rmSync(dir, { recursive: true, force: true }))

let stderr = ''
beforeEach(() => {
  stderr = ''
  // Each test gets a module that has not announced the first run yet.
  vi.resetModules()
  vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
    stderr += String(text)
    return true
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

function lakeThat(body: string): void {
  writeFileSync(join(bin, 'lake'), `#!/bin/sh\n${body}\n`)
  chmodSync(join(bin, 'lake'), 0o755)
  vi.stubEnv('PATH', `${bin}:/usr/bin:/bin`)
}

test('without Lean the error says how to install it', async () => {
  vi.stubEnv('PATH', join(dir, 'empty'))
  const { runLake } = await import('../src/lake.ts')
  await expect(runLake(dir, ['build'])).rejects.toThrow(/Lean is not installed[^]*elan-init\.sh \| sh[^]*lean-lang\.org\/install/)
})

test('a directory that is not there is not reported as a missing Lean', async () => {
  lakeThat('exit 0')
  const { runLake } = await import('../src/lake.ts')
  await expect(runLake(join(dir, 'gone'), ['build'])).rejects.toThrow('ENOENT')
})

test('a long first run says what it does, and a short one says nothing', { timeout: 20_000 }, async () => {
  const { runLake } = await import('../src/lake.ts')
  lakeThat('exit 0')
  await runLake(dir, ['build'])
  expect(stderr).toBe('')
  lakeThat('sleep 4')
  await runLake(dir, ['build'])
  expect(stderr).toContain('The first run downloads Lean')
})

test('once Zodac is built, a long run says nothing', { timeout: 20_000 }, async () => {
  const built = join(dir, 'built/.lake/build/bin')
  mkdirSync(built, { recursive: true })
  writeFileSync(join(built, 'zodac-lean'), '')
  lakeThat('sleep 4')
  const { runLake } = await import('../src/lake.ts')
  await runLake(join(dir, 'built'), ['build'])
  expect(stderr).toBe('')
})
