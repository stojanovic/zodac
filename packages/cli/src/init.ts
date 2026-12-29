import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, posix, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { InstallError } from './install.ts'
import { type Release, readRelease } from './release.ts'

/** `assets` is the directory that holds ZODAC.md and claude/. */
export type InitOptions = { readonly dir: string; readonly release: Release; readonly assets: string }

const CONFIG = {
  sourceRoot: '.',
  lean: 'lean',
  modules: [{ file: 'src/total.theorem.ts', module: 'Shop.Total', mustProve: true }],
}

const EXAMPLE = `import { max } from '@zodacjs/stdlib'

/** What is left to pay after a discount, never below zero. */
export function total(price: bigint, discount: bigint): bigint {
  return max(price - discount, 0n)
}
`

const IGNORED_LEAN = ['.lake/', 'Scratch/', '**/*.report.json', '**/*.drt.json', '**/*.properties.json', '**/*.mutation.json']

const ignored = (lean: string): readonly string[] => ['node_modules/', ...IGNORED_LEAN.map((pattern) => posix.join(lean, pattern))]

const NEXT_STEPS = `
Next:
  1. Run these in order. With pnpm, write 'pnpm zodac' in place of 'npm run zodac --'.
       npm run zodac -- compile --config zodac.config.json
       npm run zodac -- verify --config zodac.config.json
       npm run zodac -- drt --config zodac.config.json
     They need Lean: https://lean-lang.org/install/. The first run can take several minutes.
     npm needs the script "zodac": "zodac" in package.json: npm pkg set scripts.zodac=zodac
  2. Add a line to CLAUDE.md or AGENTS.md that names ZODAC.md, so that agents read it.
  3. A person, not an agent, adds the guard to .claude/settings.json as ZODAC.md shows.
`

const requireBlock = ({ lean }: Release): string => `[[require]]
name = "zodac"
git = "${lean.url}"
subDir = "lean"
rev = "${lean.rev}"
`

const EXAMPLE_LIBRARY = `[[lean_lib]]
name = "Shop"
globs = ["Shop.*"]
`

const lakefile = (release: Release): string => `name = "theorems"
defaultTargets = ["Shop"]

${requireBlock(release)}
${EXAMPLE_LIBRARY}`

function print(text: string): void {
  process.stdout.write(text)
}

function printKept(path: string): void {
  print(`kept ${path}, which was already there\n`)
}

/** Whether the file was written: one that is already there is kept. */
async function writeMissing(dir: string, path: string, content: string | Uint8Array): Promise<boolean> {
  const target = join(dir, path)
  await mkdir(dirname(target), { recursive: true })
  try {
    await writeFile(target, content, { flag: 'wx' })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    printKept(path)
    return false
  }
  print(`wrote ${path}\n`)
  return true
}

type Asset = { readonly path: string; readonly content: Uint8Array }

/** ZODAC.md and the files under claude/, each with its path in the project. */
async function readAssets(assets: string): Promise<readonly Asset[]> {
  const claude = join(assets, 'claude')
  const entries = await readdir(claude, { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile()).map((entry) => relative(claude, join(entry.parentPath, entry.name)))
  const sources = [
    { path: 'ZODAC.md', source: join(assets, 'ZODAC.md') },
    ...files.toSorted().map((file) => ({ path: join('.claude', file), source: join(claude, file) })),
  ]
  return Promise.all(sources.map(async ({ path, source }) => ({ path, content: await readFile(source) })))
}

/** The Lean directory the project's config names. A config that cannot be read is for the other commands to report. */
async function leanDirectory(dir: string): Promise<string> {
  try {
    const { lean } = JSON.parse(await readFile(join(dir, 'zodac.config.json'), 'utf8')) as { readonly lean?: unknown }
    return typeof lean === 'string' ? lean : CONFIG.lean
  } catch {
    return CONFIG.lean
  }
}

/** The path of the project's own lakefile, or undefined when this wrote one. */
async function keptLakefile({ dir, release }: InitOptions, lean: string): Promise<string | undefined> {
  const own = join(lean, 'lakefile.lean')
  if (existsSync(join(dir, own))) {
    printKept(own)
    return own
  }
  const path = join(lean, 'lakefile.toml')
  return (await writeMissing(dir, path, lakefile(release))) ? undefined : path
}

async function notIgnored(dir: string, wanted: readonly string[]): Promise<readonly string[]> {
  const lines = (await readFile(join(dir, '.gitignore'), 'utf8')).split('\n').map((line) => line.trim())
  return wanted.filter((line) => !lines.includes(line))
}

/** Writes the files of a Zodac project that `dir` does not have. */
export async function init(options: InitOptions): Promise<number> {
  const { dir, release, assets } = options
  // Read first, so that a broken installation leaves nothing half written.
  const files = await readAssets(assets)
  const wroteConfig = await writeMissing(dir, 'zodac.config.json', JSON.stringify(CONFIG, null, 2) + '\n')
  // Beside an existing config the example would be a theorem file no config lists.
  if (wroteConfig) await writeMissing(dir, 'src/total.theorem.ts', EXAMPLE)
  const lean = await leanDirectory(dir)
  await writeMissing(dir, join(lean, 'lean-toolchain'), `${release.lean.toolchain}\n`)
  const ownLakefile = await keptLakefile(options, lean)
  const wanted = ignored(lean)
  const missing = (await writeMissing(dir, '.gitignore', wanted.join('\n') + '\n')) ? [] : await notIgnored(dir, wanted)
  for (const { path, content } of files) await writeMissing(dir, path, content)
  const toAdd = wroteConfig ? `${requireBlock(release)}\n${EXAMPLE_LIBRARY}` : requireBlock(release)
  if (ownLakefile !== undefined) {
    const what = ownLakefile.endsWith('.lean') ? 'what this part of a lakefile.toml says' : 'this'
    print(`\nAdd ${what} to ${ownLakefile}, unless it is there:\n\n${toAdd}`)
  }
  if (missing.length > 0) print(`\nAdd these lines, which .gitignore does not have:\n\n${missing.join('\n')}\n`)
  print(NEXT_STEPS)
  return 0
}

export async function initHere(): Promise<number> {
  const release = await readRelease()
  if (release === undefined) throw new InstallError('zodac init works only from an installed copy of Zodac')
  return init({ dir: process.cwd(), release, assets: fileURLToPath(new URL('../', import.meta.url)) })
}
