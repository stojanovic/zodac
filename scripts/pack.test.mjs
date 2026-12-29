import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { rolldown } from 'rolldown'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { LIBRARY_ROOTS, PACKAGES } from '../packages/cli/src/sources.ts'
import { leanChanges, pack, parseOptions, publishCommands, releaseProblem } from './pack.mjs'

const root = resolve(import.meta.dirname, '..')
const LEAN_URL = 'https://example.com/invented.git'
const LEAN_REV = '0123456789abcdef0123456789abcdef01234567'

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))
const { version: VERSION } = await readJson(join(root, 'packages/cli/package.json'))

let temporary
let out
let tarballs

beforeAll(async () => {
  temporary = await mkdtemp(join(tmpdir(), 'zodac-pack-'))
  out = join(temporary, 'out')
  const [cli, stdlib, lint] = await pack({ out, leanUrl: LEAN_URL, leanRev: LEAN_REV })
  tarballs = { cli, stdlib, lint }
}, 120_000)

afterAll(() => rm(temporary, { recursive: true, force: true }))

const filesOf = (name) =>
  execFileSync('tar', ['-tf', tarballs[name]], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((path) => path.replace(/^package\//, ''))

const packedFile = (name, file) => execFileSync('tar', ['-xOf', tarballs[name], `package/${file}`], { encoding: 'utf8' })

const entriesUnder = (name, dir) => {
  const inside = filesOf(name).filter((path) => path.startsWith(dir))
  return [...new Set(inside.map((path) => path.slice(dir.length).split('/')[0]))].toSorted()
}

test('pack returns the three tarballs', () => {
  expect(tarballs).toEqual({
    cli: join(out, `zodacjs-cli-${VERSION}.tgz`),
    stdlib: join(out, `zodacjs-stdlib-${VERSION}.tgz`),
    lint: join(out, `zodacjs-lint-${VERSION}.tgz`),
  })
})

test('each tarball has exactly its layout', () => {
  expect(entriesUnder('cli', '')).toEqual(['LICENSE', 'README.md', 'ZODAC.md', 'claude', 'dist', 'package.json'])
  expect(entriesUnder('cli', 'claude/')).toEqual(['agents', 'commands', 'hooks'])
  expect(entriesUnder('cli', 'dist/')).toEqual(expect.arrayContaining(['main.js', 'node-runner.js', 'release.json']))
  expect(entriesUnder('stdlib', '')).toEqual(['LICENSE', 'README.md', 'dist', 'package.json'])
  expect(entriesUnder('stdlib', 'dist/')).toEqual(expect.arrayContaining(['index.d.ts', 'index.js', 'calendar.theorem.d.ts', 'edge.d.ts', 'edge.js']))
  expect(entriesUnder('lint', '')).toEqual(['LICENSE', 'README.md', 'package.json', 'src'])
})

test.each(['cli', 'stdlib'])('%s has no TypeScript source', (name) => {
  expect(filesOf(name).filter((path) => path.endsWith('.ts') && !path.endsWith('.d.ts'))).toEqual([])
})

test.each(['cli', 'stdlib', 'lint'])('the manifest of %s is private and has no workspace version', async (name) => {
  const text = packedFile(name, 'package.json')
  const { version, description, license, type } = await readJson(join(root, 'packages', name, 'package.json'))
  expect(text).not.toContain('workspace:')
  expect(JSON.parse(text)).toMatchObject({
    name: `@zodacjs/${name}`,
    version,
    description,
    license,
    type,
    private: true,
    engines: { node: '>=22.18' },
  })
})

test('the three packages have one version, and only a release can be published', async () => {
  const versions = await Promise.all(['cli', 'stdlib', 'lint'].map((name) => readJson(join(root, 'packages', name, 'package.json'))))
  expect(new Set(versions.map(({ version }) => version))).toEqual(new Set([VERSION]))
  const released = join(temporary, 'released')
  for (const tarball of await pack({ out: released, leanUrl: LEAN_URL, leanRev: LEAN_REV, release: true })) {
    const manifest = JSON.parse(execFileSync('tar', ['-xOf', tarball, 'package/package.json'], { encoding: 'utf8' }))
    expect(manifest).not.toHaveProperty('private')
    expect(manifest.publishConfig).toEqual({ access: 'public' })
  }
}, 120_000)

test('the commands to publish start with the library, and name files from the root of the repository', () => {
  const paths = ['cli', 'stdlib', 'lint'].map((name) => join(root, `dist/packages/${name}.tgz`))
  const [stdlib, cli, lint] = ['stdlib', 'cli', 'lint'].map((name) => `  npm publish ./dist/packages/${name}.tgz`)
  expect(publishCommands(paths)).toBe([stdlib, cli, lint].join('\n'))
})

test('a release needs a commit without changes that is on origin/main', async () => {
  const dir = join(temporary, 'repository')
  await mkdir(dir)
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir })
  git('init', '--quiet', '-b', 'main')
  await writeFile(join(dir, 'a'), '1')
  expect(releaseProblem(dir)).toContain('not committed')
  git('add', '--all')
  git('commit', '--quiet', '-m', 'a')
  expect(releaseProblem(dir)).toContain('not on origin/main')
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  expect(releaseProblem(dir)).toBeUndefined()
})

test('the manifests name the entry points and the exact dependencies', async () => {
  const frontend = await readJson(join(root, 'packages/frontend/package.json'))
  const drt = await readJson(join(root, 'packages/drt/package.json'))
  const stdlib = JSON.parse(packedFile('stdlib', 'package.json'))
  expect(JSON.parse(packedFile('cli', 'package.json'))).toMatchObject({
    bin: { zodac: './dist/main.js' },
    dependencies: { typescript: frontend.dependencies.typescript, 'fast-check': drt.dependencies['fast-check'] },
    peerDependencies: { '@zodacjs/stdlib': stdlib.version },
  })
  expect(stdlib.exports).toEqual({
    '.': { types: './dist/index.d.ts', default: './dist/index.js' },
    './edge': { types: './dist/edge.d.ts', default: './dist/edge.js' },
  })
  expect(JSON.parse(packedFile('lint', 'package.json')).exports).toEqual({ '.': './src/plugin.mjs' })
})

test('a bundler leaves out what a project does not use of the library', async () => {
  const dir = join(temporary, 'shaken')
  await mkdir(join(dir, 'node_modules/@zodacjs'), { recursive: true })
  await symlink(join(out, 'build/stdlib'), join(dir, 'node_modules/@zodacjs/stdlib'))
  const bundled = async (code) => {
    const input = join(dir, 'app.js')
    await writeFile(input, code)
    const build = await rolldown({ input })
    try {
      const { output } = await build.generate({ format: 'esm' })
      return output[0].code
    } finally {
      await build.close()
    }
  }
  expect(await bundled("import '@zodacjs/stdlib'\nimport '@zodacjs/stdlib/edge'\n")).not.toContain('function')
  const one = await bundled("import { max } from '@zodacjs/stdlib'\nconsole.log(max(1n, 2n))\n")
  expect(one.match(/function \w+/g)).toEqual(['function max'])
})

test('release.json records the Lean source and every package and library', async () => {
  const release = JSON.parse(packedFile('cli', 'dist/release.json'))
  const toolchain = (await readFile(join(root, 'lean/lean-toolchain'), 'utf8')).trim()
  expect(release.version).toBe(VERSION)
  expect(release.lean).toEqual({ url: LEAN_URL, rev: LEAN_REV, toolchain })
  expect(Object.keys(release.packages).toSorted()).toEqual([...PACKAGES].toSorted())
  expect(Object.keys(release.libraries).toSorted()).toEqual(Object.keys(LIBRARY_ROOTS).toSorted())
  expect(Object.keys(release.libraries)).toHaveLength(9)
  for (const lines of [...Object.values(release.packages), ...Object.values(release.libraries)]) expect(lines).not.toEqual([])
  expect(release.lakefile).toMatch(/^[0-9a-f]{32}$/)
})

test('the container in the install guide has the Lean version of the release', async () => {
  const toolchain = (await readFile(join(root, 'lean/lean-toolchain'), 'utf8')).trim()
  expect(await readFile(join(root, 'docs/installing.md'), 'utf8')).toContain(`--default-toolchain ${toolchain} `)
})

test('the built command prints the same usage as the source', async () => {
  const modules = join(temporary, 'node_modules')
  await mkdir(join(modules, '@zodacjs'), { recursive: true })
  await symlink(join(root, 'packages/frontend/node_modules/typescript'), join(modules, 'typescript'))
  await symlink(join(root, 'packages/drt/node_modules/fast-check'), join(modules, 'fast-check'))
  await symlink(join(out, 'build/stdlib'), join(modules, '@zodacjs/stdlib'))
  const help = (main) => execFileSync('node', [main, 'help'], { encoding: 'utf8' })
  const printed = help(join(out, 'build/cli/dist/main.js'))
  expect(printed).toContain('zodac compile')
  expect(printed).toBe(help(join(root, 'packages/cli/src/main.ts')))
}, 30_000)

test('parseOptions reads every option', () => {
  expect(parseOptions(['--out', '/tmp/packed', '--lean-url', LEAN_URL, '--lean-rev', LEAN_REV, '--release'])).toEqual({
    out: '/tmp/packed',
    leanUrl: LEAN_URL,
    leanRev: LEAN_REV,
    release: true,
  })
})

test('parseOptions defaults to dist/packages and the current commit', () => {
  expect(parseOptions([])).toEqual({
    out: join(root, 'dist/packages'),
    leanUrl: 'https://github.com/stojanovic/zodac.git',
    leanRev: expect.stringMatching(/^[0-9a-f]{40}$/),
    release: false,
  })
})

test('parseOptions refuses a short --lean-rev', () => {
  expect(() => parseOptions(['--lean-rev', LEAN_REV.slice(0, 7)])).toThrow('--lean-rev')
})

test('leanChanges names what differs from the commit in a library and ignores other files', async () => {
  const repo = join(temporary, 'repo')
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
  const commit = () => {
    git('add', '--all')
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'lean')
    return git('rev-parse', 'HEAD')
  }
  await mkdir(join(repo, 'lean/Generated'), { recursive: true })
  git('init', '--quiet')
  await writeFile(join(repo, 'lean/Codec.lean'), '')
  const first = commit()
  await writeFile(join(repo, 'lean/Generated/Other.lean'), '')
  expect(leanChanges(repo, first)).toBe('')
  await writeFile(join(repo, 'lean/Ast.lean'), '')
  expect(leanChanges(repo, first)).toBe('lean/Ast.lean')
  await writeFile(join(repo, 'lean/Codec.lean'), 'changed')
  const second = commit()
  expect(leanChanges(repo, second)).toBe('')
  expect(leanChanges(repo, first)).toBe('lean/Ast.lean\nlean/Codec.lean')
})
