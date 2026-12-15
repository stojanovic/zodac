import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import parser from '@typescript-eslint/parser'
import { ESLint } from 'eslint'
import { expect, test } from 'vitest'
import { DIAGNOSTICS, type DiagnosticCode } from '../../frontend/src/diagnostics.ts'
import plugin, { recommended } from '../src/plugin.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const repo = resolve(here, '../../..')
const pluginPath = resolve(here, '../src/plugin.mjs')
const golden = join(repo, 'examples/golden/src/purchase.theorem.ts')

const SAMPLE = [
  "import { other } from './other'",
  '',
  'export function sample(a: bigint, b?: bigint): bigint {',
  '  let c = a',
  '  while (a) {}',
  '  if (a) { throw a }',
  '  c = a',
  '  const d = a == b',
  '  const f = 1',
  '  const g = `text`',
  '  return c',
  '}',
  '',
].join('\n')

const ACCEPTED = [
  "import { divide } from '@zodac/stdlib'",
  '',
  "type Shape = { readonly kind: 'circle'; readonly r: bigint } | { readonly kind: 'square'; readonly s: bigint }",
  '',
  'export function accepted(a: bigint, b: bigint, x: boolean, s: Shape): bigint | null {',
  '  const c = true && x',
  '  const d = a / b',
  "  const k = s.kind === 'circle'",
  '  return c && k ? d : divide(a, b) === null ? null : a',
  '}',
  '',
].join('\n')

function expected(atRule: string, code: DiagnosticCode, construct: string): string {
  const { reason, rewrite } = DIAGNOSTICS[code]
  return `${atRule} ${code} ${construct}: ${reason} Rewrite: ${rewrite}`
}

const EXPECTED = [
  expected('1:1 subset/no-imports', 'S113', "import { other } from './other'"),
  expected('3:35 subset/no-absent', 'S105', 'b?: bigint'),
  expected('4:3 subset/no-let', 'S102', 'let c = a'),
  expected('5:3 subset/no-loops', 'S103', 'while (a) {}'),
  expected('6:12 subset/no-throw', 'S104', 'throw a'),
  expected('7:3 subset/no-assignment', 'S109', 'c = a'),
  expected('8:13 subset/no-loose-equality', 'S107', 'a == b'),
  expected('9:13 subset/no-number', 'S101', '1'),
  expected('10:13 subset/no-string', 'S115', '`text`'),
]

function writeSample(source = SAMPLE): string {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-lint-'))
  const file = join(dir, 'sample.theorem.ts')
  writeFileSync(file, source)
  return file
}

async function eslintReports(file: string): Promise<string[]> {
  const eslint = new ESLint({
    cwd: dirname(file),
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.theorem.ts'],
        languageOptions: { parser },
        plugins: { subset: plugin },
        rules: recommended,
      },
    ],
  })
  const [result] = await eslint.lintFiles([file])
  return (result?.messages ?? []).map((m) => `${m.line}:${m.column} ${m.ruleId} ${m.message}`)
}

type OxlintOutput = {
  readonly diagnostics: readonly {
    readonly message: string
    readonly code: string
    readonly labels: readonly { readonly span: { readonly line: number; readonly column: number } }[]
  }[]
}

function oxlintReports(file: string): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-oxlint-'))
  const config = join(dir, '.oxlintrc.json')
  writeFileSync(config, JSON.stringify({ plugins: [], categories: { correctness: 'off' }, jsPlugins: [pluginPath], rules: recommended }))
  const run = spawnSync(join(repo, 'node_modules/.bin/oxlint'), ['-c', config, '--format', 'json', file], {
    encoding: 'utf8',
  })
  const output = JSON.parse(run.stdout) as OxlintOutput
  return output.diagnostics
    .map((d) => {
      const span = d.labels[0]?.span
      const rule = d.code.replace(/^subset\((.*)\)$/, 'subset/$1')
      return { line: span?.line ?? 0, column: span?.column ?? 0, text: `${rule} ${d.message}` }
    })
    .sort((x, y) => x.line - y.line || x.column - y.column)
    .map((d) => `${d.line}:${d.column} ${d.text}`)
}

test('ESLint reports one diagnostic per rule in the sample', async () => {
  expect(await eslintReports(writeSample())).toEqual(EXPECTED)
})

test('oxlint reports the same diagnostics as ESLint', () => {
  expect(oxlintReports(writeSample())).toEqual(EXPECTED)
})

test('booleans, division, null, string tags and @zodac/stdlib imports give no report in either linter', async () => {
  const file = writeSample(ACCEPTED)
  expect(await eslintReports(file)).toEqual([])
  expect(oxlintReports(file)).toEqual([])
})

test('the golden theorem file gives no report in either linter', async () => {
  expect(await eslintReports(golden)).toEqual([])
  expect(oxlintReports(golden)).toEqual([])
})

test('recommended turns on every rule as an error', () => {
  expect(Object.keys(recommended).sort()).toEqual(
    Object.keys(plugin.rules ?? {})
      .map((id) => `subset/${id}`)
      .sort(),
  )
  expect(new Set(Object.values(recommended))).toEqual(new Set(['error']))
})
