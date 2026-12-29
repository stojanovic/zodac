import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { parseConfig } from '../src/config.ts'
import { init, initHere } from '../src/init.ts'
import type { Release } from '../src/release.ts'
import { temporaryDir } from './lean-project.ts'

const release: Release = {
  version: '1.2.3',
  lean: { url: 'https://example.com/zodac', rev: 'abc123', toolchain: 'leanprover/lean4:v4.99.0' },
  packages: {},
  libraries: {},
  lakefile: '',
}

const ASSETS = {
  'ZODAC.md': '# Working with Zodac\n',
  'claude/agents/property-writer.md': 'writer\n',
  'claude/commands/property.md': 'property\n',
  'claude/hooks/property-guard.mjs': 'guard\n',
}

const REQUIRE = `[[require]]
name = "zodac"
git = "https://example.com/zodac"
subDir = "lean"
rev = "abc123"
`

const LAKEFILE = `name = "theorems"
defaultTargets = ["Shop"]

${REQUIRE}
[[lean_lib]]
name = "Shop"
globs = ["Shop.*"]
`

const EXAMPLE = `import { max } from '@zodacjs/stdlib'

/** What is left to pay after a discount, never below zero. */
export function total(price: bigint, discount: bigint): bigint {
  return max(price - discount, 0n)
}
`

const IGNORED = `node_modules/
lean/.lake/
lean/Scratch/
lean/**/*.report.json
lean/**/*.drt.json
lean/**/*.properties.json
lean/**/*.mutation.json
`

const WRITTEN = [
  'zodac.config.json',
  'src/total.theorem.ts',
  'lean/lean-toolchain',
  'lean/lakefile.toml',
  '.gitignore',
  'ZODAC.md',
  '.claude/agents/property-writer.md',
  '.claude/commands/property.md',
  '.claude/hooks/property-guard.mjs',
]

afterEach(() => {
  vi.restoreAllMocks()
})

function directory(files: Readonly<Record<string, string>>): string {
  const dir = temporaryDir('init-')
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return dir
}

function filesOf(dir: string): Record<string, string> {
  const entries = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  const paths = entries.map((entry) => join(entry.parentPath, entry.name))
  return Object.fromEntries(paths.map((path) => [path.slice(dir.length + 1), readFileSync(path, 'utf8')]))
}

async function runInit(dir: string): Promise<string> {
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  try {
    expect(await init({ dir, release, assets: directory(ASSETS) })).toBe(0)
    return stdout.mock.calls.map(([chunk]) => String(chunk)).join('')
  } finally {
    stdout.mockRestore()
  }
}

test('an empty directory gets every file', async () => {
  const dir = directory({})
  const output = await runInit(dir)
  const { 'zodac.config.json': config = '', ...others } = filesOf(dir)
  expect(others).toEqual({
    'src/total.theorem.ts': EXAMPLE,
    'lean/lean-toolchain': 'leanprover/lean4:v4.99.0\n',
    'lean/lakefile.toml': LAKEFILE,
    '.gitignore': IGNORED,
    'ZODAC.md': '# Working with Zodac\n',
    '.claude/agents/property-writer.md': 'writer\n',
    '.claude/commands/property.md': 'property\n',
    '.claude/hooks/property-guard.mjs': 'guard\n',
  })
  const json: unknown = JSON.parse(config)
  expect(config).toBe(JSON.stringify(json, null, 2) + '\n')
  expect(parseConfig(json, dir)).toEqual({
    dir,
    sourceRoot: dir,
    lean: join(dir, 'lean'),
    modules: [{ file: join(dir, 'src/total.theorem.ts'), module: 'Shop.Total', mustProve: true }],
    properties: [],
  })
  expect(output.startsWith(WRITTEN.map((path) => `wrote ${path}\n`).join(''))).toBe(true)
  expect(output).not.toContain('[[require]]')
  for (const command of ['compile', 'verify', 'drt']) expect(output).toContain(`npm run zodac -- ${command} --config zodac.config.json\n`)
  for (const name of ['CLAUDE.md', 'AGENTS.md', '.claude/settings.json']) expect(output).toContain(name)
})

