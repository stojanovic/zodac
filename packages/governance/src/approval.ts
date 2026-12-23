import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Approval, type ApprovalTerms, checkTerms, type Property, RegistryError } from './registry.ts'

const NAMESPACE = 'property-approval'

export const NOT_TRUSTED = 'the approval is by a key that is not trusted'

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export type Digested = Pick<Property, 'theorem' | 'sentence' | 'assumptions' | 'process'> & {
  readonly module: string
  /** sha256 hex of the freeze text. */
  readonly freeze: string
  /** sha256 hex of the assumed items' lines. */
  readonly assumes: string
}

/** What an approval entry carries. JSON values keep a line break in a sentence from forging another line. */
export function propertyDigest(property: Digested): string {
  const lines = [
    'property 1',
    `module: ${JSON.stringify(property.module)}`,
    `theorem: ${JSON.stringify(property.theorem)}`,
    `sentence: ${JSON.stringify(property.sentence)}`,
    `assumptions: ${JSON.stringify(property.assumptions)}`,
    `process: ${JSON.stringify(property.process)}`,
    `freeze: ${property.freeze}`,
    `assumes: ${property.assumes}`,
  ]
  return sha256(`${lines.join('\n')}\n`)
}

/** The exact text a person signs. Throws on an entry that could forge or repeat a line. */
export function approvalText(terms: ApprovalTerms): string {
  checkTerms(terms)
  return `${['property-approvals 1', `date: ${JSON.stringify(terms.date)}`, `lean: ${JSON.stringify(terms.lean)}`, ...terms.entries].join('\n')}\n`
}

function sshKeygen(args: readonly string[], input?: string) {
  const run = spawnSync('ssh-keygen', args, {
    encoding: 'utf8',
    // ssh-keygen reads dates in local time, so a key's last day would otherwise depend on the machine.
    env: { ...process.env, TZ: 'UTC' },
    // Without input, stdin stays the terminal: ssh-keygen only asks for a passphrase there.
    ...(input === undefined ? { stdio: ['inherit', 'pipe', 'pipe'] as const } : { input }),
  })
  if (run.error !== undefined) {
    if ((run.error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('ssh-keygen is not installed')
    throw run.error
  }
  return run
}

function withFile<T>(content: string, use: (file: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'zodac-approval-'))
  try {
    const file = join(dir, 'approval')
    writeFileSync(file, content)
    return use(file)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export function signApproval({ date, lean, entries }: ApprovalTerms, keyFile: string): Approval {
  return withFile(approvalText({ date, lean, entries }), (file) => {
    const run = sshKeygen(['-Y', 'sign', '-f', keyFile, '-n', NAMESPACE, file])
    if (run.status !== 0) throw new Error(`ssh-keygen could not sign the approval: ${run.stderr.trim()}`)
    return { date, lean, entries, signature: readFileSync(`${file}.sig`, 'utf8') }
  })
}

export type Verdict = { readonly signer: string; readonly fingerprint: string } | { readonly reason: string }

function signedText(approval: Approval): { readonly text: string } | { readonly reason: string } {
  try {
    return { text: approvalText(approval) }
  } catch (error) {
    if (error instanceof RegistryError) return { reason: error.message }
    throw error
  }
}

/** Who signed the approval, by the allowed-signers file as it applied on `day` (YYYY-MM-DD), or why nobody trusted did. */
export function verifyApproval(approval: Approval, signersFile: string, day = approval.date): Verdict {
  const signed = signedText(approval)
  if ('reason' in signed) return signed
  return withFile(approval.signature, (file) => {
    const at = `verify-time=${day.replaceAll('-', '')}`
    const found = sshKeygen(['-Y', 'find-principals', '-s', file, '-f', signersFile, '-O', at])
    const signer = found.stdout.split('\n')[0]?.trim() ?? ''
    if (found.status !== 0 || signer === '') return { reason: NOT_TRUSTED }
    const checked = sshKeygen(['-Y', 'verify', '-f', signersFile, '-I', signer, '-n', NAMESPACE, '-s', file, '-O', at], signed.text)
    if (checked.status !== 0) return { reason: 'the signature does not match this approval' }
    const fingerprint = / key (SHA256:[A-Za-z0-9+/=]+)\s*$/.exec(checked.stdout)?.[1]
    if (fingerprint === undefined) throw new Error(`ssh-keygen verified an approval without naming its key: ${checked.stdout.trim()}`)
    return { signer, fingerprint }
  })
}
