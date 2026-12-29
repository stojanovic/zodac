import { readFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'

export type ToolProject = {
  /** The absolute directory of the Lean project that has Zodac's program. */
  readonly dir: string
  readonly leanPath: string
}

type Json = Record<string, unknown>
type Package = { readonly name: string; readonly dir: string }

function readManifest(file: string): unknown {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { packages: [] }
    throw error
  }
  try {
    return JSON.parse(text)
  } catch (cause) {
    throw new Error(`${file} is not JSON`, { cause })
  }
}

function packagesOf(root: string): readonly Package[] {
  const file = join(root, 'lake-manifest.json')
  const object = (value: unknown, what: string): Json => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${file}: ${what} is not an object`)
    return value as Json
  }
  const text = (value: unknown, what: string): string => {
    if (typeof value !== 'string') throw new Error(`${file}: ${what} is not a string`)
    return value
  }
  const manifest = object(readManifest(file), 'the manifest')
  const packages = manifest.packages ?? []
  if (!Array.isArray(packages)) throw new Error(`${file}: packages is not an array`)
  const packagesDir = text(manifest.packagesDir ?? '.lake/packages', 'packagesDir')
  return packages.map((value: unknown) => {
    const entry = object(value, 'a package')
    const name = text(entry.name, 'the name of a package')
    if (entry.type === 'path') return { name, dir: resolve(root, text(entry.dir, `dir of ${name}`)) }
    if (entry.type === 'git') return { name, dir: resolve(root, packagesDir, name, text(entry.subDir ?? '', `subDir of ${name}`)) }
    throw new Error(`${file}: the type of ${name} is neither git nor path`)
  })
}

/** What Lake builds for everything Zodac runs in Lean. The first argument of the program says what it does. */
export const LEAN_PROGRAM = '@zodac/zodac-lean'

export const leanProgramFile = (dir: string): string => join(dir, '.lake/build/bin/zodac-lean')

/** Where Zodac's own program is built for the Lean project `lean`: in its zodac package, or in the project when it has none. */
export function toolProject(lean: string): ToolProject {
  const root = resolve(lean)
  const packages = packagesOf(root)
  const dir = packages.find(({ name }) => name === 'zodac')?.dir ?? root
  // Lean takes a module from the first directory that has it, so the tool's own modules must come first.
  const dirs = new Set([dir, root, ...packages.map((each) => each.dir)])
  return { dir, leanPath: [...dirs].map((each) => join(each, '.lake/build/lib/lean')).join(delimiter) }
}
