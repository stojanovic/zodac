import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compileFile, formatDiagnostic } from '@zodacjs/frontend'
import { afterAll, expect, test } from 'vitest'
import { applied, compileMutants, loadMutant, type SourceMutant, sourceMutants } from '../src/mutants.ts'
import type { SourceModule } from '../src/project.ts'

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'zodac-test-mutants-'))
afterAll(() => fs.rmSync(temporary, { recursive: true, force: true }))

const HEAD = 'export function f(): bigint {\n  return '
const mutantsOf = (text: string) => sourceMutants('f.lean.ts', text).map((mutant) => [mutant.operator, applied(text, mutant)])

test.each<[expression: string, mutants: readonly [operator: string, expression: string][]]>([
  [
    'a < b',
    [
      ['comparison', 'a <= b'],
      ['comparison', 'a > b'],
    ],
  ],
  [
    'a <= b',
    [
      ['comparison', 'a < b'],
      ['comparison', 'a >= b'],
    ],
  ],
  [
    'a > b',
    [
      ['comparison', 'a >= b'],
      ['comparison', 'a < b'],
    ],
  ],
  [
    'a >= b',
    [
      ['comparison', 'a > b'],
      ['comparison', 'a <= b'],
    ],
  ],
  ['a + b', [['arithmetic', 'a - b']]],
  ['a - b', [['arithmetic', 'a + b']]],
  ['a * b', [['arithmetic', 'a + b']]],
  ['a / b', [['arithmetic', 'a * b']]],
  ['a % b', [['arithmetic', 'a / b']]],
  ['-a', [['arithmetic', 'a']]],
  [
    'a && b',
    [
      ['logical', 'a || b'],
      ['branch', 'a'],
      ['branch', 'b'],
    ],
  ],
  [
    'a || b',
    [
      ['logical', 'a && b'],
      ['branch', 'a'],
      ['branch', 'b'],
    ],
  ],
  [
    'c ? a : b',
    [
      ['negate', '!(c) ? a : b'],
      ['branch', '(a)'],
      ['branch', '(b)'],
    ],
  ],
  ['0n', [['constant', '1n']]],
  [
    '5n',
    [
      ['constant', '6n'],
      ['constant', '4n'],
    ],
  ],
  ['true', [['constant', 'false']]],
  ['false', [['constant', 'true']]],
  ['min(a, b)', [['min-max', 'max(a, b)']]],
  ['max(a, b)', [['min-max', 'min(a, b)']]],
  ['a === b', []],
  ['g(a)', []],
])('the mutants of %s', (expression, mutants) => {
  expect(mutantsOf(`${HEAD}${expression}\n}\n`)).toEqual(mutants.map(([operator, to]) => [operator, `${HEAD}${to}\n}\n`]))
})

test('an if without an else is negated and dropped, one with an else only negated', () => {
  const dropped = 'export function f(a: boolean): bigint {\n  if (a) return b\n  return c\n}\n'
  expect(mutantsOf(dropped)).toEqual([
    ['negate', dropped.replace('(a) return', '(!(a)) return')],
    ['branch', dropped.replace('if (a) return b', '')],
  ])
  const kept = 'export function f(a: boolean): bigint {\n  if (a) return b\n  else return c\n}\n'
  expect(mutantsOf(kept)).toEqual([['negate', kept.replace('(a) return', '(!(a)) return')]])
})

test('a null check that narrows a type is neither negated nor dropped', () => {
  expect(mutantsOf('export function f(a: bigint | null): bigint {\n  if (a === null) return b\n  return a\n}\n')).toEqual([])
  expect(mutantsOf('export function f(a: bigint | null): bigint {\n  if (null !== a) return a\n  return b\n}\n')).toEqual([])
  expect(mutantsOf(`${HEAD}a === null ? b : c\n}\n`).map(([operator]) => operator)).toEqual(['branch', 'branch'])
})

test('types and imports have no mutants', () => {
  expect(sourceMutants('f.lean.ts', "import { min } from '@zodacjs/stdlib'\nexport type T = { readonly ok: true; readonly n: 5n }\n")).toEqual([])
})

