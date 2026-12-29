#!/usr/bin/env node
// Builds @zodacjs/cli, @zodacjs/stdlib and @zodacjs/lint into .tgz files a project can install. It publishes nothing.
import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { rolldown } from 'rolldown'
import ts from 'typescript'
import { hashOf, LIBRARY_ROOTS, libraryLines, PACKAGES, packageLines } from '../packages/cli/src/sources.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const LEAN = join(ROOT, 'lean')
const LIBRARIES = Object.keys(LIBRARY_ROOTS)

const packageDir = (name) => join(ROOT, 'packages', name)

const readManifest = async (name) => JSON.parse(await readFile(join(packageDir(name), 'package.json'), 'utf8'))

const writeJson = (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`)

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()

async function bundle(input, dir) {
  const build = await rolldown({ input, external: ['typescript', 'fast-check', '@zodacjs/stdlib'], platform: 'node' })
  try {
    await build.write({ dir, format: 'esm', entryFileNames: '[name].js' })
  } finally {
    await build.close()
  }
}

function emitTypes(entries, { rootDir, outDir }) {
  const program = ts.createProgram(entries, {
    declaration: true,
    emitDeclarationOnly: true,
    allowImportingTsExtensions: true,
    strict: true,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.NodeNext,
    rootDir,
    outDir,
  })
  const before = ts.getPreEmitDiagnostics(program)
  const diagnostics = [...before, ...program.emit().diagnostics]
  if (diagnostics.length === 0) return
  const host = { getCanonicalFileName: (file) => file, getCurrentDirectory: () => ROOT, getNewLine: () => '\n' }
  throw new Error(ts.formatDiagnostics(diagnostics, host))
}

async function linesByName(names, linesOf) {
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await linesOf(name)])))
}

async function releaseOf({ version, leanUrl, leanRev }) {
  return {
    version,
    lean: { url: leanUrl, rev: leanRev, toolchain: (await readFile(join(LEAN, 'lean-toolchain'), 'utf8')).trim() },
    packages: await linesByName(PACKAGES, (name) => packageLines(name, join(packageDir(name), 'src'))),
    libraries: await linesByName(LIBRARIES, (name) => libraryLines(LEAN, name)),
    lakefile: hashOf(await readFile(join(LEAN, 'lakefile.toml'), 'utf8')),
  }
}

async function buildStdlib(dir) {
  const src = join(packageDir('stdlib'), 'src')
  const entries = { index: join(src, 'index.ts'), edge: join(src, 'edge.ts') }
  const dist = join(dir, 'dist')
  await bundle(entries, dist)
  emitTypes(Object.values(entries), { rootDir: src, outDir: dist })
  const exported = (name) => ({ types: `./dist/${name}.d.ts`, default: `./dist/${name}.js` })
  // Importing a file does nothing by itself, so a bundler may leave out whatever is not used.
  return { sideEffects: false, exports: { '.': exported('index'), './edge': exported('edge') } }
}

async function buildLint(dir) {
  await cp(join(packageDir('lint'), 'src'), join(dir, 'src'), { recursive: true })
  return { exports: (await readManifest('lint')).exports }
}

async function buildCli(dir, { leanUrl, leanRev }) {
  const dist = join(dir, 'dist')
  await bundle({ main: join(packageDir('cli'), 'src/main.ts'), 'node-runner': join(packageDir('drt'), 'src/node-runner.ts') }, dist)
  const { version } = await readManifest('cli')
  await writeJson(join(dist, 'release.json'), await releaseOf({ version, leanUrl, leanRev }))
  await cp(join(packageDir('cli'), 'ZODAC.md'), join(dir, 'ZODAC.md'))
  for (const path of ['agents', 'commands', 'hooks']) {
    await cp(join(packageDir('governance'), path), join(dir, 'claude', path), { recursive: true })
  }
  const [frontend, drt, stdlib] = await Promise.all(['frontend', 'drt', 'stdlib'].map(readManifest))
  return {
    bin: { zodac: './dist/main.js' },
    dependencies: { typescript: frontend.dependencies.typescript, 'fast-check': drt.dependencies['fast-check'] },
    // A peer, so that a project has one copy of the standard library.
    peerDependencies: { '@zodacjs/stdlib': stdlib.version },
  }
}

const BUILDERS = { cli: buildCli, stdlib: buildStdlib, lint: buildLint }

const REPOSITORY = 'https://github.com/stojanovic/zodac'

async function packOne(name, { out, leanUrl, leanRev, release = false }) {
  const dir = join(out, 'build', name)
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  const own = await BUILDERS[name](dir, { leanUrl, leanRev })
  const { name: fullName, version, description, license, type } = await readManifest(name)
  await writeJson(join(dir, 'package.json'), {
    name: fullName,
    version,
    // npm refuses to publish a private package, so only a release can be published.
    ...(release ? { publishConfig: { access: 'public' } } : { private: true }),
    description,
    license,
    keywords: ['typescript', 'lean', 'formal-verification', 'proof', 'property-testing'],
    homepage: `${REPOSITORY}#readme`,
    repository: { type: 'git', url: `git+${REPOSITORY}.git`, directory: `packages/${name}` },
    bugs: `${REPOSITORY}/issues`,
    type,
    ...own,
    engines: { node: '>=22.18' },
  })
  await cp(join(ROOT, 'LICENSE'), join(dir, 'LICENSE'))
  await cp(join(packageDir(name), 'README.md'), join(dir, 'README.md'))
  execFileSync('pnpm', ['pack', '--pack-destination', out], { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] })
  return join(out, `zodacjs-${name}-${version}.tgz`)
}

