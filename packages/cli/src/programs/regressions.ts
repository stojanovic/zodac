import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type SavedProgram = { readonly file: string; readonly source: string }

// The linter and the formatter leave a .txt file alone.
const SUFFIX = '.theorem.ts.txt'

export function loadPrograms(dir: string): readonly SavedProgram[] {
  if (!existsSync(dir)) return []
  const names = readdirSync(dir).filter((name) => name.endsWith(SUFFIX))
  return names.toSorted().map((name) => {
    const file = join(dir, name)
    return { file, source: readFileSync(file, 'utf8').replace(/^\/\/ .*\n/, '') }
  })
}

/** Writes `<first 12 hex digits of the source's sha256>.theorem.ts.txt`, with the kind and the first line of the detail as a comment on top. Returns the path. */
export function saveProgram(dir: string, failure: { readonly source: string; readonly kind: string; readonly detail: string }): string {
  const { source, kind, detail } = failure
  // Every character that ends a line in TypeScript: text after one would be code, not comment.
  const [comment = ''] = `${kind}: ${detail}`.split(/[\n\r\u2028\u2029]/, 1)
  const file = join(dir, `${createHash('sha256').update(source).digest('hex').slice(0, 12)}${SUFFIX}`)
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, `// ${comment}\n${source}`)
  return file
}