test('a constant is changed where a function reads it, and counts for that function', () => {
  const text = `const MOST = 12n
const LEAST = -1n
const ON = true
const START: State = 'open'
export function first(a: bigint): boolean {
  return a < MOST
}
export function second(a: bigint): bigint {
  return ON ? LEAST : a
}
`
  const shown = sourceMutants('f.lean.ts', text)
    .filter(({ operator }) => operator === 'constant')
    .map(({ fn, line, label }) => `${fn} ${line} ${label}`)
  expect(shown).toEqual(['first 6 MOST -> 13n', 'first 6 MOST -> 11n', 'second 9 ON -> false', 'second 9 LEAST -> 0n', 'second 9 LEAST -> (-2n)'])
})

test('a constant is read as TypeScript reads it: with separators, in hexadecimal and in parentheses', () => {
  const text = `const MOST = 10_000n
const MASK = 0x10n
const LEAST = -(1_000n)
const OFF = (false)
export function first(a: bigint): boolean {
  return a < MOST && a < MASK && a > LEAST && OFF
}
`
  const changed = sourceMutants('f.lean.ts', text).filter(({ operator }) => operator === 'constant')
  expect(changed.map(({ to }) => to)).toEqual(['10001n', '9999n', '17n', '15n', '(-999n)', '(-1001n)', 'true'])
})

test('a mutant names its function and the place of the changed code', () => {
  const text = `export function first(a: bigint): boolean {
  return (
    0n <= a &&
    a < 9n
  )
}

export function second(a: bigint): bigint {
  return a + 1n
}
`
  const shown = sourceMutants('f.lean.ts', text).map(({ fn, line, column, label }) => `${fn} ${line}:${column} ${label}`)
  expect(shown).toEqual([
    'first 3:13 && -> ||',
    'first 4:5 drop a < 9n',
    'first 3:5 drop 0n <= a',
    'first 3:8 <= -> <',
    'first 3:8 <= -> >=',
    'first 3:5 0n -> 1n',
    'first 4:7 < -> <=',
    'first 4:7 < -> >',
    'first 4:9 9n -> 10n',
    'first 4:9 9n -> 8n',
    'second 9:12 + -> -',
    'second 9:14 1n -> 2n',
    'second 9:14 1n -> 0n',
  ])
})

test('a min-max mutant imports the other name once and keeps every line where it was', () => {
  const withImport = (names: string) => `import {${names}} from '@zodacjs/stdlib'\nexport function f(a: bigint): bigint {\n  return min(a, b)\n}\n`
  const change = (names: string) => {
    const text = withImport(names)
    const [mutant] = sourceMutants('f.lean.ts', text)
    return applied(text, mutant as SourceMutant)
  }
  expect(change(' min ')).toBe(withImport(' max, min ').replace('min(a', 'max(a'))
  expect(change(' max, min ')).toBe(withImport(' max, min ').replace('min(a', 'max(a'))
  expect(change('\n  length,\n  min,\n')).toBe(withImport(' max,\n  length,\n  min,\n').replace('min(a', 'max(a'))
  const quoted = withImport(' min ').replaceAll("'", '"')
  expect(applied(quoted, sourceMutants('f.lean.ts', quoted)[0] as SourceMutant)).toBe(quoted.replace('{ min', '{ max, min').replace('min(a', 'max(a'))
})

test('a min-max mutant changes the import itself and not a comment that looks like one', () => {
  const comment = "// import { min } from '@zodacjs/stdlib'\n"
  const text = `${comment}import { min } from '@zodacjs/stdlib'\nexport function f(a: bigint): bigint {\n  return min(a, 1n)\n}\n`
  const [mutant] = sourceMutants('f.lean.ts', text)
  expect(applied(text, mutant as SourceMutant)).toBe(
    `${comment}import { max, min } from '@zodacjs/stdlib'\nexport function f(a: bigint): bigint {\n  return max(a, 1n)\n}\n`,
  )
})

const LIMITS = `export function topAmount(): bigint {
  return 10n
}
`
const PAY = `import { min } from '@zodacjs/stdlib'
import { topAmount } from './limits.lean.ts'

export function pay(a: bigint, cap: bigint | null): bigint {
  if (a < 0n) return 0n
  const sum = cap === null ? 0n : a + cap
  return min(sum, topAmount())
}
`

function project(): readonly SourceModule[] {
  const root = fs.mkdtempSync(path.join(temporary, 'project-'))
  fs.symlinkSync(path.join(import.meta.dirname, '../../../examples/golden/node_modules'), path.join(root, 'node_modules'))
  const texts = { 'limits.lean.ts': LIMITS, 'pay.lean.ts': PAY }
  for (const [name, text] of Object.entries(texts)) fs.writeFileSync(path.join(root, name), text)
  const modules = { 'limits.lean.ts': 'Shop.Limits', 'pay.lean.ts': 'Shop.Pay' }
  return Object.entries(modules).map(([source, module]) => {
    const file = path.join(root, source)
    const result = compileFile(file, { sourceRoot: root, modules })
    if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
    return { file, module, ast: result.module }
  })
}

