import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, expect, test } from 'vitest'
import { assumesDigest, checkProperties } from '../src/freeze.ts'

const lean = fileURLToPath(new URL('../../../lean', import.meta.url))
const TIMEOUT = 600_000
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

const REJECTED = 'PropertyFixtures.Rejected'
const HOOK = 'PropertyFixtures.Hook'
const DECISION = 'Golden.Decision.Properties'
const generated = [{ module: 'Golden.Decision', ast: join(lean, 'Golden/Decision.ast.json') }]
const rejected = (...names: string[]) => ({ module: REJECTED, theorems: names.map((name) => `${REJECTED}.${name}`), print: false })

beforeAll(() => {
  const build = spawnSync('lake', ['build', 'zodac-lean', DECISION, REJECTED, HOOK], { cwd: lean, encoding: 'utf8' })
  if (build.status !== 0) throw new Error(`${build.stdout}${build.stderr}`)
}, TIMEOUT)

test(
  'golden properties are proven, hashed and printed on request',
  () => {
    const theorems = ['Golden.Decision.budget_used_in_range', 'Golden.Decision.one_decision_one_total']
    const checked = checkProperties({ lean, generated, files: [{ module: DECISION, theorems, print: true }] })
    expect(checked.lean).toMatch(/^\d+\.\d+\.\d+/)
    expect(checked.theorems.map(({ module, name, reasons }) => ({ module, name, reasons }))).toEqual(
      theorems.map((name) => ({ module: DECISION, name, reasons: [] })),
    )
    for (const { hashes, print } of checked.theorems) {
      expect(print).toEqual(expect.any(String))
      expect(Object.keys(hashes?.frozen.parts ?? {})).not.toEqual([])
      expect([hashes?.freeze, hashes?.assumes, hashes?.frozen.statement]).toEqual(Array(3).fill(expect.stringMatching(/^[0-9a-f]{64}$/)))
    }
    expect(checked.theorems[0]?.hashes?.freeze).not.toBe(checked.theorems[1]?.hashes?.freeze)
  },
  TIMEOUT,
)

test(
  'an unapproved axiom, sorry and a missing theorem each have a reason, beside an accepted theorem',
  () => {
    const files = [rejected('accepted', 'by_axiom', 'sorried', 'absent')]
    const [accepted, byAxiom, sorried, absent] = checkProperties({ lean, generated: [], files }).theorems
    expect(accepted?.reasons).toEqual([])
    expect(byAxiom?.reasons.join()).toContain('cheat')
    expect(sorried?.reasons.join()).toContain('sorry')
    expect(absent?.reasons).not.toEqual([])
    expect(absent?.hashes).toBeUndefined()
  },
  TIMEOUT,
)

test(
  'a good file beside one that cannot load throws and names it',
  () => {
    const files = [rejected('accepted'), { module: 'PropertyFixtures.Absent', theorems: ['PropertyFixtures.Absent.x'], print: false }]
    expect(() => checkProperties({ lean, generated: [], files })).toThrow('could not check PropertyFixtures.Absent')
  },
  TIMEOUT,
)

test(
  'the initializer of a checked module does not run',
  () => {
    const checked = checkProperties({ lean, generated: [], files: [{ module: HOOK, theorems: [`${HOOK}.accepted`], print: true }] })
    expect(checked.theorems[0]?.reasons).toEqual([])
    expect(checked.stderr).not.toContain('initializer ran')
  },
  TIMEOUT,
)

test('no files at all is an error', () => {
  expect(() => checkProperties({ lean, generated: [], files: [] })).toThrow('ended with 2')
})

