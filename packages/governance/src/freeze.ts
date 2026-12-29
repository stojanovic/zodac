import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { LEAN_PROGRAM, leanProgramFile, toolProject } from '@zodacjs/properties/lean-project'
import { sha256 } from './approval.ts'
import type { Frozen } from './registry.ts'

export type PropertyFile = { readonly module: string; readonly theorems: readonly string[]; readonly print: boolean }

export type CheckedTheorem = {
  readonly module: string
  /** The full name. */
  readonly name: string
  /** Why the proof is not accepted. Empty when it is. */
  readonly reasons: readonly string[]
  /** What an approval covers. Absent when the theorem does not exist. */
  readonly hashes?: { readonly freeze: string; readonly assumes: string; readonly frozen: Frozen }
  readonly print?: string
  readonly notes?: readonly string[]
}

export type CheckedProperties = {
  /** The Lean version that checked the proofs. */
  readonly lean: string
  /** In the order of the request. */
  readonly theorems: readonly CheckedTheorem[]
  readonly stderr: string
}

export type CheckRequest = {
  readonly lean: string
  readonly files: readonly PropertyFile[]
  readonly generated: readonly { readonly module: string; readonly ast: string }[]
}

type Item = { readonly name: string; readonly text: string }
type Json = Record<string, unknown>

function unreadable(what: string): Error {
  return new Error(`check-properties gave an answer that cannot be read: ${what}`)
}

function object(value: unknown, what: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw unreadable(`${what} is not an object`)
  return value as Json
}

function readText(value: unknown, what: string): string {
  if (typeof value !== 'string') throw unreadable(`${what} is not a string`)
  return value
}

function array(value: unknown, what: string): readonly unknown[] {
  if (!Array.isArray(value)) throw unreadable(`${what} is not an array`)
  return value
}

function strings(value: unknown, what: string): string[] {
  return array(value, what).map((entry) => readText(entry, what))
}

function items(value: unknown, what: string): Item[] {
  return array(value, what).map((entry) => {
    const item = object(entry, what)
    return { name: readText(item.name, `a name in ${what}`), text: readText(item.text, `a text in ${what}`) }
  })
}

function hashMap(entries: readonly Item[]): Record<string, string> {
  return Object.fromEntries(entries.map(({ name, text }) => [name, sha256(text)]))
}

/** sha256 of one "<name> <sha256 of text>" line per item, sorted by name in code unit order. */
export function assumesDigest(assumes: readonly Item[]): string {
  const forged = assumes.find(({ name }) => /[\r\n]/.test(name))
  if (forged !== undefined) throw unreadable(`the name ${JSON.stringify(forged.name)} has a line break`)
  const lines = assumes.map(({ name, text }) => ({ name, line: `${name} ${sha256(text)}\n` }))
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return sha256(
    lines
      .toSorted((a, b) => order(a.name, b.name) || order(a.line, b.line))
      .map(({ line }) => line)
      .join(''),
  )
}

function readTheorem(value: unknown, expected: { readonly module: string; readonly name: string }): CheckedTheorem {
  const { module, name } = expected
  const theorem = object(value, name)
  if (theorem.name !== name) throw unreadable(`expected ${name}, got ${JSON.stringify(theorem.name)}`)
  const reasons = strings(theorem.reasons, `reasons of ${name}`)
  if (theorem.freeze === undefined) {
    if (reasons.length === 0) throw unreadable(`${name} has neither a freeze text nor a reason`)
    return { module, name, reasons }
  }
  const assumes = items(theorem.assumes, `assumes of ${name}`)
  return {
    module,
    name,
    reasons,
    hashes: {
      freeze: sha256(readText(theorem.freeze, `freeze of ${name}`)),
      assumes: assumesDigest(assumes),
      frozen: {
        statement: sha256(readText(theorem.statement, `statement of ${name}`)),
        parts: hashMap(items(theorem.items, `items of ${name}`)),
        assumes: hashMap(assumes),
      },
    },
    ...(theorem.print === undefined ? {} : { print: readText(theorem.print, `print of ${name}`) }),
    ...(theorem.notes === undefined ? {} : { notes: strings(theorem.notes, `notes of ${name}`) }),
  }
}

function readLine(line: string, file: PropertyFile): { readonly lean: string; readonly theorems: readonly CheckedTheorem[] } {
  let json: unknown
  try {
    json = JSON.parse(line)
  } catch {
    throw unreadable(`the line for ${file.module} is not JSON`)
  }
  const answer = object(json, `the line for ${file.module}`)
  if (answer.module !== file.module) throw unreadable(`expected ${file.module}, got ${JSON.stringify(answer.module)}`)
  if (answer.error !== undefined) throw new Error(`check-properties could not check ${file.module}: ${String(answer.error)}`)
  const theorems = array(answer.theorems, `theorems of ${file.module}`)
  if (theorems.length !== file.theorems.length) {
    throw unreadable(`${file.module} has ${theorems.length} theorems for ${file.theorems.length} requested`)
  }
  const lean = readText(answer.lean, `the Lean version for ${file.module}`)
  return { lean, theorems: file.theorems.map((name, i) => readTheorem(theorems[i], { module: file.module, name })) }
}

function run(lean: string, request: unknown) {
  const tool = toolProject(lean)
  const dir = mkdtempSync(join(tmpdir(), 'zodac-properties-'))
  try {
    const path = join(dir, 'request.json')
    writeFileSync(path, JSON.stringify(request))
    return spawnSync(leanProgramFile(tool.dir), ['check-properties', path], {
      cwd: lean,
      encoding: 'utf8',
      env: { ...process.env, LEAN_PATH: tool.leanPath },
      maxBuffer: 1 << 28,
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Checks the proofs of the named theorems and hashes what an approval covers. The property modules must be built. */
export function checkProperties({ lean, files, generated }: CheckRequest): CheckedProperties {
  const root = resolve(lean)
  const { status, signal, stdout, stderr, error } = run(root, {
    files: files.map(({ module, theorems, print }) => ({ module, theorems, print })),
    generated: generated.map(({ module, ast }) => ({ module, ast: resolve(ast) })),
  })
  if (error !== undefined) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    throw new Error(`zodac-lean is not built: run 'lake build ${LEAN_PROGRAM}' in ${root}`)
  }
  const lines = stdout.split('\n').filter((line) => line !== '')
  const failure = `check-properties ended with ${status ?? signal}: ${stderr.trim()}`
  if (status !== 0 && status !== 1 && status !== 2) throw new Error(failure)
  if (lines.length !== files.length) throw new Error(`${failure}\nit answered for ${lines.length} of ${files.length} files`)
  const answers = files.map((file, i) => readLine(lines[i] ?? '', file))
  if (status === 2) throw new Error(failure)
  const theorems = answers.flatMap((answer) => answer.theorems)
  if ((status === 0) !== theorems.every(({ reasons }) => reasons.length === 0)) {
    throw unreadable(`exit code ${status} does not agree with the reasons it gave`)
  }
  const [version, ...others] = new Set(answers.map((answer) => answer.lean))
  if (version === undefined || others.length > 0) throw unreadable('its lines do not name one Lean version')
  return { lean: version, theorems, stderr }
}
