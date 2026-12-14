import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'

const repoRoot = path.resolve(import.meta.dirname, '../../..')
const fromFrontend = createRequire(path.resolve(import.meta.dirname, '../package.json'))
const fromRoot = createRequire(path.join(repoRoot, 'package.json'))

type Checker = { name: string; version: string; binName: string; bin: string }

function checker(require: NodeJS.Require, name: string, binName: string): Checker {
  const manifestPath = require.resolve(`${name}/package.json`)
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    version: string
    bin: Record<string, string>
  }
  const binPath = manifest.bin[binName]
  if (binPath === undefined) throw new Error(`${name} has no "${binName}" bin in ${manifestPath}`)
  return { name, version: manifest.version, binName, bin: path.join(path.dirname(manifestPath), binPath) }
}

const checkers = [
  { expected: '6.0.3', ...checker(fromFrontend, 'typescript', 'tsc') },
  { expected: '7.0.2', ...checker(fromRoot, 'typescript-7.0.2', 'tsc') },
  { expected: '7.0.0-dev.20260222.1', ...checker(fromRoot, 'tsgo-20260222', 'tsgo') },
  { expected: '7.0.0-dev.20260707.2', ...checker(fromRoot, 'tsgo-20260707', 'tsgo') },
]

function runStrict(bin: string, files: string[]): { status: number | null; output: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-ts-versions-'))
  const tsconfig = path.join(dir, 'tsconfig.json')
  const compilerOptions = {
    strict: true,
    noEmit: true,
    target: 'es2022',
    lib: ['es2022'],
    types: [],
    skipLibCheck: true,
  }
  fs.writeFileSync(tsconfig, JSON.stringify({ compilerOptions, files }))
  const result = spawnSync(process.execPath, [bin, '-p', tsconfig], { encoding: 'utf8' })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

test.each(checkers)(
  '$name accepts the subset tour and the golden example under --strict',
  ({ name, version, expected, bin }) => {
    expect(version).toBe(expected)
    const files = [path.join(repoRoot, 'examples/golden/src/purchase.theorem.ts'), path.resolve(import.meta.dirname, 'fixtures/subset-tour.theorem.ts')]
    const { status, output } = runStrict(bin, files)
    expect(status, `${name} failed:\n${output}`).toBe(0)
  },
  120_000,
)

test.each(checkers)(
  '$name rejects a bigint plus a number with TS2365',
  ({ name, version, expected, bin }) => {
    expect(version).toBe(expected)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-ts-bad-'))
    const bad = path.join(dir, 'bad.theorem.ts')
    fs.writeFileSync(bad, 'export function f(a: bigint): bigint {\n  return a + 1\n}\n')
    const { status, output } = runStrict(bin, [bad])
    expect(status, `${name} unexpectedly passed:\n${output}`).not.toBe(0)
    expect(output, `${name} output:\n${output}`).toContain('TS2365')
  },
  120_000,
)