test('a second run writes nothing and keeps an edited file', async () => {
  const dir = directory({})
  await runInit(dir)
  writeFileSync(join(dir, 'src/total.theorem.ts'), 'edited\n')
  writeFileSync(join(dir, 'ZODAC.md'), 'edited\n')
  const before = filesOf(dir)
  const output = await runInit(dir)
  expect(filesOf(dir)).toEqual(before)
  expect(output).not.toContain('wrote ')
  expect(output).toContain('kept ZODAC.md, which was already there\n')
  expect(output).not.toContain('which .gitignore does not have')
})

test('a project keeps its own files and is told what to add', async () => {
  const own = {
    'zodac.config.json': '{}\n',
    'lean/lakefile.toml': 'name = "mine"\n',
    '.gitignore': 'dist/\r\nnode_modules/\r\nlean/.lake/',
    '.claude/agents/property-writer.md': 'mine\n',
  }
  const dir = directory(own)
  const output = await runInit(dir)
  const files = filesOf(dir)
  expect(files).toMatchObject(own)
  expect(Object.keys(files).toSorted()).toEqual(WRITTEN.filter((path) => path !== 'src/total.theorem.ts').toSorted())
  for (const path of Object.keys(own)) expect(output).toContain(`kept ${path}, which was already there\n`)
  expect(output).toContain(`\n${REQUIRE}`)
  expect(output).toContain(`\n${IGNORED.split('\n').slice(2).join('\n')}`)
  expect(output).not.toContain('\nnode_modules/\n')
  expect(output).not.toContain('total.theorem.ts')
  expect(output).not.toContain('[[lean_lib]]')
})

test('a project with its own lakefile and no config is told to add the library of the example', async () => {
  const output = await runInit(directory({ 'lean/lakefile.toml': 'name = "mine"\n' }))
  expect(output).toContain('wrote src/total.theorem.ts\n')
  expect(output).toContain(`\n${REQUIRE}\n[[lean_lib]]\nname = "Shop"\nglobs = ["Shop.*"]\n`)
})

test('a second run uses the Lean directory the kept config names', async () => {
  const dir = directory({ 'zodac.config.json': '{ "lean": "proofs" }\n' })
  const output = await runInit(dir)
  const files = filesOf(dir)
  expect(Object.keys(files).filter((path) => path.startsWith('lean/'))).toEqual([])
  expect(files['proofs/lakefile.toml']).toBe(LAKEFILE)
  expect(files['proofs/lean-toolchain']).toBe('leanprover/lean4:v4.99.0\n')
  expect(files['.gitignore']).toBe(
    IGNORED.replaceAll('lean/.lake', 'proofs/.lake').replaceAll('lean/Scratch', 'proofs/Scratch').replaceAll('lean/**', 'proofs/**'),
  )
  expect(output).not.toContain('lean/lakefile')
})

test('a project with a lakefile.lean gets no lakefile.toml', async () => {
  const dir = directory({ 'lean/lakefile.lean': 'package mine\n' })
  const output = await runInit(dir)
  expect(
    Object.keys(filesOf(dir))
      .filter((path) => path.startsWith('lean/'))
      .toSorted(),
  ).toEqual(['lean/lakefile.lean', 'lean/lean-toolchain'])
  expect(output).toContain('kept lean/lakefile.lean, which was already there\n')
  expect(output).toContain(`\n${REQUIRE}`)
})

test('a link is kept, and nothing is written through it', async () => {
  const dir = directory({})
  const target = join(temporaryDir('init-target-'), 'missing.md')
  symlinkSync(target, join(dir, 'ZODAC.md'))
  expect(await runInit(dir)).toContain('kept ZODAC.md, which was already there\n')
  expect(readdirSync(dirname(target))).toEqual([])
})

test('from source there is no release to install', async () => {
  await expect(initHere()).rejects.toThrow('zodac init works only from an installed copy of Zodac')
})
