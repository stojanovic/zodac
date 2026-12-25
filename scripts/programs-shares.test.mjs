import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { LOG_PATH, appendDecision } from './decision-log.mjs'
import { SHARES_PATH, check, developerDecisions, parseBase } from './programs-shares.mjs'

const SCRIPT = resolve(import.meta.dirname, 'programs-shares.mjs')
const HALF = { 'loop-sum': { proven: 5, judged: 10 } }
const LOWER = { proven: 4, judged: 10 }

const repos = []
afterEach(() => {
  for (const root of repos.splice(0)) rmSync(root, { recursive: true, force: true })
})

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()

function write(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}

const writeShares = (root, shapes, more = {}) => write(root, SHARES_PATH, JSON.stringify({ version: 1, seed: 1, programs: 10, shapes, ...more }))

function commit(root) {
  git(root, 'add', '-A')
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'state')
  return git(root, 'rev-parse', 'HEAD')
}

function repository(shapes) {
  const root = mkdtempSync(join(tmpdir(), 'programs-shares-'))
  repos.push(root)
  git(root, 'init', '-q')
  if (shapes !== undefined) writeShares(root, shapes)
  return { root, base: commit(root) }
}

function decide(root, overrides = {}) {
  mkdirSync(dirname(join(root, LOG_PATH)), { recursive: true })
  const entry = {
    plan: 'roadmap/a.md',
    decision: '1',
    title: 'Accept a lower share',
    problem: 'One shape of generated programs proves less often after a change that makes another shape prove far more often than before.',
    class: 'repair',
    boundary: 'unmapped',
    event: 'closed',
    decided_by: 'developer',
    owner: 'dev@example.com',
    agent: 'main-session',
    reasoning: 'Chose the lower share, over dropping the change',
    ...overrides,
  }
  return appendDecision(entry, { path: join(root, LOG_PATH) }).id
}

test('an equal or a higher share passes', () => {
  const { root, base } = repository(HALF)
  const passed = { status: 0, lines: [`no share is lower than at ${base}`] }
  expect(check(base, root)).toEqual(passed)
  writeShares(root, { 'loop-sum': { proven: 6, judged: 10 } })
  expect(check(base, root)).toEqual(passed)
})

test('every lowered share without a decision is a problem on its own line', () => {
  const { root, base } = repository({ ...HALF, map: { proven: 10, judged: 10 }, filter: { proven: 1, judged: 1 } })
  writeShares(root, { 'loop-sum': LOWER, map: { proven: 9, judged: 10 }, filter: { proven: 1, judged: 1 } })
  const { status, lines } = check(base, root)
  expect(status).toBe(1)
  expect(lines).toEqual([expect.stringMatching(/^loop-sum: 4 of 10 proven/), expect.stringMatching(/^map: 9 of 10 proven/)])
})

test('a decision of an agent does not lower a share', () => {
  const { root, base } = repository(HALF)
  const decision = decide(root, { decided_by: 'agent' })
  writeShares(root, { 'loop-sum': { ...LOWER, decision } })
  expect(check(base, root)).toEqual({ status: 1, lines: [expect.stringContaining(`'${decision}' is not a new decision a developer closed`)] })
})

test("a developer's decision lowers a share, and the line does not claim that none is lower", () => {
  const { root, base } = repository(HALF)
  const decision = decide(root)
  writeShares(root, { 'loop-sum': { ...LOWER, decision } })
  expect(check(base, root)).toEqual({ status: 0, lines: [`no share is lower than at ${base} without a developer's decision`] })
})

test('a decision the base already has does not lower a share', () => {
  const { root } = repository(HALF)
  const decision = decide(root)
  const base = commit(root)
  writeShares(root, { 'loop-sum': { ...LOWER, decision } })
  expect(check(base, root)).toEqual({ status: 1, lines: [expect.stringContaining(`'${decision}' is not a new decision`)] })
})

test('another seed needs a decision, though no share is lower', () => {
  const { root, base } = repository(HALF)
  writeShares(root, HALF, { seed: 2 })
  expect(check(base, root)).toEqual({ status: 1, lines: [expect.stringContaining('the sample')] })
  writeShares(root, HALF, { seed: 2, sample: decide(root) })
  expect(check(base, root).status).toBe(0)
})

