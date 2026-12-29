import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { AstModule } from '@zodacjs/frontend'
import { afterAll, expect, onTestFinished, vi } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')

export const main = join(root, 'packages/cli/src/main.ts')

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

const BASE = `export function low(a: bigint): bigint {
  return a + 1n
}
export function middle(a: bigint): bigint {
  return low(a) * 2n
}
export function high(a: bigint): bigint {
  return middle(a) + 1n
}
export function sound(a: bigint): bigint {
  return a - 1n
}
`

const ABOVE = `import { high, sound } from './base.theorem.ts'

export function across(a: bigint): bigint {
  return high(a) + 1n
}
export function fine(a: bigint): bigint {
  return sound(a) + 1n
}
`

const config = {
  sourceRoot: '.',
  lean: 'lean',
  modules: [
    { file: 'base.theorem.ts', module: 'Fix.Base', mustProve: true },
    { file: 'above.theorem.ts', module: 'Fix.Above', mustProve: true },
  ],
}

export type Name = 'Base' | 'Above'

/** A compiled project with Fix.Base and with Fix.Above, which imports it. */
export function twoModules(prefix: string): string {
  const dir = leanProject(prefix)
  writeFileSync(join(dir, 'base.theorem.ts'), BASE)
  writeFileSync(join(dir, 'above.theorem.ts'), ABOVE)
  writeFileSync(join(dir, 'zodac.config.json'), JSON.stringify(config))
  const compiled = spawnSync('node', [main, 'compile', '--config', join(dir, 'zodac.config.json')], { cwd: dir, encoding: 'utf8' })
  expect(compiled.status, compiled.stderr).toBe(0)
  return dir
}

/** A copy of a `twoModules` project with what is already built, so a test pays only for the Lean it changes. */
export function copyOf(original: string) {
  const dir = join(temporaryDir('zodac-copy-'), 'project')
  cpSync(original, dir, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true })
  const lean = join(dir, 'lean')
  const equiv = (name: Name) => join(lean, `Fix/${name}/Equiv.lean`)
  /** Replaces the first line of a theorem's proof, and returns its line number. */
  const breakProof = (name: Name, theorem: string, proof = '  fail "broken on purpose"'): number => {
    const lines = readFileSync(equiv(name), 'utf8').split('\n')
    const start = lines.findIndex((l) => l.startsWith(`theorem ${theorem} `))
    expect(start, theorem).toBeGreaterThan(-1)
    const first = lines.findIndex((l, i) => i >= start && / :=(?: by)?$/.test(l)) + 1
    writeFileSync(equiv(name), lines.with(first, proof).join('\n'))
    return first + 1
  }
  const target = (name: Name) => ({ module: `Fix.${name}`, ast: JSON.parse(readFileSync(join(lean, `Fix/${name}.ast.json`), 'utf8')) as AstModule })
  return { dir, lean, equiv, breakProof, target }
}
