import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { parseShares, renderShares } from '../../src/programs/shares.ts'

const MAIN = resolve(import.meta.dirname, '../../src/programs/main.ts')
const LEAN_RUN = 900_000

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'zodac-programs-main-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

type Result = { readonly status: number | null; readonly stdout: string; readonly stderr: string }

function programs(...args: readonly string[]): Promise<Result> {
  return new Promise((done, failed) => {
    const child = spawn(process.execPath, [MAIN, ...args], { env: { ...process.env, ZODAC_PROGRAMS_DIR: dir } })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (text: string) => (stdout += text))
    child.stderr.setEncoding('utf8').on('data', (text: string) => (stderr += text))
    child.on('error', failed)
    child.on('close', (status) => done({ status, stdout, stderr }))
  })
}

test.each([
  [[], 'missing command'],
  [['prove'], "unknown command 'prove'"],
  [['sample', '--seed', '1'], 'missing --programs'],
  [['sample', '--programs', '1'], 'missing --seed'],
  [['sample', '--programs', '0', '--seed', '1'], "invalid --programs '0'"],
  [['sample', '--programs', '1', '--seed', 'x'], "invalid --seed 'x'"],
  [['sample', '--programs', '1', '--seed', '1', 'more'], "unexpected argument 'more'"],
  [['sample', '--programs', '1', '--seed', '1', '--decision', 'd1'], '--decision does not apply to sample'],
  [['check', '--seed', '1'], '--seed does not apply to check'],
  [['check', '--runs', '1'], "Unknown option '--runs'"],
  [['update', '--programs', '1'], 'missing --seed'],
  [['update', '--seed', '1'], 'missing --programs'],
  [['update', '--programs', '1', '--seed', '1', '--decision', ' '], 'missing the id'],
])('%j is a usage error', async (args, message) => {
  const { status, stderr } = await programs(...args)
  expect(stderr).toContain(message)
  expect(status).toBe(2)
})

test('check without a file names the command that writes it', async () => {
  const { status, stderr } = await programs('check')
  expect(stderr).toContain('pnpm programs update')
  expect(status).toBe(2)
})

test(
  'two samples of one seed print the same text except for the last line',
  async () => {
    const first = await programs('sample', '--programs', '6', '--seed', '1')
    expect(first).toMatchObject({ status: 0, stderr: '' })
    const second = await programs('sample', '--programs', '6', '--seed', '1')
    const withoutLast = ({ stdout }: Result) => stdout.trimEnd().split('\n').slice(0, -1)
    expect(first.stdout).toContain('seed 1, 6 programs')
    expect(first.stdout).toMatch(/\n\d+ seconds?\n$/)
    expect(withoutLast(second)).toEqual(withoutLast(first))
    expect(readdirSync(dir)).toEqual([])
  },
  LEAN_RUN,
)

test(
  'update writes the file that check compares with',
  async () => {
    const file = join(dir, 'shares.json')
    expect(await programs('update', '--programs', '1', '--seed', '1')).toMatchObject({ status: 0, stderr: '' })
    const shares = parseShares(readFileSync(file, 'utf8'))
    expect(shares).toMatchObject({ seed: 1, programs: 1 })
    expect(await programs('check')).toMatchObject({ status: 0, stderr: '' })

    writeFileSync(file, renderShares({ ...shares, shapes: { ...shares.shapes, gone: { proven: 1, judged: 1 } } }))
    const fell = await programs('check')
    expect(fell.stdout).toContain('gone: no longer generated, before 1 of 1')
    expect(fell.status).toBe(1)
  },
  LEAN_RUN,
)

test(
  'a saved failure that still fails exits 1, and update writes no file',
  async () => {
    mkdirSync(join(dir, 'regressions'))
    writeFileSync(join(dir, 'regressions', 'bad.theorem.ts.txt'), '// rejected: a loop\nexport function f(): bigint {\n  while (true) {}\n}\n')
    const { status, stdout } = await programs('update', '--programs', '1', '--seed', '1')
    expect(stdout).toContain('bad.theorem.ts.txt: rejected')
    expect(status).toBe(1)
    expect(existsSync(join(dir, 'shares.json'))).toBe(false)
  },
  LEAN_RUN,
)
