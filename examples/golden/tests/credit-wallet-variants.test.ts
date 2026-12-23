// A failed proof here is not a kill: a proof can break on a change that leaves its statement true. Mutation testing
// (`zodac mutate`) decides kills, by a counterexample the Lean kernel evaluates to false.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeAll, expect, test } from 'vitest'
import { PROPERTIES, checkProperty, goldenFailures, type WalletPort } from './credit-wallet-properties.ts'

type Replacement = [file: string, from: string, to: string]
type Variant = { name: string; bug: string; ts: Replacement; lean: Replacement; caughtBy: string }
type LeanFailures = { status: number | null; theorems: string[]; goldenCases: string[]; other: string[] }

const LEAN_TIMEOUT = 600000
const repoRoot = path.resolve(import.meta.dirname, '../../..')
const leanProject = path.join(repoRoot, 'lean')
const walletSources = path.join(repoRoot, 'examples/golden/src/credit-wallet')
const walletLean = path.join(leanProject, 'Golden/CreditWallet')
const variants = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../fixtures/credit-wallet-variants.json'), 'utf8')) as Variant[]
// The one variant no property catches: only a golden case pins down the last day.
const GOLDEN_ONLY = 'last-day-not-counted'

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-wallet-variant-'))
}

function replaceOnce(text: string, [file, from, to]: Replacement): string {
  const parts = text.split(from)
  if (parts.length !== 2) throw new Error(`${file}: expected the text to replace exactly once, found it ${parts.length - 1} times: ${from}`)
  return parts.join(to)
}

async function loadPort(replacement?: Replacement): Promise<WalletPort> {
  const dir = tempDir()
  fs.cpSync(walletSources, dir, { recursive: true })
  if (replacement !== undefined) {
    const file = path.join(dir, replacement[0])
    fs.writeFileSync(file, replaceOnce(fs.readFileSync(file, 'utf8'), replacement))
  }
  const load = (name: string): Promise<unknown> => import(pathToFileURL(path.join(dir, name)).href)
  return { rules: await load('rules.lean.ts'), w: await load('wallet.lean.ts'), cycles: await load('cycles.lean.ts') } as WalletPort
}

/** Wallet's definitions, changed or not, with Cycles, the properties and the golden cases stated over them. */
function walletWithProofs(replacement?: Replacement): string {
  const read = (name: string) => fs.readFileSync(path.join(walletLean, name), 'utf8')
  if (replacement !== undefined && replacement[0] !== 'Wallet.lean') throw new Error(`only Wallet.lean can be changed, not ${replacement[0]}`)
  const wallet = replacement === undefined ? read('Wallet.lean') : replaceOnce(read('Wallet.lean'), replacement)
  const withoutImports = (text: string) =>
    text
      .split('\n')
      .filter((line) => !line.startsWith('import '))
      .join('\n')
  const imports = ['import Semantics', 'import Golden.CreditWallet.Money', 'import Golden.CreditWallet.Rules']
  return [...imports, ...[wallet, read('Cycles.lean'), read('Properties.lean'), read('Golden.lean')].map(withoutImports)].join('\n')
}

/** For each line, the declaration it belongs to: a theorem, a golden case by its comment, or anything else. */
function owners(contents: string): string[] {
  let owner = 'before any declaration'
  let comment = ''
  return contents.split('\n').map((line) => {
    if (line.startsWith('-- ')) comment = line.slice(3)
    const theorem = /^theorem (\S+)/.exec(line)
    if (theorem) owner = `theorem ${theorem[1]}`
    else if (/^def case\d+ /.test(line)) owner = `golden ${comment}`
    else if (/^(@\[[^\]]*\] )?(def|structure|instance|inductive) /.test(line)) owner = `declaration ${line}`
    return owner
  })
}

