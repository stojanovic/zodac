import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, renameSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const main = join(root, 'packages/cli/src/main.ts')

const BASE = 'export function twice(a: bigint): bigint {\n  return a * 2n\n}\n'
const TOP = "import { twice } from './base.lean.ts'\nexport function four(a: bigint): bigint {\n  return twice(twice(a))\n}\n"

/** Two modules, one importing the other, whose `lake` fails while a file named `broken` exists beside it. */
function project() {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-watch-'))
  writeFileSync(join(dir, 'base.lean.ts'), BASE)
  writeFileSync(join(dir, 'top.lean.ts'), TOP)
  symlinkSync(join(root, 'lean'), join(dir, 'real-lean'), 'dir')
  mkdirSync(join(dir, 'bin'))
  const lake = `#!/bin/sh\nif [ -e "${dir}/broken" ]; then echo "lean crashed" >&2; exit 134; fi\ncd "${root}/lean" && exec lake "$@"\n`
  writeFileSync(join(dir, 'bin/lake'), lake.replace('exec lake', `PATH="${process.env.PATH ?? ''}" exec lake`))
  chmodSync(join(dir, 'bin/lake'), 0o755)
  mkdirSync(join(dir, 'out'))
  for (const part of ['Ast', 'Semantics', 'StatementCheck', 'Translate', 'lean-toolchain']) symlinkSync(join(root, 'lean', part), join(dir, 'out', part))
  const config = (modules: readonly object[]) => JSON.stringify({ sourceRoot: '.', lean: 'out', modules })
  const good = config([
    { file: 'base.lean.ts', module: 'Tmp.Base', mustProve: true },
    { file: 'top.lean.ts', module: 'Tmp.Top', mustProve: true },
  ])
  writeFileSync(join(dir, 'zodac.config.json'), good)
  return { dir, good }
}

/** Starts the watch and returns the lines of each pass as it ends. */
function start(dir: string) {
  const child = spawn('node', [main, 'watch', '--config', 'zodac.config.json'], {
    cwd: dir,
    env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH ?? ''}` },
  })
  onTestFinished(() => void child.kill())
  let printed = ''
  let taken = 0
  child.stdout.on('data', (chunk: Buffer) => (printed += chunk.toString()))
  return async function nextPass(): Promise<readonly string[]> {
    const deadline = Date.now() + 20_000
    for (;;) {
      const passes = printed.split(/^watch: start\n/m).slice(1)
      const found = passes[taken]
      if (found !== undefined && /^watch: done.*\n/m.test(found)) {
        taken += 1
        return found.trimEnd().split('\n')
      }
      if (Date.now() > deadline) throw new Error(`no pass ended; printed so far:\n${printed}`)
      await new Promise((done) => setTimeout(done, 20))
    }
  }
}

test('watch refreshes what changed, reports an import once, and survives a broken config and a failing Lean process', { timeout: 120_000 }, async () => {
  const { dir, good } = project()
  const nextPass = start(dir)
  const first = await nextPass()
  expect(first.at(-1)).toMatch(/^watch: done, 0 errors, 7 files written, \d+ ms$/)
  const top = statSync(join(dir, 'out/Tmp/Top.lean')).mtimeMs

  writeFileSync(join(dir, 'base.lean.ts'), BASE.replace('a * 2n', 'a + a'))
  const changed = await nextPass()
  expect(changed.slice(0, -1)).toEqual(['wrote out/Tmp/Base.ast.json', 'wrote out/Tmp/Base.lean', 'wrote zodac.lock'])
  expect(statSync(join(dir, 'out/Tmp/Top.lean')).mtimeMs).toBe(top)

  const lock = readFileSync(join(dir, 'zodac.lock'), 'utf8')
  writeFileSync(join(dir, 'base.lean.ts'), BASE.replace('a * 2n', 'a * 2'))
  const rejected = await nextPass()
  // Base is compiled for itself and for Top, and its one error is printed one time.
  expect(rejected.filter((line) => /^base\.lean\.ts:2:\d+ S\d+ /.test(line))).toHaveLength(rejected.length - 1)
  expect(new Set(rejected).size).toBe(rejected.length)
  expect(readFileSync(join(dir, 'zodac.lock'), 'utf8')).toBe(lock)

  writeFileSync(join(dir, 'zodac.config.json'), '{ "sourceRoot": ')
  const invalid = await nextPass()
  expect(invalid[0]).toMatch(/^zodac\.config\.json:1:1 config: /)
  expect(invalid).toHaveLength(2)

  writeFileSync(join(dir, 'broken'), '')
  writeFileSync(join(dir, 'base.lean.ts'), BASE)
  writeFileSync(join(dir, 'zodac.config.json'), good)
  expect((await nextPass())[0]).toBe('zodac.config.json:1:1 tool: translate failed (exit 134): lean crashed')

  // An editor's save by rename, after the tool works again.
  renameSync(join(dir, 'broken'), join(dir, 'fixed'))
  writeFileSync(join(dir, 'next.ts'), BASE + '\n')
  renameSync(join(dir, 'next.ts'), join(dir, 'base.lean.ts'))
  const recovered = await nextPass()
  expect(recovered.at(-1)).toMatch(/^watch: done, 0 errors, 3 files written/)
})

test('watch starts with an invalid config and goes on when it is fixed', { timeout: 60_000 }, async () => {
  const { dir, good } = project()
  writeFileSync(join(dir, 'zodac.config.json'), '{ "sourceRoot": ')
  const nextPass = start(dir)
  expect((await nextPass())[0]).toMatch(/^zodac\.config\.json:1:1 config: /)

  writeFileSync(join(dir, 'zodac.config.json'), good)
  expect((await nextPass()).at(-1)).toMatch(/^watch: done, 0 errors, 7 files written/)
})