/** The paths of the three .tgz files: cli, stdlib, lint. */
export async function pack({ out, ...options }) {
  const paths = []
  for (const name of Object.keys(BUILDERS)) paths.push(await packOne(name, { out: resolve(out), ...options }))
  return paths
}

/** Why the checkout cannot be released, or undefined. A project downloads the commit, so it has to be on GitHub. */
export function releaseProblem(root) {
  if (git(root, ['status', '--porcelain']) !== '') return 'There are changes that are not committed.'
  const pushed = git(root, ['branch', '--remotes', '--contains', 'HEAD', '--list', 'origin/main'])
  return pushed === '' ? 'The commit is not on origin/main. Push it first.' : undefined
}

/** The library first, as the CLI needs it. From the repository's root, so that they also work outside a container that built them. */
export const publishCommands = ([cli, stdlib, lint]) => [stdlib, cli, lint].map((path) => `  npm publish ./${relative(ROOT, path)}`).join('\n')

/** The Lean files a release describes that differ from the commit it pins, one per line. */
export function leanChanges(root, leanRev) {
  const names = ['lakefile.toml', 'lean-toolchain', ...LIBRARIES.flatMap((name) => [name, `${name}.lean`])]
  const files = names.map((name) => `lean/${name}`)
  const changed = git(root, ['diff', '--name-only', leanRev, '--', ...files])
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '--', ...files])
  return [changed, untracked].filter((lines) => lines !== '').join('\n')
}

export function parseOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      out: { type: 'string', default: join(ROOT, 'dist/packages') },
      'lean-url': { type: 'string', default: 'https://github.com/stojanovic/zodac.git' },
      'lean-rev': { type: 'string' },
      release: { type: 'boolean', default: false },
    },
  })
  const leanRev = values['lean-rev'] ?? git(ROOT, ['rev-parse', 'HEAD'])
  // Lake refuses a short one.
  if (!/^[0-9a-f]{40}$/i.test(leanRev)) throw new Error(`invalid --lean-rev '${leanRev}': use the full commit, 40 hex digits`)
  return { out: values.out, leanUrl: values['lean-url'], leanRev, release: values.release }
}

async function main(argv) {
  const options = parseOptions(argv)
  const changes = leanChanges(ROOT, options.leanRev)
  if (changes !== '') {
    console.error(`These Lean files are not as in ${options.leanRev}, which the packages would pin. Commit them, or check that commit out:\n${changes}`)
    process.exit(1)
  }
  const problem = options.release ? releaseProblem(ROOT) : undefined
  if (problem !== undefined) {
    console.error(problem)
    process.exit(1)
  }
  const paths = await pack(options)
  for (const path of paths) console.log(path)
  if (options.release) console.log(`\nNothing is published yet. To publish, run this in the root of the repository:\n\n${publishCommands(paths)}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
