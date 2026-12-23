import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { propertyDigest, sha256, signApproval } from '../src/approval.ts'
import type { CheckedTheorem } from '../src/freeze.ts'
import { approvalStates, droppedModuleProblems } from '../src/gate.ts'
import type { Approval, Property, Registry } from '../src/registry.ts'

const dir = mkdtempSync(join(tmpdir(), 'zodac-gate-test-'))

function newKey(name: string) {
  const file = join(dir, name)
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', file])
  return { file, public: readFileSync(`${file}.pub`, 'utf8').split(' ').slice(0, 2).join(' ') }
}

const [owner, agent] = [newKey('owner'), newKey('agent')]
const signersFile = join(dir, 'approvers')
writeFileSync(signersFile, `owner namespaces="property-approval" ${owner.public}\n`)

const module = 'Golden.Wallet.Properties'
const A = 'Golden.Wallet.a'
const B = 'Golden.Wallet.b'

/** What check-properties would say about theorem `name` when its statement has the text `statement`. */
function theorem(name: string, { statement = 'statement', helper = 'helper', assumed = 'assumed' } = {}): CheckedTheorem {
  return {
    module,
    name,
    reasons: [],
    hashes: {
      freeze: sha256(`${name} ${statement} ${helper}`),
      assumes: sha256(assumed),
      frozen: { statement: sha256(statement), parts: { 'Wallet.helper': sha256(helper) }, assumes: { 'Wallet.spend': sha256(assumed) } },
    },
  }
}

function property(name: string, checked: CheckedTheorem): Property {
  const frozen = checked.hashes?.frozen
  if (frozen === undefined) throw new Error('nothing to freeze')
  return { theorem: name, sentence: `${name} holds.`, assumptions: ['low: it is not negative'], process: 'full', frozen }
}

function digest(p: Property, checked: CheckedTheorem): string {
  if (checked.hashes === undefined) throw new Error('nothing to digest')
  return propertyDigest({ ...p, module, freeze: checked.hashes.freeze, assumes: checked.hashes.assumes })
}

const sign = (entries: readonly string[], { date = '2026-12-22', key = owner.file } = {}) => signApproval({ date, lean: '4.36.0', entries }, key)

const checked = [theorem(A), theorem(B)]
const a = property('a', theorem(A))
const b = property('b', theorem(B))
const approveA = `approve ${A} ${digest(a, theorem(A))}`
const approveB = `approve ${B} ${digest(b, theorem(B))}`
const retireA = `retire ${A} ${digest(a, theorem(A))}`
const movedA = theorem(A, { statement: 'new statement' })
const approveMovedA = `approve ${A} ${digest(a, movedA)}`

const both = sign([approveA, approveB])

function registry(properties: readonly Property[], approvals: readonly Approval[]): Registry {
  return { version: 1, module, checks: [], properties, acceptedSurvivors: [], approvals }
}

const noBase = { hasSigners: true }
const judge = (current: Registry, options: { checked?: readonly CheckedTheorem[]; base?: { registry?: Registry; hasSigners: boolean } } = {}) =>
  approvalStates({ registry: current, checked, base: noBase, signersFile, ...options })
const reasonsOf = (result: ReturnType<typeof approvalStates>, name: string) => {
  const state = result.states.get(name)
  return state?.state === 'awaiting' ? state.reasons : state
}

test('properties signed together are approved, with the signer, the key, the date and the process', () => {
  const { states, problems } = judge(registry([a, b], [both]))
  const approved = { state: 'approved', signer: 'owner', fingerprint: expect.stringMatching(/^SHA256:/), date: '2026-12-22', lean: '4.36.0', process: 'full' }
  expect(Object.fromEntries(states)).toEqual({ [A]: approved, [B]: approved })
  expect(problems).toEqual([])
})

test('a property nobody signed was never approved', () => {
  const result = judge(registry([a, b], [sign([approveB])]))
  expect(reasonsOf(result, A)).toEqual(['never approved'])
  expect(result.states.get(B)?.state).toBe('approved')
  expect(result.problems).toEqual([])
})

