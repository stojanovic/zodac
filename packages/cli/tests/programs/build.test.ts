import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { beforeAll, expect, onTestFinished, test, vi } from 'vitest'
import type { Config } from '../../src/config.ts'
import { compileModules, renderModules } from '../../src/generate.ts'
import { type BuildOptions, buildPrograms, type Source } from '../../src/programs/build.ts'
import { CheckError } from '../../src/statements.ts'
import { temporaryDir } from '../lean-project.ts'

const timeout = 600_000

const lean = resolve(import.meta.dirname, '../../../../lean')

const PROGRAMS = {
  Larger: `export function larger(a: bigint, b: bigint): bigint {
  if (a > b) return a
  return b
}
`,
  Filtered: `type Line = { readonly price: bigint; readonly paid: boolean }
export function sumOf<T>(items: readonly T[], amount: (item: T) => bigint): bigint {
  let total = 0n
  for (const item of items) total = total + amount(item)
  return total
}
export function unpaid(lines: readonly Line[]): bigint {
  return sumOf(
    lines.filter((line) => !line.paid),
    (line) => line.price,
  )
}
export function due(lines: readonly Line[]): bigint {
  return unpaid(lines) + 1n
}
export function next(a: bigint): bigint {
  return a + 1n
}
`,
  Broken: `export function twice(a: bigint): bigint {
  return a * 2n
}
`,
  Unreadable: `export function less(a: bigint): bigint {
  return a - 1n
}
`,
}

type Name = keyof typeof PROGRAMS

const rendered = new Map<string, Source>()

beforeAll(async () => {
  const dir = temporaryDir('zodac-programs-')
  const names = Object.keys(PROGRAMS) as Name[]
  const modules = names.map((name) => ({ file: join(dir, `${name}.theorem.ts`), module: `Programs.${name}`, mustProve: false }))
  for (const [i, name] of names.entries()) writeFileSync(modules[i]?.file ?? '', PROGRAMS[name])
  const config: Config = { dir, sourceRoot: dir, lean, modules, properties: [] }
  const compiled = await compileModules(config)
  expect(compiled.diagnostics).toEqual([])
  for (const { entry, ast, files } of await renderModules(config, compiled.modules)) {
    const [, definitions, equivalence] = files
    rendered.set(entry.module, { module: entry.module, ast, definitions: definitions?.text ?? '', equivalence: equivalence?.text ?? '' })
  }
}, timeout)

function source(name: Name): Source {
  const found = rendered.get(`Programs.${name}`)
  if (found === undefined) throw new Error(`${name} was not rendered`)
  return found
}

function options(changed: Partial<BuildOptions> = {}): BuildOptions {
  return { lean, dir: temporaryDir('zodac-build-'), workers: 4, timeLimitMs: 300_000, ...changed }
}

const proven = (name: string) => ({ name, status: 'proven', blockedBy: [] })

test('each of four programs gets its own result', { timeout }, async () => {
  const broken = source('Broken')
  const unreadable = source('Unreadable')
  const results = await buildPrograms(
    [
      { ...broken, definitions: `${broken.definitions}def broken : Int := missing_value\n` },
      source('Filtered'),
      { ...unreadable, equivalence: `${unreadable.equivalence}\n) not Lean\n` },
      source('Larger'),
    ],
    options({ workers: 2 }),
  )
  expect(results).toHaveLength(4)
  expect(results[0]).toEqual({ kind: 'unbuilt', error: expect.stringMatching(/^Programs\/Broken\.lean:\d+: .*missing_value/) as string })
  expect(results[1]).toMatchObject({ kind: 'judged' })
  const functions = results[1]?.kind === 'judged' ? results[1].functions : []
  expect(functions.filter((f) => ['sumOf', 'unpaid', 'due', 'next'].includes(f.name))).toEqual([
    proven('sumOf'),
    { name: 'unpaid', status: 'unproven', rejected: expect.stringMatching(/\(Programs\/Filtered\/Equiv\.lean:\d+\)$/) as string, blockedBy: [] },
    { name: 'due', status: 'unproven', blockedBy: ['unpaid'] },
    proven('next'),
  ])
  expect(results[2]).toEqual({ kind: 'unbuilt', error: expect.stringMatching(/^Programs\/Unreadable\/Equiv\.lean:\d+: /) as string })
  expect(results[3]).toEqual({ kind: 'judged', functions: [proven('larger')] })
})

test('swapped branches of an if leave the function unproven', { timeout }, async () => {
  const larger = source('Larger')
  const definitions = larger.definitions.replace(/\bthen(\s+)(\S+)(\s+)else(\s+)(\S+)/, 'then$1$5$3else$4$2')
  expect(definitions).not.toBe(larger.definitions)
  const [result] = await buildPrograms([{ ...larger, definitions }], options())
  expect(result).toMatchObject({ kind: 'judged', functions: [{ name: 'larger', status: 'unproven' }] })
})

