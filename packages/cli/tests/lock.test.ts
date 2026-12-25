import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { AstModule } from '@zodac/frontend'
import { expect, test } from 'vitest'
import { loadConfig } from '../src/config.ts'
import { compileModules } from '../src/generate.ts'
import {
  astHashes,
  compareFingerprint,
  functionCalls,
  generateFingerprint,
  hashOf,
  type Lock,
  lockProblems,
  parseLock,
  propertyFingerprint,
  renderLock,
} from '../src/lock.ts'
import { readRelease, type Release } from '../src/release.ts'
import { LIBRARY_ROOTS, libraryLines, PACKAGES, packageLines } from '../src/sources.ts'

const root = resolve(import.meta.dirname, '../../..')
const config = await loadConfig(join(root, 'zodac.config.json'))
const { modules } = await compileModules(config)
const before = astHashes(modules)

/** The functions whose hash changes when `edit` rewrites one module's AST text. */
function changedBy(module: string, edit: (text: string) => string): readonly string[] {
  const edited = modules.map((m) => {
    if (m.entry.module !== module) return m
    const text = JSON.stringify(m.ast)
    const next = edit(text)
    if (next === text) throw new Error('the edit changed nothing')
    return { ...m, ast: JSON.parse(next) as AstModule }
  })
  const after = astHashes(edited)
  return [...before.keys()].filter((key) => before.get(key) !== after.get(key)).map((key) => key.replace(/^Golden\.(CreditWallet\.)?/, ''))
}

test('a changed body changes the hash of the function and of its callers in other modules, and of nothing else', () => {
  expect(changedBy('Golden.CreditWallet.Money', (t) => t.replace('"op":"le"', '"op":"lt"'))).toEqual([
    'Money.isAmount',
    'Rules.isValidRule',
    'Wallet.isValidSpend',
    'Wallet.isValid',
  ])
})

test('a function used as a value is a callee: the imported one that takes it, and the one passed to it', () => {
  // sumAmounts is `sumBy(spends, spendAmount)`, and exprChildren returns nothing for the closure of spendAmount.
  expect(changedBy('Golden.CreditWallet.Money', (t) => t.replaceAll('"total"', '"sum"'))).toContain('Wallet.sumAmounts')
  const changed = changedBy('Golden.CreditWallet.Wallet', (t) =>
    t.replace('"name":"s"},"name":"amount"}},{"name":"sumAmounts"', '"name":"s"},"name":"day"}},{"name":"sumAmounts"'),
  )
  expect(changed).toEqual(expect.arrayContaining(['Wallet.spendAmount', 'Wallet.sumAmounts', 'Cycles.closeCycles']))
  expect(changed).not.toContain('Wallet.maxSpends')
})

test('functionCalls gives the functions a body calls or passes, each under its own module, without the function itself', () => {
  const calls = functionCalls(new Map(modules.map(({ entry: { module }, ast }) => [module, ast])))
  expect(calls('Golden.CreditWallet.Wallet.sumAmounts').toSorted()).toEqual(['Golden.CreditWallet.Money.sumBy', 'Golden.CreditWallet.Wallet.spendAmount'])
  expect(calls('Golden.CreditWallet.Wallet.maxSpends')).toEqual([])
  // unspentCarry calls itself.
  expect(calls('Golden.CreditWallet.Wallet.unspentCarry')).toEqual(['Golden.CreditWallet.Wallet.countsAgainstCarry'])
  // Imported by the module, not declared in it.
  expect(() => calls('Golden.CreditWallet.Wallet.sumBy')).toThrow('no function Golden.CreditWallet.Wallet.sumBy')
  expect(() => calls('Golden.Missing.f')).toThrow('no function Golden.Missing.f')
  // verify --module knows only the AST of its own module.
  const wallet = modules.filter(({ entry }) => entry.module === 'Golden.CreditWallet.Wallet')
  const alone = functionCalls(new Map(wallet.map(({ entry: { module }, ast }) => [module, ast])))
  expect(alone('Golden.CreditWallet.Wallet.sumAmounts')).toEqual(['Golden.CreditWallet.Wallet.spendAmount'])
})