function elaborate(contents: string): Promise<LeanFailures> {
  const file = path.join(tempDir(), 'Variant.lean')
  fs.writeFileSync(file, contents)
  return new Promise((resolve, reject) => {
    const child = spawn('lake', ['env', 'lean', file], { cwd: leanProject })
    let output = ''
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()))
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()))
    child.on('error', reject)
    child.on('close', (status) => {
      const byLine = owners(contents)
      const failed = new Set<string>()
      for (const line of output.split('\n')) {
        const error = new RegExp(`^${file.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+):\\d+: error`).exec(line)
        if (error) failed.add(byLine[Number(error[1]) - 1] ?? `line ${error[1]}`)
      }
      if (status !== 0 && failed.size === 0) failed.add(`lean exited ${status} without an error on a line: ${output}`)
      const named = (prefix: string) => [...failed].filter((each) => each.startsWith(prefix)).map((each) => each.slice(prefix.length))
      const other = [...failed].filter((each) => !each.startsWith('theorem ') && !each.startsWith('golden '))
      resolve({ status, theorems: named('theorem '), goldenCases: named('golden ').sort(), other })
    })
  })
}

const lean = new Map<string, LeanFailures>()

beforeAll(async () => {
  expect(spawnSync('lake', ['build', 'Golden.CreditWallet.Rules'], { cwd: leanProject, stdio: 'inherit' }).status).toBe(0)
  const runs = [{ name: 'unchanged', contents: walletWithProofs() }, ...variants.map((v) => ({ name: v.name, contents: walletWithProofs(v.lean) }))]
  const results = await Promise.all(runs.map((run) => elaborate(run.contents)))
  runs.forEach((run, n) => lean.set(run.name, results[n] as LeanFailures))
}, LEAN_TIMEOUT)

test('the fixture holds the six variants, each a different bug', () => {
  expect(variants.map((v) => v.name)).toEqual([
    'round-proration',
    'capped-debt',
    'expires-on-last-day',
    'grant-spent-first',
    'checks-balance-before-spend',
    GOLDEN_ONLY,
  ])
  for (const v of variants) {
    expect(v.ts[0]).toBe('wallet.lean.ts')
    expect(v.lean[0]).toBe('Wallet.lean')
    expect(v.ts[1]).not.toBe(v.ts[2])
    expect(v.lean[1]).not.toBe(v.lean[2])
    if (v.name !== GOLDEN_ONLY) expect(Object.keys(PROPERTIES)).toContain(v.caughtBy)
  }
})

// Shows a variant's failure comes from its bug, not from copying the port or concatenating the Lean files.
test('the unchanged copy passes every check the variants fail', async () => {
  const copy = await loadPort()
  for (const v of variants) if (v.name !== GOLDEN_ONLY) checkProperty(copy, v.caughtBy)
  expect(goldenFailures(copy)).toEqual([])
  expect(lean.get('unchanged')).toEqual({ status: 0, theorems: [], goldenCases: [], other: [] })
})

for (const v of variants) {
  test(`${v.name}: the TypeScript port fails ${v.caughtBy}`, async () => {
    const mutant = await loadPort(v.ts)
    if (v.name !== GOLDEN_ONLY) {
      expect(() => checkProperty(mutant, v.caughtBy)).toThrow(/failed on run/)
      return
    }
    expect(goldenFailures(mutant)).not.toEqual([])
    for (const name of Object.keys(PROPERTIES)) checkProperty(mutant, name)
  })

  test(`${v.name}: Lean rejects ${v.name === GOLDEN_ONLY ? 'a golden case' : v.caughtBy}, and its golden cases fail as the TypeScript port's do`, async () => {
    const result = lean.get(v.name)
    if (result === undefined) throw new Error(`${v.name} was not elaborated`)
    expect(result.status).not.toBe(0)
    expect(result.other, 'a changed definition must still compile, so only theorems and golden cases fail').toEqual([])
    if (v.name === GOLDEN_ONLY) expect(result.goldenCases).not.toEqual([])
    else expect(result.theorems.filter((name) => v.caughtBy.split(' / ').includes(name))).not.toEqual([])
    expect(result.goldenCases).toEqual(goldenFailures(await loadPort(v.ts)).sort())
  })
}
