import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { toolProject } from '@zodacjs/properties/lean-project'
import { readIfExists } from './generate.ts'
import { lastLines, modulePath, runLake } from './lake.ts'
import { type Release, readRelease } from './release.ts'
import { LIBRARY_ROOTS, hashOf, libraryLines } from './sources.ts'

export class InstallError extends Error {}

const LIBRARIES = Object.entries(LIBRARY_ROOTS)

function realPath(path: string): string | undefined {
  try {
    return realpathSync(path)
  } catch {
    return undefined
  }
}

/** The source file Lake takes each module from, or what Lake says when it cannot tell. */
async function querySources(lean: string, modules: readonly string[]): Promise<{ readonly paths?: readonly string[]; readonly stderr: string }> {
  const { code, stdout, stderr } = await runLake(lean, ['query', ...modules.map((module) => `+${module}:lean`)])
  const paths = stdout.trim().split('\n')
  return code === 0 && paths.length === modules.length ? { paths, stderr } : { stderr }
}

type ModuleSources = { readonly paths: ReadonlyMap<string, string | undefined>; readonly stderr: string }

/** By module, the path of its source, or undefined when Lake finds none. */
async function moduleSources(lean: string, modules: readonly string[]): Promise<ModuleSources> {
  const { paths, stderr } = await querySources(lean, modules)
  if (paths !== undefined) return { paths: new Map(modules.map((module, i) => [module, paths[i]])), stderr }
  // One module without a source fails the whole query.
  const found = new Map<string, string | undefined>()
  for (const module of modules) found.set(module, (await querySources(lean, [module])).paths?.[0])
  return { paths: found, stderr }
}

/** Whether Lake takes the module from the package at `dir`. */
function isFrom(dir: string, module: string, { paths }: ModuleSources): boolean {
  const path = realPath(paths.get(module) ?? '')
  return path !== undefined && path === realPath(join(dir, `${modulePath(module)}.lean`))
}

/** The modules of the lines `libraryLines` gives. */
function modulesOf(release: Release): readonly string[] {
  const files = LIBRARIES.flatMap(([name]) => release.libraries[name] ?? []).map((line) => line.slice(0, line.lastIndexOf(' ')))
  return files.map((file) => file.replace(/\.lean$/, '').replaceAll('/', '.'))
}

async function isReleased(dir: string, release: Release): Promise<boolean> {
  const lakefile = await readIfExists(join(dir, 'lakefile.toml'))
  if (lakefile === undefined || hashOf(lakefile) !== release.lakefile) return false
  for (const [name] of LIBRARIES) {
    const expected = release.libraries[name]
    const lines = await libraryLines(dir, name).catch(() => undefined)
    // File systems list a directory in different orders.
    if (expected === undefined || lines?.toSorted().join('\n') !== expected.toSorted().join('\n')) return false
  }
  return true
}

/**
 * What lets Lake build Zodac's programs from another build file than the one `isReleased` hashes. That file can keep
 * every library and still give `check-statements` other code. Lake takes the last entry of a name, and a name may be quoted.
 */
async function otherBuildFile(lean: string): Promise<string | undefined> {
  const overrides = join(lean, '.lake/package-overrides.json')
  if (existsSync(overrides)) return `${overrides} can replace Zodac's Lean package: remove it`
  const file = join(lean, 'lake-manifest.json')
  type Entry = { readonly name: string; readonly configFile?: unknown }
  const { packages } = JSON.parse((await readIfExists(file)) ?? '{}') as { readonly packages?: readonly Entry[] }
  const entries = (packages ?? []).filter(({ name }) => name.replaceAll(/[^\w-]/g, '') === 'zodac')
  if (entries.length === 1 && entries[0]?.configFile === 'lakefile.toml') return undefined
  return `${file} does not load Zodac's Lean package once, from its own lakefile.toml: run 'lake update zodac' in ${lean}`
}

/** Throws unless the Lean code that decides a verdict in the project `lean` is the code this release was packed with. */
export async function checkInstall(lean: string, packed?: Release): Promise<void> {
  const release = packed ?? (await readRelease())
  if (release === undefined) return
  if (!['lakefile.toml', 'lakefile.lean'].some((name) => existsSync(join(lean, name)))) {
    throw new InstallError(`there is no Lean project at ${lean}: run 'zodac init', or see ZODAC.md`)
  }
  // Before anything runs Lake, which would download the toolchain the file names.
  const toolchain = (await readIfExists(join(lean, 'lean-toolchain')))?.trim() ?? ''
  if (toolchain !== release.lean.toolchain) {
    const needs = `Zodac ${release.version} needs ${release.lean.toolchain}`
    throw new InstallError(`${lean}/lean-toolchain names ${toolchain === '' ? 'nothing' : toolchain}, and ${needs}: write that into the file`)
  }
  const roots = await moduleSources(lean, Object.values(LIBRARY_ROOTS))
  if ([...roots.paths.values()].every((path) => path === undefined)) {
    throw new InstallError(`Lake cannot find Zodac's Lean package from ${lean}: check the [[require]] block in its lakefile\n${lastLines(roots.stderr)}`)
  }
  // Lake writes the manifest this reads when it is missing.
  const { dir } = toolProject(lean)
  const otherPackage = new InstallError(
    `the Lean package at ${dir} is not the one Zodac ${release.version} was released with: set rev = "${release.lean.rev}" for zodac in the lakefile, then run 'lake update zodac' in ${lean}`,
  )
  if (realPath(dir) === realPath(lean)) throw otherPackage
  const other = await otherBuildFile(lean)
  if (other !== undefined) throw new InstallError(other)
  const clashes = LIBRARIES.filter(([, module]) => !isFrom(dir, module, roots)).map(([name]) => name)
  if (clashes.length > 0) {
    throw new InstallError(
      `this project or one of its dependencies has a Lean library named ${clashes.join(', ')}, and Lean would use it instead of Zodac's: rename it`,
    )
  }
  const released = await isReleased(dir, release)
  if (!released) throw otherPackage
  // A library of any name can claim a single module through its `roots` or `globs`.
  const modules = modulesOf(release)
  const sources = await moduleSources(lean, modules)
  const replaced = modules.filter((module) => !isFrom(dir, module, sources))
  if (replaced.length > 0) {
    throw new InstallError(
      `this project or one of its dependencies has a Lean library with the modules ${replaced.join(', ')}, and Lean would use them instead of Zodac's: rename them`,
    )
  }
}
