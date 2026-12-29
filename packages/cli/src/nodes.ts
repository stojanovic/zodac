import { spawnSync } from 'node:child_process'
import { lstatSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import type { NodeName } from '@zodacjs/drt'

export type FoundNode = { readonly name: NodeName; readonly version: string }

// ENOTDIR: an entry of the PATH is a file.
const isNotFound = (error: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')

/** An entry that cannot be read counts as there, so that it is never taken for absent. */
function isEntry(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch (error) {
    return !isNotFound(error)
  }
}

const onPath = (name: NodeName): boolean => (process.env['PATH'] ?? '').split(delimiter).some((dir) => isEntry(join(dir, name)))

function find(name: NodeName): FoundNode | undefined {
  const { stdout, stderr, status, signal, error } = spawnSync(name, ['--version'], { encoding: 'utf8' })
  if (error !== undefined) {
    // A file whose interpreter or link target is gone also gives ENOENT, and that one is broken, not missing.
    if (name === 'node22' && isNotFound(error) && !onPath(name)) return undefined
    throw new Error(`${name} --version did not start: ${error.message}`, { cause: error })
  }
  if (status !== 0) throw new Error(`${name} --version exited with ${status ?? signal}: ${stderr.trim()}`)
  const version = stdout.trim()
  if (!/^v\d\S*$/.test(version)) throw new Error(`${name} --version printed no version: ${JSON.stringify(version)}`)
  return { name, version }
}

/** The binaries a comparison runs on. Only an absent node22 is left out: `node`, or a binary that does not work, throws. */
export function foundNodes(): readonly FoundNode[] {
  return (['node', 'node22'] as const).flatMap((name) => find(name) ?? [])
}

export function missingNote(nodes: readonly FoundNode[]): string | undefined {
  if (nodes.some(({ name }) => name === 'node22')) return undefined
  return `note: compared with Node ${nodes.map(({ version }) => version).join(' and ')} only, because there is no node22 on the PATH`
}

/** The same binaries, after printing the note when there is one. */
export function announcedNodes(): readonly FoundNode[] {
  const nodes = foundNodes()
  const note = missingNote(nodes)
  if (note !== undefined) process.stdout.write(`${note}\n`)
  return nodes
}