const snapshot = (modules: readonly SourceModule[]) =>
  modules.map(({ file }) => ({ text: fs.readFileSync(file, 'utf8'), changed: fs.statSync(file).mtimeMs, beside: fs.readdirSync(path.dirname(file)) }))

test('each mutant compiles on its own, a rejected one with its code, and the sources are never written to', () => {
  const modules = project()
  const before = snapshot(modules)
  const compiled = compileMutants(modules, 'Shop.Pay')
  expect(snapshot(modules)).toEqual(before)
  expect(compiled.map((each) => each.mutant)).toEqual(sourceMutants('pay.lean.ts', PAY))

  // Without the null check, `a + cap` no longer type-checks.
  const dropped = compiled.find((each) => each.mutant.label === 'drop 0n')
  expect(dropped).toMatchObject({ rejected: expect.stringMatching(/^S100: ./) })
  expect(dropped).not.toHaveProperty('ast')

  const unchanged = modules[1]?.ast
  const accepted = compiled.flatMap((each) => ('ast' in each ? [each] : []))
  expect(accepted.map((each) => each.mutant.label)).toEqual(expect.arrayContaining(['+ -> -', 'min -> max', '< -> <=']))
  for (const { ast, mutant } of accepted) {
    expect(ast, mutant.label).not.toEqual(unchanged)
    expect({ source: ast.source, imports: ast.imports }, mutant.label).toEqual({ source: 'pay.lean.ts', imports: unchanged?.imports })
  }
})

test('the sources are as they were after a mutant that does not parse, and the next mutant still compiles', () => {
  const modules = project()
  const before = snapshot(modules)
  const [first] = sourceMutants('pay.lean.ts', PAY)
  const broken: SourceMutant = { ...(first as SourceMutant), operator: 'branch', to: ')(' }
  const sum = sourceMutants('pay.lean.ts', PAY).find((mutant) => mutant.label === '+ -> -') as SourceMutant
  const [rejected, accepted] = compileMutants(modules, 'Shop.Pay', [broken, sum])
  expect(rejected).toMatchObject({ rejected: expect.stringMatching(/^S\d+: ./) })
  expect(accepted).toHaveProperty('ast')
  expect(snapshot(modules)).toEqual(before)
})

test('a module under node_modules is refused before anything is written, as the link there leads to the source itself', async () => {
  const root = fs.mkdtempSync(path.join(temporary, 'installed-'))
  const files = ['main.lean.ts', 'node_modules/@acme/limits/limits.lean.ts'].map((name) => path.join(root, name))
  fs.mkdirSync(path.dirname(files[1] as string), { recursive: true })
  const modules = files.map((file, k) => {
    fs.writeFileSync(file, LIMITS)
    const result = compileFile(file, { sourceRoot: root, modules: {} })
    if (!result.ok) throw new Error(result.diagnostics.map(formatDiagnostic).join('\n'))
    return { file, module: `Shop.M${k}`, ast: result.module }
  })
  const before = snapshot(modules)
  expect(() => compileMutants(modules, 'Shop.M1')).toThrow(/limits\.lean\.ts is under node_modules/)
  const [mutant] = sourceMutants('limits.lean.ts', LIMITS)
  const changed = { mutant: mutant as SourceMutant, ast: (modules[1] as SourceModule).ast }
  await expect(loadMutant(modules, 'Shop.M1', changed)).rejects.toThrow(/limits\.lean\.ts is under node_modules/)
  expect(snapshot(modules)).toEqual(before)
})

test('an unknown module, or a source that no longer compiles to the given AST, is an error', () => {
  const modules = project()
  expect(() => compileMutants(modules, 'Shop.Gone')).toThrow(/Shop\.Gone/)
  fs.writeFileSync(modules[0]?.file as string, LIMITS.replace('10n', '11n'))
  expect(() => compileMutants(modules, 'Shop.Limits', [])).toThrow(/limits\.lean\.ts/)
  fs.writeFileSync(modules[0]?.file as string, LIMITS.replace('10n', 'gone'))
  expect(() => compileMutants(modules, 'Shop.Limits', [])).toThrow(/limits\.lean\.ts.*S100/s)
})
