import { chmodSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { foundNodes, missingNote } from '../src/nodes.ts'
import { temporaryDir } from './lean-project.ts'

afterEach(() => {
  vi.unstubAllEnvs()
})

const prints = (version: string) => `#!/bin/sh\necho ${version}\n`

/** Makes a directory of these scripts the whole PATH, and returns it. */
function onlyOnPath(scripts: Readonly<Record<string, string>>): string {
  const dir = temporaryDir('zodac-nodes-')
  for (const [name, text] of Object.entries(scripts)) {
    writeFileSync(join(dir, name), text)
    chmodSync(join(dir, name), 0o755)
  }
  vi.stubEnv('PATH', dir)
  return dir
}

test('both binaries are found, node first, and there is no note', () => {
  onlyOnPath({ node: prints('v24.24.0'), node22: prints('v22.23.1') })
  const nodes = foundNodes()
  expect(nodes).toEqual([
    { name: 'node', version: 'v24.24.0' },
    { name: 'node22', version: 'v22.23.1' },
  ])
  expect(missingNote(nodes)).toBeUndefined()
})

test('an absent node22 is left out, and the note says so', () => {
  onlyOnPath({ node: prints('v24.24.0') })
  const nodes = foundNodes()
  expect(nodes).toEqual([{ name: 'node', version: 'v24.24.0' }])
  expect(missingNote(nodes)).toBe('note: compared with Node v24.24.0 only, because there is no node22 on the PATH')
})

test('a PATH entry that is a file does not hide that node22 is absent', () => {
  const dir = onlyOnPath({ node: prints('v24.24.0') })
  vi.stubEnv('PATH', `${dir}:${join(dir, 'node')}`)
  expect(foundNodes()).toEqual([{ name: 'node', version: 'v24.24.0' }])
})

test.each([
  { label: 'exits 1', script: '#!/bin/sh\necho v22.23.1\necho broken install >&2\nexit 1\n', reason: 'exited with 1: broken install' },
  { label: 'is killed', script: '#!/bin/sh\nkill -9 $$\n', reason: 'SIGKILL' },
  { label: 'prints no version', script: '#!/bin/sh\n', reason: 'printed no version' },
  // The system reports a missing interpreter with the same ENOENT as a missing file.
  { label: 'needs an interpreter that is gone', script: '#!/zodac/no-such-interpreter\n', reason: 'ENOENT' },
])('a node22 that $label throws instead of looking absent', ({ script, reason }) => {
  onlyOnPath({ node: prints('v24.24.0'), node22: script })
  expect(foundNodes).toThrow(/^node22 --version/)
  expect(foundNodes).toThrow(reason)
})

test('a node22 that is not executable, or a link to nothing, throws', () => {
  const dir = onlyOnPath({ node: prints('v24.24.0'), node22: prints('v22.23.1') })
  chmodSync(join(dir, 'node22'), 0o644)
  expect(foundNodes).toThrow(/^node22 --version.*EACCES/)
  symlinkSync(join(dir, 'gone'), join(onlyOnPath({ node: prints('v24.24.0') }), 'node22'))
  expect(foundNodes).toThrow(/^node22 --version.*ENOENT/)
})

test('a missing or broken node throws, even when node22 works', () => {
  onlyOnPath({ node22: prints('v22.23.1') })
  expect(foundNodes).toThrow(/^node --version.*ENOENT/)
  onlyOnPath({ node: '#!/bin/sh\nexit 1\n', node22: prints('v22.23.1') })
  expect(foundNodes).toThrow(/^node --version exited with 1/)
})
