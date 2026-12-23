import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const TOOLS = ['Ast', 'Codec', 'Drt', 'PropertyRun', 'Semantics', 'StatementCheck', 'Translate', 'lean-toolchain']

const made: string[] = []

afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
})

/** A directory that is removed after the test file's last test. */
export function temporaryDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  made.push(dir)
  return dir
}

/** A directory whose `lean` is a Lake project of its own, which takes the tools, and the golden modules, from this repository's. */
export function leanProject(prefix: string): string {
  const dir = temporaryDir(prefix)
  mkdirSync(join(dir, 'lean/Fix'), { recursive: true })
  for (const part of TOOLS) symlinkSync(join(root, 'lean', part), join(dir, 'lean', part))
  // The Lean programs look for every module in the project's own build directory.
  const [built, own] = [join(root, 'lean/.lake/build'), join(dir, 'lean/.lake/build')]
  mkdirSync(join(own, 'lib/lean'), { recursive: true })
  symlinkSync(join(built, 'bin'), join(own, 'bin'))
  for (const part of readdirSync(join(built, 'lib/lean'))) symlinkSync(join(built, 'lib/lean', part), join(own, 'lib/lean', part))
  const lakefile = `name = "fixture"\n\n[[require]]\nname = "zodac"\npath = "${join(root, 'lean')}"\n\n[[lean_lib]]\nname = "Fix"\nglobs = ["Fix.+"]\n`
  writeFileSync(join(dir, 'lean/lakefile.toml'), lakefile)
  return dir
}