test("a brand's condition is part of every function that reaches the brand, also through another type", () => {
  const changed = changedBy('Golden.Decision', (t) =>
    t.replace('"check":{"param":"n","predicate":{"kind":"cmp","op":"gt"', '"check":{"param":"n","predicate":{"kind":"cmp","op":"ge"'),
  )
  expect(changed).toContain('Decision.requestAmount')
  expect(changed).not.toContain('Decision.budgetUsedBasisPoints')
})

test('the property fingerprint follows every library a property run uses, and ignores their tests and other libraries', async () => {
  const lean = mkdtempSync(join(tmpdir(), 'zodac-fingerprint-'))
  const write = (file: string, text: string) => writeFileSync(join(lean, file), text)
  const used = ['Ast', 'Codec', 'PropertyRun', 'Semantics', 'Translate']
  for (const library of [...used, 'StatementCheck']) {
    mkdirSync(join(lean, library))
    write(`${library}/Main.lean`, 'def one := 1\n')
  }
  const now = () => propertyFingerprint({ ...config, lean })
  const seen = [await now()]
  write('PropertyRun/Tests.lean', '-- a test\n')
  write('StatementCheck/Main.lean', 'def two := 2\n')
  expect(await now()).toBe(seen[0])
  for (const library of used) {
    write(`${library}/Main.lean`, 'def two := 2\n')
    const next = await now()
    expect(seen, library).not.toContain(next)
    seen.push(next)
  }
  for (const file of ['Semantics.lean', 'lean-toolchain', 'lakefile.toml', 'lakefile.lean', 'lake-manifest.json']) {
    write(file, file === 'lake-manifest.json' ? '{"packages":[]}\n' : 'changed\n')
    const next = await now()
    expect(seen, file).not.toContain(next)
    seen.push(next)
  }
})

test('a file in a package that is no source, such as one a file manager leaves, does not change the fingerprint', async () => {
  const lean = join(root, 'lean')
  const before_ = await propertyFingerprint({ ...config, lean })
  const stray = join(root, 'packages/stdlib/src/.DS_Store')
  writeFileSync(stray, 'x')
  try {
    expect(await propertyFingerprint({ ...config, lean })).toBe(before_)
  } finally {
    rmSync(stray)
  }
})

/** What the pack script records of this repository. */
async function packed(): Promise<Release> {
  const [lean, packages, libraries] = [join(root, 'lean'), new Map<string, readonly string[]>(), new Map<string, readonly string[]>()]
  for (const name of PACKAGES) packages.set(name, await packageLines(name, join(root, 'packages', name, 'src')))
  for (const name of Object.keys(LIBRARY_ROOTS)) libraries.set(name, await libraryLines(lean, name))
  return {
    version: '0.0.0',
    lean: { url: 'https://example.com/zodac', rev: '0'.repeat(40), toolchain: 'leanprover/lean4:v4.36.0' },
    packages: Object.fromEntries(packages),
    libraries: Object.fromEntries(libraries),
    lakefile: hashOf(readFileSync(join(lean, 'lakefile.toml'), 'utf8')),
  }
}

const FINGERPRINTS = [
  { name: 'generate', fingerprint: generateFingerprint, uses: ['frontend'] },
  { name: 'compare', fingerprint: compareFingerprint, uses: ['codec', 'drt', 'frontend', 'stdlib'] },
  { name: 'property', fingerprint: propertyFingerprint, uses: ['codec', 'drt', 'frontend', 'properties', 'stdlib'] },
]

test('the committed lock was written by the zodac of this repository, which is no release', async () => {
  expect(await readRelease()).toBeUndefined()
  expect(await generateFingerprint(config)).toBe(parseLock(readFileSync(join(root, 'zodac.lock'), 'utf8')).zodac)
})

