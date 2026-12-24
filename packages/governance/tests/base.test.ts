import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { signApproval, verifyApproval } from '../src/approval.ts'
import { readBase, trustedSigners } from '../src/base.ts'

// A git hook's variables would point these commands at the repository the tests run in.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
const git = (dir: string, ...args: string[]) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', stdio: 'pipe' }).trim()

function newRepository(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-base-test-'))
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.name', 'Test')
  git(dir, 'config', 'user.email', 'test@example.invalid')
  git(dir, 'config', 'commit.gpgsign', 'false')
  return dir
}

function commit(dir: string, files: Readonly<Record<string, string>>): string {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'change')
  return git(dir, 'rev-parse', 'HEAD')
}

afterEach(() => vi.unstubAllEnvs())

test('reads the files of a commit, not of the working tree', () => {
  const dir = newRepository()
  const first = commit(dir, { 'lean/A.registry.json': 'first\n' })
  commit(dir, { 'lean/A.registry.json': 'second\n' })
  writeFileSync(join(dir, 'lean/A.registry.json'), 'edited\n')
  const read = (base?: string) => readBase({ dir, base, branch: 'main' }).read('lean/A.registry.json')
  expect(read(first)).toBe('first\n')
  expect(read()).toBe('second\n')
  expect(read('HEAD~1')).toBe('first\n')
})

test('a file or directory the base lacks is undefined, and an empty file is not', () => {
  const dir = newRepository()
  commit(dir, { approvers: '', 'lean/A.json': 'a' })
  writeFileSync(join(dir, 'new'), 'only here')
  const { read } = readBase({ dir, branch: 'main' })
  expect([read('new'), read('absent/deep/file'), read('approvers')]).toEqual([undefined, undefined, ''])
})

test('paths are relative to the directory, which may be inside the repository', () => {
  const dir = newRepository()
  commit(dir, { 'project/a[1]': 'inner', outer: 'outer' })
  const { read } = readBase({ dir: join(dir, 'project'), branch: 'main' })
  expect([read('a[1]'), read('./a[1]'), read('../outer'), read('a1')]).toEqual(['inner', 'inner', 'outer', undefined])
  expect(() => read('../../x')).toThrow('outside the repository')
  expect(() => read('/etc/passwd')).toThrow('outside the repository')
})

test('origin/<branch> wins over the local branch, and a tag of that name does not count', () => {
  const dir = newRepository()
  const remote = commit(dir, { file: 'remote' })
  const local = commit(dir, { file: 'local' })
  git(dir, 'tag', 'origin/main', remote)
  expect(readBase({ dir, branch: 'main' })).toMatchObject({ name: 'refs/heads/main', commit: local })
  git(dir, 'update-ref', 'refs/remotes/origin/main', remote)
  git(dir, 'tag', '-f', 'origin/main', local)
  expect(readBase({ dir, branch: 'main' })).toMatchObject({ name: 'refs/remotes/origin/main', commit: remote })
})

test('an unknown commit or branch throws and says to fetch full history', () => {
  const dir = newRepository()
  commit(dir, { file: 'x' })
  expect(() => readBase({ dir, base: 'f'.repeat(40), branch: 'main' })).toThrow('fetch full history')
  expect(() => readBase({ dir, base: '', branch: 'main' })).toThrow('fetch full history')
  expect(() => readBase({ dir, branch: 'trunk' })).toThrow('fetch full history')
  expect(() => readBase({ dir, base: '--all', branch: 'main' })).toThrow('is not a commit')
})

test('a directory without a repository throws and says to create one, with what git said', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-no-repository-'))
  const message = `there is no git repository at ${dir}: approvals are compared with a commit, so run 'git init' and commit the project first\nfatal: `
  expect(() => readBase({ dir, branch: 'main' })).toThrow(message)
  expect(() => readBase({ dir, base: 'HEAD', branch: 'main' })).toThrow(message)
})