const merged = { registry: registry([a, b], [both]), hasSigners: true }
const UNMERGED = 'the approval it is compared with is not merged yet, so this change could have altered what is listed here'

test.each([
  ['the statement', { statement: 'x' }, 'the statement changed'],
  ['a helper or type of the statement', { helper: 'x' }, 'Wallet.helper, which the statement uses, changed'],
  ['a function the assumptions rely on', { assumed: 'x' }, 'Wallet.spend, which its assumptions rely on, changed'],
])('a change to %s is named', (_, change, reason) => {
  const moved = [theorem(A, change)]
  expect(reasonsOf(judge(registry([a, b], [both]), { checked: moved, base: merged }), A)).toEqual([reason])
  expect(reasonsOf(judge(registry([a, b], [both]), { checked: moved }), A)).toEqual([reason, UNMERGED])
})

test('a changed sentence, assumption or process is named', () => {
  for (const change of [{ sentence: 'Other.' }, { assumptions: [] }, { process: 'before-process' as const }]) {
    expect(reasonsOf(judge(registry([{ ...a, ...change }], [both]), { base: merged }), A)).toEqual(['the sentence, the assumptions or the process changed'])
  }
})

test('frozen hashes only choose the words: they neither approve nor block', () => {
  const { frozen: _frozen, ...bare } = a
  expect(judge(registry([bare], [both])).states.get(A)?.state).toBe('approved')
  const bareBase = { registry: registry([bare], [both]), hasSigners: true }
  expect(reasonsOf(judge(registry([bare], [both]), { checked: [movedA], base: bareBase }), A)).toEqual(['it changed since it was approved'])
  const forged = property('a', movedA)
  // Hashes of the new statement would hide that it is new.
  expect(reasonsOf(judge(registry([forged], [both]), { checked: [movedA], base: merged }), A)).toEqual(['the statement changed'])
  expect(judge(registry([forged], [both]), { checked: [movedA] }).states.get(A)?.state).toBe('awaiting')
  expect(judge(registry([forged], [both])).states.get(A)?.state).toBe('approved')
})

test('an approval by a key that is not trusted does not count and is a problem of its own', () => {
  const result = judge(registry([a], [sign([approveA], { key: agent.file })]))
  expect(reasonsOf(result, A)).toEqual(['the approval is by a key that is not trusted'])
  expect(result.problems).toEqual([`the approval of 2026-12-22 for ${A} is not valid: the approval is by a key that is not trusted`])
})

test('an approval that does not verify is a problem even when a valid one approves the property', () => {
  const result = judge(registry([a, b], [both, { ...both, date: '2026-12-23' }]))
  expect(result.states.get(A)?.state).toBe('approved')
  expect(result.problems).toEqual([expect.stringContaining('the signature does not match this approval')])
})

test('a key that has ended cannot add an approval with an earlier date, and those the base has still count', () => {
  const ended = newKey('ended')
  const list = join(dir, 'approvers-with-ended')
  writeFileSync(list, `ended namespaces="property-approval",valid-before="20261202" ${ended.public}\n`)
  const old = sign([approveA], { date: '2026-12-01', key: ended.file })
  const newer = sign([approveB], { date: '2026-12-01', key: ended.file })
  const judgeWith = (approvals: readonly Approval[], base: readonly Approval[]) =>
    approvalStates({ registry: registry([a, b], approvals), checked, base: { registry: registry([a, b], base), hasSigners: true }, signersFile: list })

  const kept = judgeWith([old], [old])
  expect(kept.states.get(A)?.state).toBe('approved')
  expect(kept.problems).toEqual([])

  const added = judgeWith([old, newer], [old])
  const reason = 'the approval is new and its key is not trusted today'
  expect(added.states.get(A)?.state).toBe('approved')
  expect(reasonsOf(added, B)).toEqual([reason])
  expect(added.problems).toEqual([`the approval of 2026-12-01 for ${B} is not valid: ${reason}`])
})

