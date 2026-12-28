// A build script loads this file before anything is built, so it imports nothing but Node built-ins.
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

/** 128 bits of SHA-256: enough against accident, and the gate recomputes every hash, so a chosen collision gains nothing. */
export function hashOf(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 32)
}

export type Library = 'Ast' | 'Codec' | 'Drt' | 'PropertyCheck' | 'PropertyRun' | 'Semantics' | 'StatementCheck' | 'Translate' | 'Zodac'

/** One module of each Lean library. */
export const LIBRARY_ROOTS: Readonly<Record<Library, string>> = {
  Ast: 'Ast.Json',
  Codec: 'Codec.Value',
  Drt: 'Drt.Main',
  PropertyCheck: 'PropertyCheck.Main',
  PropertyRun: 'PropertyRun.Main',
  Semantics: 'Semantics.Core',
  StatementCheck: 'StatementCheck.Main',
  Translate: 'Translate.Main',
  Zodac: 'Zodac.Calendar',
}

/** The npm packages a fingerprint covers. */
export const PACKAGES = ['codec', 'drt', 'frontend', 'properties', 'stdlib'] as const

const isPackageSource = (path: string): boolean => /\.(?:ts|mjs|json)$/.test(path)

const isLibrarySource = (path: string): boolean => path.endsWith('.lean') && !path.endsWith('Tests.lean')

async function sourceFiles(root: string, keep: (path: string) => boolean): Promise<readonly string[]> {
  const found = (await readdir(root, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))
  const kept = found.filter(keep)
  // Hashing nothing would match any tool.
  if (kept.length === 0) throw new Error(`no source files under ${root}`)
  return kept
}

type Sources = { readonly name: string; readonly dir: string; readonly keep: (path: string) => boolean }

async function sourceLines({ name, dir, keep }: Sources): Promise<readonly string[]> {
  const lines: string[] = []
  for (const file of await sourceFiles(dir, keep)) {
    lines.push(`${name}/${relative(dir, file).split(sep).join('/')} ${hashOf(await readFile(file, 'utf8'))}`)
  }
  return lines
}

/** `<name>/<relative path> <hash>` for each source file of a package. `src` is its source directory. */
export function packageLines(name: string, src: string): Promise<readonly string[]> {
  return sourceLines({ name, dir: src, keep: isPackageSource })
}

/** The same for a library of the Lean project `lean`, without its tests. */
export async function libraryLines(lean: string, name: string): Promise<readonly string[]> {
  const lines = await sourceLines({ name, dir: join(lean, name), keep: isLibrarySource })
  // The file beside a library's directory decides which of its modules the generated Lean gets.
  const beside = `${name}.lean`
  const files = await readdir(lean)
  if (!files.includes(beside)) return lines
  return [`${beside} ${hashOf(await readFile(join(lean, beside), 'utf8'))}`, ...lines]
}
