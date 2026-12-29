import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, expect, test } from 'vitest'

const here = import.meta.dirname
const repo = resolve(here, '../../..')
const readme = readFileSync(join(here, '../README.md'), 'utf8')

// A project that installed the plugin and holds the files the README shows, under the names it gives them.
const project = mkdtempSync(join(tmpdir(), 'zodac-lint-readme-'))
afterAll(() => rmSync(project, { recursive: true, force: true }))
mkdirSync(join(project, 'node_modules/@zodacjs'), { recursive: true })
mkdirSync(join(project, 'node_modules/@typescript-eslint'))
symlinkSync(resolve(here, '..'), join(project, 'node_modules/@zodacjs/lint'))
symlinkSync(resolve(here, '../node_modules/@typescript-eslint/parser'), join(project, 'node_modules/@typescript-eslint/parser'))
writeFileSync(join(project, 'package.json'), '{ "type": "module" }')
for (const [, name = '', text = ''] of readme.matchAll(/^```\w+ (\S+)\n([\s\S]*?)^```$/gm)) writeFileSync(join(project, name), text)
writeFileSync(join(project, 'other.ts'), 'export const one = 1 == 1\n')

test.each([
  { linter: 'ESLint', bin: join(here, '../node_modules/.bin/eslint') },
  { linter: 'oxlint', bin: join(repo, 'node_modules/.bin/oxlint') },
])('the $linter config in the README reports the check file and leaves other files alone', ({ bin }) => {
  // By name, as oxlint would otherwise follow the link into this repository's own dependencies.
  const run = spawnSync(bin, ['check.theorem.ts', 'other.ts'], { cwd: project, encoding: 'utf8' })
  const output = run.stdout + run.stderr
  expect(run.status, output).toBe(1)
  expect(new Set(output.match(/\bS\d{3}\b/g)), output).toEqual(new Set(['S101', 'S107']))
  expect(output).toContain('check.theorem.ts')
  expect(output).not.toMatch(/subset.*other\.ts/)
})