test('a key that has ended cannot retire a property with an earlier date', () => {
  const ended = newKey('ended-retire')
  const list = join(dir, 'approvers-with-ended-retire')
  writeFileSync(list, `ended namespaces="property-approval",valid-before="20261202" ${ended.public}\n`)
  const old = sign([approveA], { date: '2026-12-01', key: ended.file })
  const retired = sign([retireA], { date: '2026-12-01', key: ended.file })
  const base = { registry: registry([a], [old]), hasSigners: true }
  const drop = (approvals: readonly Approval[]) => droppedModuleProblems({ module, registry: registry([], approvals), base, signersFile: list })
  expect(drop([old, retired])).toContain(`${module} is no longer configured, but ${A} was not retired`)
})

test('a theorem that is missing from the check, or does not exist, is not approved', () => {
  expect(reasonsOf(judge(registry([a], [both]), { checked: [] }), A)).toEqual(['it was not checked'])
  const absent = { module, name: A, reasons: ['no such theorem'] }
  expect(reasonsOf(judge(registry([a], [both]), { checked: [absent] }), A)).toEqual(['no such theorem'])
  const elsewhere = { ...theorem(A), module: 'Golden.Other.Properties' }
  expect(reasonsOf(judge(registry([a], [both]), { checked: [elsewhere] }), A)).toEqual(['it was not checked'])
})

test('the later approval wins', () => {
  const approvals = [both, sign([approveMovedA], { date: '2026-12-23' })]
  expect(judge(registry([a], approvals), { checked: [movedA] }).states.get(A)).toMatchObject({ state: 'approved', date: '2026-12-23' })
  expect(reasonsOf(judge(registry([{ ...a, frozen: property('a', movedA).frozen! }], approvals)), A)).toEqual(['the statement changed', UNMERGED])
})

test('of two approvals on one day the later in the list wins', () => {
  const approvals = [both, sign([approveMovedA])]
  expect(judge(registry([a], approvals), { checked: [movedA] }).states.get(A)?.state).toBe('approved')
  expect(judge(registry([a], approvals)).states.get(A)?.state).toBe('awaiting')
})

test('a retired property that is still listed is not approved', () => {
  expect(reasonsOf(judge(registry([a], [both, sign([retireA])])), A)).toEqual(['it was retired'])
})

test('a removed, changed or reordered approval is a problem', () => {
  const other = sign([approveMovedA], { date: '2026-12-23' })
  const base = { registry: registry([a, b], [both, other]), hasSigners: true }
  const rewritten = [expect.stringContaining('was removed, moved or changed')]
  expect(judge(registry([a, b], [both]), { base }).problems).toEqual(rewritten)
  expect(judge(registry([a, b], [other, both]), { base }).problems).toEqual(rewritten)
  expect(judge(registry([a, b], [both, other, sign([approveA], { date: '2026-12-24' })]), { base }).problems).toEqual([])
})

test('an old approval restored after a newer one does not bring the old version back', () => {
  for (const date of ['2026-12-22', '2026-12-23']) {
    const newer = sign([approveMovedA], { date })
    const base = { registry: registry([a, b], [both, newer]), hasSigners: true }
    const result = judge(registry([a, b], [both, newer, both]), { base })
    expect(result.states.get(A)?.state).toBe('awaiting')
    expect(result.problems).toEqual([expect.stringContaining('repeats an earlier approval')])
  }
})

test('an older approval this registry never held does not override a newer one', () => {
  const newer = sign([approveMovedA], { date: '2026-12-23' })
  expect(reasonsOf(judge(registry([a], [newer, both])), A)).toEqual(['an older approval was added after a newer one'])
  const retiredBefore = sign([retireA], { date: '2026-12-21' })
  const base = { registry: registry([a, b], [both]), hasSigners: true }
  expect(judge(registry([b], [both, retiredBefore]), { base }).problems).toEqual([expect.stringContaining(`${A} was approved and is no longer listed`)])
})

