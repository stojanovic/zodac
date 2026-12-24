import { fileURLToPath } from 'node:url'
import { readIfExists } from './generate.ts'

/** What the pack script records of the sources a package was built from, which an installed copy does not have. */
export type Release = {
  readonly version: string
  readonly lean: { readonly url: string; readonly rev: string; readonly toolchain: string }
  /** `packageLines` by package name. */
  readonly packages: Readonly<Record<string, readonly string[]>>
  /** `libraryLines` by library name. */
  readonly libraries: Readonly<Record<string, readonly string[]>>
  /** `hashOf` the Lean package's lakefile.toml. */
  readonly lakefile: string
}

/** The release this copy was packed as, or undefined when it runs from source. */
export async function readRelease(): Promise<Release | undefined> {
  const text = await readIfExists(fileURLToPath(new URL('release.json', import.meta.url)))
  return text === undefined ? undefined : (JSON.parse(text) as Release)
}
