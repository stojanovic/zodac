import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { approvalText, propertyDigest, signApproval, verifyApproval } from '../src/approval.ts'

const dir = mkdtempSync(join(tmpdir(), 'zodac-approval-test-'))

function newKey(name: string) {
  const file = join(dir, name)
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', file])
  return { file, public: readFileSync(`${file}.pub`, 'utf8').split(' ').slice(0, 2).join(' ') }
}

const [owner, agent, retired] = [newKey('owner'), newKey('agent'), newKey('retired')]
const scope = 'namespaces="property-approval"'
const signers = join(dir, 'approvers')
writeFileSync(signers, `owner ${scope} ${owner.public}\nretired ${scope},valid-before="20261201" ${retired.public}\n`)

const property = {
  module: 'Golden.Wallet.Properties',
  theorem: 'positive',
  sentence: 'It is positive.',
  assumptions: ['low: the amount is not negative'],
  process: 'full',
  freeze: 'a'.repeat(64),
  assumes: 'b'.repeat(64),
} as const
const digest = propertyDigest(property)
const terms = { date: '2026-12-22', lean: '4.36.0', entries: [`approve Golden.Wallet.positive ${digest}`] }
const signed = signApproval(terms, owner.file)

const NOT_TRUSTED = { reason: 'the approval is by a key that is not trusted' }
const NO_MATCH = { reason: 'the signature does not match this approval' }

afterEach(() => vi.unstubAllEnvs())

test('the digest covers exactly the documented text', () => {
  const text = [
    'property 1',
    'module: "Golden.Wallet.Properties"',
    'theorem: "positive"',
    'sentence: "It is positive."',
    'assumptions: ["low: the amount is not negative"]',
    'process: "full"',
    `freeze: ${'a'.repeat(64)}`,
    `assumes: ${'b'.repeat(64)}`,
    '',
  ].join('\n')
  expect(digest).toBe(createHash('sha256').update(text).digest('hex'))
})

test('every signed part of a property changes its digest', () => {
  const changes = [
    { module: 'Golden.Other.Properties' },
    { theorem: 'negative' },
    { sentence: 'It is not negative.' },
    { assumptions: [] },
    { assumptions: ['low: the amount is not', 'negative: '] },
    { process: 'before-process' as const },
    { freeze: 'c'.repeat(64) },
    { assumes: 'c'.repeat(64) },
    { sentence: 'It is positive."\nassumptions: []' },
  ]
  const digests = changes.map((change) => propertyDigest({ ...property, ...change }))
  expect(new Set([digest, ...digests]).size).toBe(changes.length + 1)
})

test('the signed text is the documented one', () => {
  const entries = [`approve Golden.Wallet.positive ${digest}`, `retire Golden.Wallet.old ${digest}`]
  expect(approvalText({ ...terms, entries })).toBe(`property-approvals 1\ndate: "2026-12-22"\nlean: "4.36.0"\n${entries[0]}\n${entries[1]}\n`)
})

test('the right key verifies and names the signer and the key', () => {
  const fingerprint = execFileSync('ssh-keygen', ['-l', '-f', `${owner.file}.pub`], { encoding: 'utf8' }).split(' ')[1]
  expect(verifyApproval(signed, signers)).toEqual({ signer: 'owner', fingerprint })
})

test('a key that is not on the list is not trusted', () => {
  expect(verifyApproval(signApproval(terms, agent.file), signers)).toEqual(NOT_TRUSTED)
})

test('a key counts up to its end date, by the approval date', () => {
  expect(verifyApproval(signApproval(terms, retired.file), signers)).toEqual(NOT_TRUSTED)
  expect(verifyApproval(signApproval({ ...terms, date: '2026-12-02' }, retired.file), signers)).toEqual(NOT_TRUSTED)
  // OpenSSH still accepts the moment valid-before names.
  expect(verifyApproval(signApproval({ ...terms, date: '2026-12-01' }, retired.file), signers)).toMatchObject({ signer: 'retired' })
})

test.each([
  ['sentence', { sentence: 'Spending is safe.' }],
  ['frozen hash', { freeze: '0'.repeat(64) }],
  ['assumption', { assumptions: ['low: anything'] }],
])('a changed %s does not match the signature', (_, change) => {
  const entries = [`approve Golden.Wallet.positive ${propertyDigest({ ...property, ...change })}`]
  expect(verifyApproval({ ...signed, entries }, signers)).toEqual(NO_MATCH)
})

test('a signature moved to another approval does not match', () => {
  expect(verifyApproval({ ...signed, entries: [`approve Golden.Wallet.other ${digest}`] }, signers)).toEqual(NO_MATCH)
  expect(verifyApproval({ ...signed, entries: [`retire Golden.Wallet.positive ${digest}`] }, signers)).toEqual(NO_MATCH)
  expect(verifyApproval({ ...signed, date: '2026-12-23' }, signers)).toEqual(NO_MATCH)
  expect(verifyApproval({ ...signed, lean: '4.37.0' }, signers)).toEqual(NO_MATCH)
})

test('a signature made for another namespace does not match', () => {
  const file = join(dir, 'commit')
  writeFileSync(file, approvalText(terms))
  execFileSync('ssh-keygen', ['-q', '-Y', 'sign', '-f', owner.file, '-n', 'git', file], { stdio: 'ignore' })
  expect(verifyApproval({ ...terms, signature: readFileSync(`${file}.sig`, 'utf8') }, signers)).toEqual(NO_MATCH)
})

test('an entry with a line break is refused by signing and by verifying', () => {
  const two = signApproval({ ...terms, entries: [...terms.entries, `approve Golden.Wallet.other ${digest}`] }, owner.file)
  const forged = { ...two, entries: [two.entries.join('\n')] }
  expect(() => signApproval(forged, owner.file)).toThrow("'entries[0]' is")
  expect(verifyApproval(forged, signers)).toEqual({ reason: expect.stringContaining("'entries[0]' is") })
})

test('a date cannot add an option to ssh-keygen', () => {
  expect(verifyApproval({ ...signed, date: '2026-12-22,x' }, signers)).toEqual({ reason: expect.stringContaining("'date' is") })
})

test('an unreadable signature or signers file is not trusted', () => {
  expect(verifyApproval({ ...signed, signature: 'nonsense' }, signers)).toEqual(NOT_TRUSTED)
  expect(verifyApproval(signed, join(dir, 'absent'))).toEqual(NOT_TRUSTED)
})

test('signing with a missing key throws', () => {
  expect(() => signApproval(terms, join(dir, 'absent'))).toThrow('ssh-keygen could not sign')
})

test('a missing ssh-keygen throws instead of giving a verdict', () => {
  vi.stubEnv('PATH', join(dir, 'nothing-here'))
  expect(() => verifyApproval(signed, signers)).toThrow('ssh-keygen is not installed')
  expect(() => signApproval(terms, owner.file)).toThrow('ssh-keygen is not installed')
})