test('a repository without commits throws and says to commit first', () => {
  const dir = newRepository()
  const message = `the git repository at ${dir} has no commit yet: approvals are compared with a commit, so commit the project first`
  expect(() => readBase({ dir, branch: 'main' })).toThrow(message)
  expect(() => readBase({ dir, base: 'f'.repeat(40), branch: 'main' })).toThrow('fetch full history')
})

test('a shallow clone without the base throws', () => {
  const origin = newRepository()
  const first = commit(origin, { file: 'first' })
  commit(origin, { file: 'second' })
  const clone = join(mkdtempSync(join(tmpdir(), 'zodac-base-test-')), 'clone')
  git(origin, 'clone', '-q', '--depth', '1', `file://${origin}`, clone)
  expect(readBase({ dir: clone, branch: 'main' }).read('file')).toBe('second')
  expect(() => readBase({ dir: clone, base: first, branch: 'main' })).toThrow('fetch full history')
})

test('a git call that fails throws instead of reporting an absent file', () => {
  const dir = newRepository()
  commit(dir, { file: 'x' })
  const { read } = readBase({ dir, branch: 'main' })
  rmSync(join(dir, '.git'), { recursive: true })
  expect(() => read('file')).toThrow('fetch full history')
  expect(() => read('absent')).toThrow('fetch full history')
})

test('a file behind a symlink throws, because it exists', () => {
  const dir = newRepository()
  mkdirSync(join(dir, 'real'))
  symlinkSync('real', join(dir, 'linked'))
  symlinkSync('real/approvers', join(dir, 'approvers'))
  commit(dir, { 'real/approvers': 'x' })
  const { read } = readBase({ dir, branch: 'main' })
  expect(() => read('linked/approvers')).toThrow("'linked' is not a plain file")
  expect(() => read('approvers')).toThrow("'approvers' is not a plain file")
  expect(() => read('real')).toThrow("'real' is not a plain file")
})

test("another repository's GIT_DIR in the environment is ignored", () => {
  const dir = newRepository()
  commit(dir, { 'project/file': 'right' })
  const other = newRepository()
  commit(other, { file: 'wrong' })
  vi.stubEnv('GIT_DIR', join(other, '.git'))
  expect(readBase({ dir: join(dir, 'project'), branch: 'main' }).read('file')).toBe('right')
})

function newKey(name: string) {
  const file = join(mkdtempSync(join(tmpdir(), 'zodac-key-')), name)
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', file])
  return { file, line: `${name} ${readFileSync(`${file}.pub`, 'utf8').split(' ').slice(0, 2).join(' ')}\n` }
}

test("an agent's own key added only in the working tree is not trusted once the base has a list", () => {
  const [owner, agent] = [newKey('owner'), newKey('agent')]
  const dir = newRepository()
  commit(dir, { file: 'x' })
  const workingFile = join(dir, 'approvers')
  const signers = () => trustedSigners({ base: readBase({ dir, branch: 'main' }), path: 'approvers', workingFile })
  expect(signers()).toEqual({ signersFile: undefined, hasSigners: false })

  writeFileSync(workingFile, owner.line)
  expect(signers()).toEqual({ signersFile: workingFile, hasSigners: false })

  commit(dir, { approvers: owner.line })
  writeFileSync(workingFile, owner.line + agent.line)
  const { signersFile, hasSigners } = signers()
  expect(hasSigners).toBe(true)
  const terms = { date: '2026-12-22', lean: '4.36.0', entries: [`approve A.b ${'a'.repeat(64)}`] }
  const verify = (key: string) => verifyApproval(signApproval(terms, key), signersFile ?? '')
  expect(verify(agent.file)).toEqual({ reason: 'the approval is by a key that is not trusted' })
  expect(verify(owner.file)).toMatchObject({ signer: 'owner' })

  rmSync(workingFile)
  expect(signers().hasSigners).toBe(true)
})