test.each(FINGERPRINTS)('the $name fingerprint is the same from a release, and follows each package line it records', async ({ fingerprint, uses }) => {
  const release = await packed()
  const expected = await fingerprint(config)
  expect(await fingerprint(config, release)).toBe(expected)
  for (const name of PACKAGES) {
    const [first = '', ...rest] = release.packages[name] ?? []
    const changed = { ...release, packages: { ...release.packages, [name]: [first.replace(/.$/, (c) => (c === '0' ? '1' : '0')), ...rest] } }
    const next = await fingerprint(config, changed)
    if (uses.includes(name)) expect(next, name).not.toBe(expected)
    else expect(next, name).toBe(expected)
  }
})

test.each(FINGERPRINTS)('the $name fingerprint throws when the release lacks a package it needs, or lists no file of it', async ({ fingerprint, uses }) => {
  const release = await packed()
  for (const name of uses) {
    const { [name]: _, ...packages } = release.packages
    await expect(fingerprint(config, { ...release, packages }), name).rejects.toThrow(`release.json lists no source files of ${name}`)
    await expect(fingerprint(config, { ...release, packages: { ...packages, [name]: [] } }), name).rejects.toThrow(
      `release.json lists no source files of ${name}`,
    )
  }
})

test("a project that has Zodac's Lean package as a dependency gets the fingerprint of this repository", async () => {
  const lean = mkdtempSync(join(tmpdir(), 'zodac-installed-'))
  try {
    const packages = [{ type: 'path', name: 'zodac', dir: join(root, 'lean') }]
    writeFileSync(join(lean, 'lake-manifest.json'), JSON.stringify({ packages }))
    // The tool runs its own library, so one of the project's with the same name counts for nothing.
    mkdirSync(join(lean, 'Semantics'))
    writeFileSync(join(lean, 'Semantics/Core.lean'), 'def one := 1\n')
    expect(await generateFingerprint({ ...config, lean }, await packed())).toBe(await generateFingerprint(config))
  } finally {
    rmSync(lean, { recursive: true })
  }
})

const entry = { ast: 'a'.repeat(32), definition: 'b'.repeat(32), statement: 'c'.repeat(32) }
const lock: Lock = {
  lean: 'v1',
  zodac: 'd'.repeat(32),
  entries: new Map([
    ['M.g', entry],
    ['M.f', entry],
  ]),
}

test('a lock renders its entries in name order and reads back the same', () => {
  const text = renderLock(lock)
  expect(
    text
      .split('\n')
      .slice(4, 6)
      .map((line) => line.split(' ')[0]),
  ).toEqual(['M.f', 'M.g'])
  expect(renderLock(parseLock(text))).toBe(text)
})

test('lockProblems names a missing, an extra and a changed entry, and another version', () => {
  const committed: Lock = {
    ...lock,
    lean: 'v0',
    entries: new Map([
      ['M.f', { ...entry, definition: '0'.repeat(32) }],
      ['M.old', entry],
    ]),
  }
  expect(lockProblems(lock, lock)).toEqual([])
  expect(lockProblems(committed, lock)).toEqual([
    'the lock was written with Lean v0, and this is v1',
    'M.g has no lock entry',
    'M.f: the definition changed since the lock was written',
    'M.old is locked, but the source declares no such function',
  ])
})

test.each([
  { label: 'a merge conflict', edit: (t: string) => t.replace('M.g', '<<<<<<< HEAD\nM.g') },
  { label: 'a repeated entry', edit: (t: string) => t.replace('M.g', 'M.f') },
  { label: 'a short hash', edit: (t: string) => t.replace('ast:a', 'ast:') },
  { label: 'no final newline', edit: (t: string) => t.trimEnd() },
  { label: 'another format', edit: (t: string) => t.replace('lock 1', 'lock 2') },
  { label: 'an empty file', edit: () => '' },
])('parseLock rejects $label', ({ edit }) => {
  expect(() => parseLock(edit(renderLock(lock)))).toThrow('zodac.lock line')
})
