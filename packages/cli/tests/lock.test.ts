import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { AstModule } from '@zodac/frontend'
import { expect, test } from 'vitest'
import { loadConfig } from '../src/config.ts'
import { compileModules } from '../src/generate.ts'
import { astHashes, type Lock, lockProblems, parseLock, propertyFingerprint, renderLock } from '../src/lock.ts'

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
    write(file, 'changed\n')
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
