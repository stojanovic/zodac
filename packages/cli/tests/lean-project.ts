import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, onTestFinished, vi } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')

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

/** Makes links to the real tools the whole PATH until the test ends, as node22 may sit beside any of them. Returns the directory. */
export function stubPathWithoutNode22(): string {
  const dir = temporaryDir('zodac-path-')
  for (const tool of ['node', 'lake', 'git']) symlinkSync(execFileSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).trim(), join(dir, tool))
  vi.stubEnv('PATH', dir)
  onTestFinished(() => void vi.unstubAllEnvs())
  return dir
}

/** A directory whose `lean` is a Lake project of its own, which has this repository's as a dependency, as an installed one does. */
export function leanProject(prefix: string): string {
  const dir = temporaryDir(prefix)
  const zodac = join(root, 'lean')
  mkdirSync(join(dir, 'lean/Fix'), { recursive: true })
  symlinkSync(join(zodac, 'lean-toolchain'), join(dir, 'lean/lean-toolchain'))
  // The golden modules are built already, and a test that generates them again should not pay for it.
  const [built, own] = [join(zodac, '.lake/build/lib/lean'), join(dir, 'lean/.lake/build/lib/lean')]
  mkdirSync(own, { recursive: true })
  for (const part of readdirSync(built).filter((name) => name.startsWith('Golden'))) symlinkSync(join(built, part), join(own, part))
  const lakefile = `name = "fixture"\n\n[[require]]\nname = "zodac"\npath = "${zodac}"\n\n[[lean_lib]]\nname = "Fix"\nglobs = ["Fix.+"]\n`
  writeFileSync(join(dir, 'lean/lakefile.toml'), lakefile)
  // Lake writes this file when it first runs, and the zodac package has to be found before that.
  const zodacPackage = {
    type: 'path',
    scope: '',
    name: 'zodac',
    manifestFile: 'lake-manifest.json',
    inherited: false,
    dir: zodac,
    copy: false,
    configFile: 'lakefile.toml',
  }
  const manifest = { version: '1.3.0', packagesDir: '.lake/packages', packages: [zodacPackage], name: 'fixture', lakeDir: '.lake', fixedToolchain: false }
  writeFileSync(join(dir, 'lean/lake-manifest.json'), JSON.stringify(manifest))
  return dir
}