/** A Lean project whose check-properties, built in `tool`, prints `lines` and exits with `code`. */
function fakeProject(lines: readonly unknown[], code: number, tool = '.'): string {
  const project = mkdtempSync(join(tmpdir(), 'zodac-freeze-test-'))
  const bin = join(project, tool, '.lake/build/bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(project, 'answer'), lines.map((line) => `${typeof line === 'string' ? line : JSON.stringify(line)}\n`).join(''))
  writeFileSync(join(bin, 'zodac-lean'), `#!/bin/sh\n[ "$1" = check-properties ] || exit 99\necho "$LEAN_PATH" >&2\ncat answer\nexit ${code}\n`)
  chmodSync(join(bin, 'zodac-lean'), 0o755)
  return project
}

const good = {
  name: 'M.a',
  reasons: [],
  freeze: 'freeze',
  statement: 'statement',
  items: [{ kind: 'def', name: 'M.helper', text: 'helper' }],
  assumes: [
    { name: 'M.b', text: 'b' },
    { name: 'M.B', text: 'B' },
  ],
}
const line = { lean: '4.36.0', module: 'M.P', theorems: [good] }
const ask = (lines: readonly unknown[], code: number) =>
  checkProperties({ lean: fakeProject(lines, code), generated: [], files: [{ module: 'M.P', theorems: ['M.a'], print: false }] })

test('each hash is of the text the program gave', () => {
  expect(ask([line], 0).theorems).toEqual([
    {
      module: 'M.P',
      name: 'M.a',
      reasons: [],
      hashes: {
        freeze: sha256('freeze'),
        assumes: sha256(`M.B ${sha256('B')}\nM.b ${sha256('b')}\n`),
        frozen: { statement: sha256('statement'), parts: { 'M.helper': sha256('helper') }, assumes: { 'M.b': sha256('b'), 'M.B': sha256('B') } },
      },
    },
  ])
})

test('the assumed items hash the same in any order, and a name cannot forge a line', () => {
  const [a, b] = [
    { name: 'a', text: '1' },
    { name: 'b', text: '2' },
  ] as const
  expect(assumesDigest([a, b])).toBe(assumesDigest([b, a]))
  expect(assumesDigest([])).toBe(sha256(''))
  expect(() => assumesDigest([{ name: `a ${sha256('1')}\nb`, text: '2' }])).toThrow('has a line break')
})

test.each([
  ['a missing line', [], 'answered for 0 of 1 files'],
  ['an extra line', [line, line], 'answered for 2 of 1 files'],
  ['an error line', [{ module: 'M.P', error: 'no olean' }], 'could not check M.P: no olean'],
  ['fewer theorems than requested', [{ ...line, theorems: [] }], '0 theorems for 1 requested'],
  ['more theorems than requested', [{ ...line, theorems: [good, good] }], '2 theorems for 1 requested'],
  ['another theorem', [{ ...line, theorems: [{ ...good, name: 'M.z' }] }], 'expected M.a'],
  ['another module', [{ ...line, module: 'M.Q' }], 'expected M.P'],
  ['neither a freeze text nor a reason', [{ ...line, theorems: [{ name: 'M.a', reasons: [] }] }], 'neither a freeze text nor a reason'],
  ['no reasons key', [{ ...line, theorems: [{ ...good, reasons: undefined }] }], 'reasons of M.a is not an array'],
  ['a reason', [{ ...line, theorems: [{ ...good, reasons: ['sorry'] }] }], 'does not agree'],
  ['a line that is not JSON', ['nonsense'], 'is not JSON'],
])('%s throws, even with exit 0', (_, lines, message) => {
  expect(() => ask(lines, 0)).toThrow(message)
})

test.each([
  [1, 'does not agree'],
  [2, 'ended with 2'],
  [134, 'ended with 134'],
])('a good line with exit %i throws', (code, message) => {
  expect(() => ask([line], code)).toThrow(message)
})

test('a program that is not built throws and says how to build it', () => {
  const project = mkdtempSync(join(tmpdir(), 'zodac-freeze-test-'))
  expect(() => checkProperties({ lean: project, generated: [], files: [] })).toThrow("run 'lake build @zodac/zodac-lean'")
})

test('a program built in the zodac package is found and runs in the project, which is where a missing one is built', () => {
  const tool = '.lake/packages/zodac/lean'
  const project = fakeProject([line], 0, tool)
  const zodac = { type: 'git', name: 'zodac', subDir: 'lean', url: 'https://example.com/zodac', rev: 'abc', inherited: false }
  writeFileSync(join(project, 'lake-manifest.json'), JSON.stringify({ packagesDir: '.lake/packages', packages: [zodac] }))
  const check = () => checkProperties({ lean: project, generated: [], files: [{ module: 'M.P', theorems: ['M.a'], print: false }] })
  const checked = check()
  expect(checked.theorems.map(({ name, reasons }) => ({ name, reasons }))).toEqual([{ name: 'M.a', reasons: [] }])
  const libraries = [join(project, tool), project].map((dir) => join(dir, '.lake/build/lib/lean'))
  expect(checked.stderr.trim()).toBe(libraries.join(delimiter))
  rmSync(join(project, tool, '.lake/build/bin/zodac-lean'))
  expect(check).toThrow(new Error(`zodac-lean is not built: run 'lake build @zodac/zodac-lean' in ${project}`))
})