test('a wrong theorem is refused also when its proof is rejected', { timeout }, async () => {
  const less = source('Unreadable')
  const equivalence = less.equivalence.replaceAll('(less a)', 'a')
  expect(equivalence).not.toBe(less.equivalence)
  const [result] = await buildPrograms([{ ...less, equivalence }], options())
  const refused = expect.stringContaining('statement differs') as string
  expect(result).toMatchObject({ kind: 'judged', functions: [{ name: 'less', status: 'unproven', rejected: expect.any(String) as string, refused }] })
})

test('definitions that pass the time limit give a timeout', { timeout }, async () => {
  expect(await buildPrograms([source('Larger')], options({ timeLimitMs: 1 }))).toEqual([{ kind: 'timeout', stage: 'definitions' }])
})

test('a proof that passes the time limit gives a timeout', { timeout }, async () => {
  const larger = source('Larger')
  const equivalence = larger.equivalence.replace(/^(theorem larger__[^]*? := by\n)/m, '$1  run_tac IO.sleep 500000\n')
  expect(equivalence).not.toBe(larger.equivalence)
  const results = await buildPrograms([{ ...larger, equivalence }], options({ timeLimitMs: 30_000 }))
  expect(results).toEqual([{ kind: 'timeout', stage: 'proofs' }])
})

/** A Lean project whose programs are shell scripts, first on the PATH until the test ends. */
function scripted(scripts: { readonly lean?: string; readonly checker?: string }): BuildOptions {
  const project = temporaryDir('zodac-scripted-')
  const bin = join(project, '.lake/build/bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(project, 'lean-toolchain'), '')
  const write = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  write('lake', 'exit 0')
  write('check-statements', scripts.checker ?? 'exit 2')
  if (scripts.lean !== undefined) write('lean', scripts.lean)
  vi.stubEnv('PATH', scripts.lean === undefined ? bin : [bin, process.env.PATH].join(delimiter))
  onTestFinished(() => void vi.unstubAllEnvs())
  return options({ lean: project })
}

const verdict = (status: string) => `echo '${JSON.stringify({ module: 'Programs.Larger', functions: [{ name: 'larger', status, reasons: [] }] })}'`

test('a missing lean throws', { timeout }, async () => {
  await expect(buildPrograms([source('Larger')], scripted({}))).rejects.toThrow(/lean/)
})

test.each([
  { label: 'stops with an error', checker: 'echo no olean >&2; exit 2' },
  { label: 'prints nothing', checker: 'exit 0' },
  { label: 'says proven and exits with 1', checker: `${verdict('proven')}; exit 1` },
  { label: 'is killed before the time limit', checker: 'kill -9 $$' },
])('a checker that $label throws, and no function is judged', { timeout }, async ({ checker }) => {
  await expect(buildPrograms([source('Larger')], scripted({ lean: 'exit 0', checker }))).rejects.toThrow(CheckError)
})

test('only the word proven of the checker makes a function proven', { timeout }, async () => {
  const judge = (status: string, code: number) => buildPrograms([source('Larger')], scripted({ lean: 'exit 0', checker: `${verdict(status)}; exit ${code}` }))
  expect(await judge('proven', 0)).toEqual([{ kind: 'judged', functions: [proven('larger')] }])
  expect(await judge('not-checked', 1)).toEqual([
    { kind: 'judged', functions: [{ name: 'larger', status: 'unproven', refused: 'the checker says not-checked and gives no reason', blockedBy: [] }] },
  ])
})

test('the reason the checker gives for refusing a proof Lean accepts is kept', { timeout }, async () => {
  const reason = 'the statement differs from the AST'
  const answer = JSON.stringify({ module: 'Programs.Larger', functions: [{ name: 'larger', status: 'rejected', reasons: [reason] }] })
  const results = await buildPrograms([source('Larger')], scripted({ lean: 'exit 0', checker: `echo '${answer}'; exit 1` }))
  expect(results).toEqual([{ kind: 'judged', functions: [{ name: 'larger', status: 'unproven', refused: reason, blockedBy: [] }] }])
})

test('a checker that passes the time limit gives a timeout', { timeout }, async () => {
  const slow = { ...scripted({ lean: 'exit 0', checker: 'exec sleep 300' }), timeLimitMs: 3000 }
  expect(await buildPrograms([source('Larger')], slow)).toEqual([{ kind: 'timeout', stage: 'check' }])
})

test('a lean that crashes before the time limit is no timeout', { timeout }, async () => {
  const [result] = await buildPrograms([source('Larger')], scripted({ lean: 'echo Stack overflow >&2; kill -9 $$' }))
  expect(result).toEqual({ kind: 'unbuilt', error: expect.stringContaining('Stack overflow') as string })
})

test('two programs of one name are refused, as one would overwrite the other', async () => {
  await expect(buildPrograms([source('Larger'), source('Larger')], options())).rejects.toThrow('Programs.Larger')
})

test.each([{ workers: 0 }, { workers: 1.5 }, { timeLimitMs: 0 }])('%o is refused', async (changed) => {
  await expect(buildPrograms([source('Larger')], options(changed))).rejects.toThrow('whole number above 0')
})

test('no programs give no results', { timeout }, async () => {
  expect(await buildPrograms([], options())).toEqual([])
})