test('an approved property leaves the list only with a trusted retirement', () => {
  const base = { registry: registry([a, b], [both]), hasSigners: true }
  const missing = expect.stringContaining(`${A} was approved and is no longer listed`)
  expect(judge(registry([b], [both]), { base }).problems).toEqual([missing])
  expect(judge(registry([b], [both, sign([retireA])]), { base }).problems).toEqual([])
  const byAgent = judge(registry([b], [both, sign([retireA], { key: agent.file })]), { base })
  expect(byAgent.problems).toEqual([expect.stringContaining('is not valid'), missing])
  expect(judge(registry([b], [both, sign([retireA]), sign([approveA], { date: '2026-12-23' })]), { base }).problems).toEqual([missing])
})

test("another file's retirement of a property with the same name does not count, even next to that file's approval", () => {
  // Both files are in one namespace, so `Golden.Wallet.a` can be listed in either. Only the digest names the file.
  const elsewhere = { ...a, module: 'Golden.Wallet.Other', freeze: sha256('other'), assumes: sha256('other') }
  const approved = sign([`approve ${A} ${propertyDigest(elsewhere)}`])
  const retired = sign([`retire ${A} ${propertyDigest(elsewhere)}`])
  const base = { registry: registry([a, b], [both]), hasSigners: true }
  for (const pasted of [[retired], [approved, retired]]) {
    expect(judge(registry([b], [both, ...pasted]), { base }).problems).toEqual([`${A} was approved and is no longer listed: retire it with a signed approval`])
    expect(droppedModuleProblems({ module, registry: registry([], [both, ...pasted]), base, signersFile })).toContain(
      `${module} is no longer configured, but ${A} was not retired`,
    )
  }
})

test('a property that was never approved may leave the list', () => {
  const base = { registry: registry([a, b], [sign([approveB])]), hasSigners: true }
  expect(judge(registry([b], base.registry.approvals), { base }).problems).toEqual([])
})

test('a property module leaves the config only when all its properties are retired', () => {
  const base = { registry: registry([a, b], [both]), hasSigners: true }
  const drop = (current: Registry | undefined) => droppedModuleProblems({ module, registry: current, base, signersFile })
  const left = (name: string) => `${module} is no longer configured, but ${name} was not retired`
  const retireBoth = sign([retireA, `retire ${B} ${digest(b, theorem(B))}`])
  expect(drop(base.registry)).toEqual([left(A), left(B)])
  expect(drop(registry([], [both, sign([retireA])]))).toEqual([left(B)])
  expect(drop(registry([], [both, retireBoth]))).toEqual([])
  expect(drop(registry([], [retireBoth]))).toEqual([expect.stringContaining('was removed')])
  expect(drop(undefined)).toEqual([expect.stringContaining('was removed'), left(A), left(B)])
})

test('with no approver list anywhere every property awaits approval', () => {
  for (const file of [undefined, join(dir, 'absent')]) {
    const input = { checked, base: { hasSigners: false }, signersFile: file }
    const result = approvalStates({ ...input, registry: registry([a, b], [both]) })
    expect([reasonsOf(result, A), reasonsOf(result, B)]).toEqual([['there is no approver list'], ['there is no approver list']])
    expect(result.problems).toEqual(['the approvals cannot be verified: there is no approver list'])
    expect(approvalStates({ ...input, registry: registry([a], []) }).problems).toEqual([])
  }
})

test("losing the base's approver list on the way to the gate throws", () => {
  expect(() => approvalStates({ registry: registry([a], [both]), checked, base: noBase, signersFile: undefined })).toThrow('was not given')
})

test('a registry with nothing listed has no states and no problems', () => {
  const result = judge(registry([], []))
  expect(result.states.size).toBe(0)
  expect(result.problems).toEqual([])
})