test('a reversed decision does not lower a share', () => {
  const { root, base } = repository(HALF)
  const decision = decide(root)
  decide(root, { event: 'reversed', supersedes: decision })
  writeShares(root, { 'loop-sum': { ...LOWER, decision } })
  expect(check(base, root)).toEqual({ status: 1, lines: [expect.stringContaining(decision)] })
})

test('a shape that is gone needs a decision too', () => {
  const { root, base } = repository(HALF)
  writeShares(root, {})
  expect(check(base, root).status).toBe(1)
  writeShares(root, {}, { removed: { 'loop-sum': decide(root) } })
  expect(check(base, root).status).toBe(0)
})

test('a deleted file is a problem', () => {
  const { root, base } = repository(HALF)
  rmSync(join(root, SHARES_PATH))
  expect(check(base, root)).toEqual({ status: 1, lines: [`${SHARES_PATH} is gone, and ${base} has it: restore it`] })
})

test('a base commit without the file has nothing to compare', () => {
  const { root, base } = repository()
  writeShares(root, HALF)
  expect(check(base, root)).toEqual({ status: 0, lines: [`${base} has no ${SHARES_PATH}: nothing to compare`] })
})

test('no base has nothing to compare', () => {
  expect(check(undefined, '/nowhere')).toEqual({ status: 0, lines: ['no base commit: nothing to compare'] })
})

test.each(['no-such-branch', 'c04c7d8000000000000000000000000000000000', '--batch'])("a base git cannot read, '%s', gives git's message", (base) => {
  const { root } = repository(HALF)
  const { status, lines } = check(base, root)
  expect(status).toBe(2)
  expect(lines.join('\n')).toMatch(/fatal|error/)
})

test('a file whose content git has lost is not taken for a base without the file', () => {
  const { root, base } = repository(HALF)
  const blob = git(root, 'rev-parse', `${base}:${SHARES_PATH}`)
  rmSync(join(root, '.git/objects', blob.slice(0, 2), blob.slice(2)), { force: true })
  expect(check(base, root).status).toBe(2)
})

test('a file that cannot be parsed never passes', () => {
  const { root, base } = repository(HALF)
  write(root, SHARES_PATH, '{')
  expect(check(base, root)).toEqual({ status: 2, lines: [expect.stringContaining('not JSON')] })
})

test('a fall without a decision log is a problem', () => {
  const { root, base } = repository(HALF)
  writeShares(root, { 'loop-sum': { ...LOWER, decision: 'D-1' } })
  expect(check(base, root)).toEqual({ status: 1, lines: [expect.stringContaining("'D-1' is not a new decision")] })
})

const row = (id, event, more = {}) => ({ id, event, decided_by: 'developer', supersedes: '', ...more })

test('developerDecisions keeps only what a developer closed', () => {
  const rows = [row('a', 'closed'), row('b', 'closed', { decided_by: 'agent' }), row('c', 'proposed'), row('d', 'reclassified', { supersedes: 'a' })]
  expect(developerDecisions(rows)).toEqual(new Set(['a']))
})

test('developerDecisions drops a decision whose reclassification was reversed, whatever the order of the rows', () => {
  const rows = [
    row('a', 'closed'),
    row('b', 'reclassified', { supersedes: 'a' }),
    row('c', 'reversed', { supersedes: 'b', decided_by: 'agent' }),
    row('d', 'closed'),
  ]
  expect(developerDecisions(rows)).toEqual(new Set(['d']))
  expect(developerDecisions(rows.toReversed())).toEqual(new Set(['d']))
})

test('parseBase reads the commit, and an empty one or zeros only as no base', () => {
  expect(parseBase(['--base', 'main'])).toBe('main')
  expect(parseBase(['--base', ''])).toBeUndefined()
  expect(parseBase(['--base', '0'.repeat(40)])).toBeUndefined()
  expect(() => parseBase([])).toThrow('missing --base')
})

test.each([
  [['--base', ''], 0, 'nothing to compare'],
  [['--base', 'no-such-branch'], 2, 'no-such-branch'],
  [[], 2, 'missing --base'],
  [['--bse', 'main'], 2, '--bse'],
])('the program run with %j exits %i', (args, status, text) => {
  const run = spawnSync('node', [SCRIPT, ...args], { encoding: 'utf8' })
  expect(run.status).toBe(status)
  expect(run.stdout + run.stderr).toContain(text)
})
