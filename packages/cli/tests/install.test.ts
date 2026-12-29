import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { InstallError, checkInstall } from '../src/install.ts'
import type { Release } from '../src/release.ts'
import { LIBRARY_ROOTS, hashOf, libraryLines } from '../src/sources.ts'
import { leanProject, temporaryDir } from './lean-project.ts'

const installed = vi.hoisted(() => ({ release: undefined as Release | undefined }))
vi.mock('../src/release.ts', () => ({ readRelease: () => Promise.resolve(installed.release) }))

const zodac = resolve(import.meta.dirname, '../../../lean')
const LIBRARIES = Object.keys(LIBRARY_ROOTS)
const LAKE = { timeout: 120_000 }

let release: Release

beforeAll(async () => {
  const libraries = Object.fromEntries(await Promise.all(LIBRARIES.map(async (name) => [name, await libraryLines(zodac, name)] as const)))
  const toolchain = readFileSync(join(zodac, 'lean-toolchain'), 'utf8').trim()
  const lakefile = hashOf(readFileSync(join(zodac, 'lakefile.toml'), 'utf8'))
  release = { version: '1.2.3', lean: { url: 'https://example.com/zodac', rev: 'abc123', toolchain }, packages: {}, libraries, lakefile }
})

afterEach(() => {
  installed.release = undefined
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const project = (): string => join(leanProject('install-'), 'lean')

function addLibrary(lean: string, name: string): void {
  appendFileSync(join(lean, 'lakefile.toml'), `\n[[lean_lib]]\nname = "${name}"\nglobs = ["${name}.*"]\n`)
}

/** A copy of Zodac's Lean package without its built files, which a test can change. */
function copiedPackage(): string {
  const dir = join(temporaryDir('install-package-'), 'zodac')
  for (const name of [...LIBRARIES, ...LIBRARIES.map((each) => `${each}.lean`), 'lakefile.toml', 'lean-toolchain']) {
    if (existsSync(join(zodac, name))) cpSync(join(zodac, name), join(dir, name), { recursive: true })
  }
  return dir
}

/** Makes `lean` a project that depends on the package at `path`, with no manifest yet. */
function dependOn(lean: string, path: string): string {
  mkdirSync(lean, { recursive: true })
  rmSync(join(lean, 'lake-manifest.json'), { force: true })
  writeFileSync(join(lean, 'lakefile.toml'), `name = "fixture"\n\n[[require]]\nname = "zodac"\npath = "${path}"\n`)
  if (!existsSync(join(lean, 'lean-toolchain'))) cpSync(join(zodac, 'lean-toolchain'), join(lean, 'lean-toolchain'))
  return lean
}

async function failure(lean: string, against: Release = release): Promise<string> {
  const error: unknown = await checkInstall(lean, against).then(
    () => 'the check passed',
    (thrown: unknown) => thrown,
  )
  expect(error).toBeInstanceOf(InstallError)
  return (error as InstallError).message
}

const clash = (names: string): string =>
  `this project or one of its dependencies has a Lean library named ${names}, and Lean would use it instead of Zodac's: rename it`

const otherPackage = (dir: string, lean: string): string =>
  `the Lean package at ${dir} is not the one Zodac 1.2.3 was released with: set rev = "abc123" for zodac in the lakefile, then run 'lake update zodac' in ${lean}`

test('a project with the released package passes', LAKE, async () => {
  await expect(checkInstall(project(), release)).resolves.toBeUndefined()
})

test('a project without a manifest passes, and gets one', LAKE, async () => {
  const lean = dependOn(project(), zodac)
  await expect(checkInstall(lean, release)).resolves.toBeUndefined()
  expect(existsSync(join(lean, 'lake-manifest.json'))).toBe(true)
})

test('the order in which a file system lists the sources does not matter', LAKE, async () => {
  const libraries = Object.fromEntries(Object.entries(release.libraries).map(([name, lines]) => [name, lines.toReversed()]))
  await expect(checkInstall(project(), { ...release, libraries })).resolves.toBeUndefined()
})

test('a library with the name of one of Zodac and one file clashes', LAKE, async () => {
  const lean = project()
  mkdirSync(join(lean, 'Codec'))
  writeFileSync(join(lean, 'Codec/Mine.lean'), 'def mine : Nat := 1\n')
  addLibrary(lean, 'Codec')
  expect(await failure(lean)).toBe(clash('Codec'))
})

test('a full copy of a library clashes, and every clash is named', LAKE, async () => {
  const lean = project()
  for (const part of ['Semantics', 'Semantics.lean']) {
    if (existsSync(join(zodac, part))) cpSync(join(zodac, part), join(lean, part), { recursive: true })
  }
  addLibrary(lean, 'Semantics')
  expect(await failure(lean)).toBe(clash('Semantics'))
  mkdirSync(join(lean, 'Ast'))
  writeFileSync(join(lean, 'Ast/Mine.lean'), 'def mine : Nat := 1\n')
  addLibrary(lean, 'Ast')
  expect(await failure(lean)).toBe(clash('Ast, Semantics'))
})

test.each([
  { label: 'with a copy of its source', copy: true },
  { label: 'without a source', copy: false },
])('a library of another name that claims one module of Zodac $label fails', LAKE, async ({ copy }) => {
  const lean = project()
  if (copy) cpSync(join(zodac, 'Semantics/Attr.lean'), join(lean, 'Semantics/Attr.lean'))
  appendFileSync(join(lean, 'lakefile.toml'), '\n[[lean_lib]]\nname = "Mine"\nroots = ["Semantics.Attr"]\n')
  expect(await failure(lean)).toBe(
    "this project or one of its dependencies has a Lean library with the modules Semantics.Attr, and Lean would use them instead of Zodac's: rename them",
  )
})

const zodacEntry = (more: object = {}) => ({ type: 'path', scope: '', name: 'zodac', inherited: false, dir: zodac, configFile: 'lakefile.toml', ...more })
const other = { configFile: join(zodac, 'other.toml') }

test.each([
  { label: 'another build file', packages: [zodacEntry(other)] },
  { label: 'no build file', packages: [zodacEntry({ configFile: undefined })] },
  { label: 'a second entry', packages: [zodacEntry(), zodacEntry(other)] },
  { label: 'a second entry with a quoted name', packages: [zodacEntry(), zodacEntry({ ...other, name: '«zodac»' })] },
])('a manifest with $label for Zodac fails', LAKE, async ({ packages }) => {
  const lean = project()
  // The other file has the libraries too, so only the programs of the package could differ.
  const copy = copiedPackage()
  cpSync(join(copy, 'lakefile.toml'), join(copy, 'other.toml'))
  const moved = packages.map((entry) => ({ ...entry, dir: copy, configFile: entry.configFile?.replace(zodac, copy) }))
  writeFileSync(join(lean, 'lake-manifest.json'), JSON.stringify({ version: '1.3.0', packagesDir: '.lake/packages', packages: moved, name: 'fixture' }))
  expect(await failure(lean)).toBe(
    `${lean}/lake-manifest.json does not load Zodac's Lean package once, from its own lakefile.toml: run 'lake update zodac' in ${lean}`,
  )
})

test('a file that overrides packages fails', LAKE, async () => {
  const lean = project()
  writeFileSync(join(lean, '.lake/package-overrides.json'), JSON.stringify({ version: '1.3.0', packages: [zodacEntry()] }))
  expect(await failure(lean)).toBe(`${lean}/.lake/package-overrides.json can replace Zodac's Lean package: remove it`)
})

test('a clash is found in a project that lies inside the package', LAKE, async () => {
  const dir = copiedPackage()
  const lean = dependOn(join(dir, 'nested'), dir)
  await expect(checkInstall(lean, release)).resolves.toBeUndefined()
  cpSync(join(zodac, 'Codec'), join(lean, 'Codec'), { recursive: true })
  addLibrary(lean, 'Codec')
  expect(await failure(lean)).toBe(clash('Codec'))
})

test('a package with one changed source is not the released one', LAKE, async () => {
  const dir = copiedPackage()
  const lean = dependOn(project(), dir)
  await expect(checkInstall(lean, release)).resolves.toBeUndefined()
  appendFileSync(join(dir, 'Semantics/Core.lean'), '\n-- changed\n')
  expect(await failure(lean)).toBe(otherPackage(dir, lean))
})

test('a package with an extra source is not the released one', LAKE, async () => {
  const dir = copiedPackage()
  const lean = dependOn(project(), dir)
  writeFileSync(join(dir, 'Semantics/Extra.lean'), 'def extra : Nat := 1\n')
  expect(await failure(lean)).toBe(otherPackage(dir, lean))
})

test.each(LIBRARIES)('one changed line of %s in the release fails', LAKE, async (name) => {
  const [first = '', ...rest] = release.libraries[name] ?? []
  const changed = { ...release, libraries: { ...release.libraries, [name]: [`${first}0`, ...rest] } }
  const lean = project()
  expect(await failure(lean, changed)).toBe(otherPackage(zodac, lean))
})

test('a release that does not list a library fails', LAKE, async () => {
  const { Codec: _, ...libraries } = release.libraries
  const lean = project()
  expect(await failure(lean, { ...release, libraries })).toBe(otherPackage(zodac, lean))
})

test('another lakefile of the package fails', LAKE, async () => {
  const lean = project()
  expect(await failure(lean, { ...release, lakefile: hashOf('another') })).toBe(otherPackage(zodac, lean))
})

test('a project that has the sources itself, without a zodac package, fails', LAKE, async () => {
  const dir = copiedPackage()
  expect(await failure(dir)).toBe(otherPackage(dir, dir))
})

test('a lakefile without the [[require]] fails with what Lake says', LAKE, async () => {
  const lean = project()
  rmSync(join(lean, 'lake-manifest.json'))
  writeFileSync(join(lean, 'lakefile.toml'), 'name = "fixture"\n')
  const message = await failure(lean)
  expect(message).toContain(`Lake cannot find Zodac's Lean package from ${lean}: check the [[require]] block in its lakefile\n`)
  expect(message).toContain('error:')
})

test('another toolchain, or none, fails before Lake runs', async () => {
  vi.stubEnv('PATH', temporaryDir('no-lake-'))
  const lean = project()
  const needs = `and Zodac 1.2.3 needs ${release.lean.toolchain}: write that into the file`
  // The file is a link to this repository's own.
  rmSync(join(lean, 'lean-toolchain'))
  expect(await failure(lean)).toBe(`${lean}/lean-toolchain names nothing, ${needs}`)
  writeFileSync(join(lean, 'lean-toolchain'), '\n')
  expect(await failure(lean)).toBe(`${lean}/lean-toolchain names nothing, ${needs}`)
  writeFileSync(join(lean, 'lean-toolchain'), 'leanprover/lean4:v4.0.0\n')
  expect(await failure(lean)).toBe(`${lean}/lean-toolchain names leanprover/lean4:v4.0.0, ${needs}`)
})

test('a directory without a lakefile is not a Lean project', async () => {
  const lean = temporaryDir('install-empty-')
  expect(await failure(lean)).toBe(`there is no Lean project at ${lean}: run 'zodac init', or see ZODAC.md`)
})

test('without a release nothing runs', async () => {
  vi.stubEnv('PATH', temporaryDir('no-lake-'))
  const lean = project()
  await expect(checkInstall(lean)).resolves.toBeUndefined()
  await expect(checkInstall(join(lean, 'missing'))).resolves.toBeUndefined()
  installed.release = release
  await expect(checkInstall(lean)).rejects.toThrow('Lean is not installed')
})

async function runMain(args: readonly string[]) {
  const [argv, exitCode] = [process.argv, process.exitCode]
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  vi.resetModules()
  process.argv = ['node', 'zodac', ...args]
  try {
    await import('../src/main.ts')
    const text = (calls: readonly (readonly unknown[])[]) => calls.map(([chunk]) => String(chunk)).join('')
    return { status: process.exitCode, stderr: text(stderr.mock.calls), stdout: text(stdout.mock.calls) }
  } finally {
    process.argv = argv
    process.exitCode = exitCode
  }
}

test.each([
  ['compile', '--config'],
  ['compile', '--check', '--config'],
  ['verify', '--config'],
  ['drt', '--config'],
  ['test', '--config'],
  ['mutate', '--config'],
  ['property', 'list', '--config'],
  ['compile', 'a.theorem.ts', '--module', 'A', '--lean-project'],
  ['verify', '--module', 'A', '--lean-project'],
  ['drt', 'a.theorem.ts', '--module', 'A', '--lean-project'],
  ['semantics', '--lean-project'],
])('zodac %s %s checks the installation first', { timeout: 30_000 }, async (...args) => {
  installed.release = release
  const dir = temporaryDir('install-main-')
  const lean = join(dir, 'none')
  const config = join(dir, 'zodac.config.json')
  writeFileSync(join(dir, 'a.theorem.ts'), 'export function f(a: bigint): bigint {\n  return a\n}\n')
  writeFileSync(config, JSON.stringify({ sourceRoot: '.', lean: 'none', modules: [{ file: 'a.theorem.ts', module: 'A', mustProve: true }] }))
  const result = await runMain([...args, args.at(-1) === '--config' ? config : lean])
  expect(result).toEqual({ status: 2, stderr: `zodac: there is no Lean project at ${lean}: run 'zodac init', or see ZODAC.md\n`, stdout: '' })
})

test('zodac watch checks the installation once its config is valid', { timeout: 30_000 }, async () => {
  installed.release = release
  const dir = temporaryDir('install-watch-')
  const config = join(dir, 'zodac.config.json')
  writeFileSync(config, '{')
  const running = runMain(['watch', '--config', config])
  await vi.waitFor(() => expect(vi.mocked(process.stdout.write).mock.calls.join('')).toContain('watch: done, 1 errors'), 20_000)
  writeFileSync(join(dir, 'a.theorem.ts'), 'export function f(a: bigint): bigint {\n  return a\n}\n')
  writeFileSync(config, JSON.stringify({ sourceRoot: '.', lean: 'none', modules: [{ file: 'a.theorem.ts', module: 'A', mustProve: true }] }))
  const { status, stderr } = await running
  expect({ status, stderr }).toEqual({
    status: 2,
    stderr: `zodac: there is no Lean project at ${join(dir, 'none')}: run 'zodac init', or see ZODAC.md\n`,
  })
})

test('zodac help does not check the installation', async () => {
  installed.release = release
  vi.stubEnv('PATH', temporaryDir('no-lake-'))
  const { status, stderr, stdout } = await runMain(['help'])
  expect({ status, stderr }).toEqual({ status: 0, stderr: '' })
  expect(stdout).toContain('Node, and node22 when it is on the PATH')
  expect(stdout).not.toContain('both Node binaries')
})
