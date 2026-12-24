import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'

export type Base = {
  /** What was resolved: the given commit, or the branch's full ref name. */
  readonly name: string
  readonly commit: string
  /** The file's text at the base, or undefined when the base has no such file. `path` is relative to `dir`. */
  readonly read: (path: string) => string | undefined
}

function git(dir: string, args: readonly string[]) {
  const run = spawnSync('git', args, {
    cwd: dir,
    encoding: 'utf8',
    // Inside a git hook these point elsewhere, and a file looked up in the wrong place would seem absent from the base.
    env: { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_COMMON_DIR: undefined, GIT_NO_REPLACE_OBJECTS: '1' },
    maxBuffer: 1 << 28,
  })
  if (run.error !== undefined) throw new Error(`git could not run in ${dir}: ${run.error.message}`)
  return run
}

function unreadable(name: string, stderr: string): Error {
  const fetch = "fetch full history first, with 'git fetch --unshallow origin' or 'fetch-depth: 0' in the CI checkout"
  return new Error([`cannot read the base '${name}': ${fetch}`, stderr.trim()].filter((line) => line !== '').join('\n'))
}

function hasRef(dir: string, ref: string): boolean {
  const { status, stderr } = git(dir, ['show-ref', '--verify', '--quiet', ref])
  if (status !== 0 && status !== 1) throw unreadable(ref, stderr)
  return status === 0
}

/** Full ref names, so that a tag called `origin/main` cannot stand in for the branch. */
function defaultRef(dir: string, branch: string): string {
  const remote = `refs/remotes/origin/${branch}`
  return hasRef(dir, remote) ? remote : `refs/heads/${branch}`
}

function output(dir: string, name: string, args: readonly string[]): string {
  const { status, stdout, stderr } = git(dir, args)
  if (status !== 0) throw unreadable(name, stderr)
  return stdout
}

function requireRepository(dir: string): void {
  const { status, stderr } = git(dir, ['rev-parse', '--git-dir'])
  if (status === 0) return
  const fix = "approvals are compared with a commit, so run 'git init' and commit the project first"
  throw new Error(`there is no git repository at ${dir}: ${fix}\n${stderr.trim()}`)
}

function requireCommit(dir: string): void {
  const { status, stdout } = git(dir, ['rev-list', '-n', '1', '--all'])
  if (status !== 0 || stdout !== '') return
  throw new Error(`the git repository at ${dir} has no commit yet: approvals are compared with a commit, so commit the project first`)
}

export function readBase({ dir, base, branch }: { readonly dir: string; readonly base?: string | undefined; readonly branch: string }): Base {
  if (base?.startsWith('-')) throw new Error(`the base '${base}' is not a commit`)
  requireRepository(dir)
  if (base === undefined) requireCommit(dir)
  const name = base ?? defaultRef(dir, branch)
  const commit = output(dir, name, ['rev-parse', '--verify', `${name}^{commit}`]).trim()
  const prefix = output(dir, name, ['rev-parse', '--show-prefix']).replace(/\n$/, '')

  const entryKind = (path: string): string | undefined => {
    const entry = output(dir, name, ['--literal-pathspecs', 'ls-tree', '-z', '--full-tree', commit, '--', path])
    return entry === '' ? undefined : entry.split(' ')[0]
  }

  const read = (path: string): string | undefined => {
    const full = posix.normalize(posix.join(prefix, path))
    if (posix.isAbsolute(path) || full === '..' || full.startsWith('../')) throw new Error(`'${path}' is outside the repository`)
    const segments = full.split('/')
    for (const i of segments.keys()) {
      const part = segments.slice(0, i + 1).join('/')
      const mode = entryKind(part)
      if (mode === undefined) return undefined
      const expected = i === segments.length - 1 ? ['100644', '100755'] : ['040000']
      // Behind a symlink or a submodule a file exists that this commit cannot show, which is not the same as absent.
      if (!expected.includes(mode)) throw new Error(`cannot read '${path}' at the base '${name}': '${part}' is not a plain file or directory`)
    }
    return output(dir, name, ['show', `${commit}:${full}`])
  }

  return { name, commit, read }
}

let signers: string | undefined

/** One directory per process, removed when it exits, as an approval can be judged again long after the list was read. */
function signersDir(): string {
  if (signers !== undefined) return signers
  const dir = mkdtempSync(join(tmpdir(), 'zodac-signers-'))
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }))
  signers = dir
  return dir
}

/**
 * The approver list to verify with: the base's once it has one, so a key added only in the working tree is not trusted.
 * `path` is the one the base's config names, or the current config's when the base's names none.
 */
export function trustedSigners({ base, path, workingFile }: { readonly base: Base; readonly path: string; readonly workingFile: string }): {
  readonly signersFile: string | undefined
  readonly hasSigners: boolean
} {
  const text = base.read(path)
  if (text === undefined) return { signersFile: existsSync(workingFile) ? workingFile : undefined, hasSigners: false }
  const signersFile = join(mkdtempSync(join(signersDir(), 'list-')), 'signers')
  writeFileSync(signersFile, text)
  return { signersFile, hasSigners: true }
}
