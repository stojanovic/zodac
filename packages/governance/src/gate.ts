import { existsSync } from 'node:fs'
import { approvalText, propertyDigest, type Verdict, verifyApproval } from './approval.ts'
import type { CheckedTheorem } from './freeze.ts'
import { type Approval, type Entry, type Frozen, fullName, parseEntry, type Process, type Property, type Registry } from './registry.ts'

export const NO_LIST = 'there is no approver list'
const NEVER = 'never approved'

export type ApprovalState =
  | {
      readonly state: 'approved'
      readonly signer: string
      readonly fingerprint: string
      readonly date: string
      /** The Lean version it was approved under. */
      readonly lean: string
      readonly process: Process
    }
  | { readonly state: 'awaiting'; readonly reasons: readonly string[] }

/** What the protected branch says. `registry` is absent when the base has no file for the module. */
export type BaseState = { readonly registry?: Registry | undefined; readonly hasSigners: boolean }

type Trust = {
  readonly base: BaseState
  /** The base's approver list once it has one, else the working tree's: see `trustedSigners`. */
  readonly signersFile: string | undefined
}

type Trusted = { readonly approval: Approval; readonly signer: string; readonly fingerprint: string }

type History = {
  readonly hasList: boolean
  readonly trusted: readonly Trusted[]
  readonly rejected: readonly { readonly approval: Approval; readonly reason: string }[]
  readonly problems: readonly string[]
}

type Mention = Entry & Trusted

function mentionIn(approval: Approval, theorem: string): Entry | undefined {
  return approval.entries.map(parseEntry).find((entry) => entry?.theorem === theorem)
}

function label({ date, entries }: Approval): string {
  return `the approval of ${date} for ${entries.map((entry) => parseEntry(entry)?.theorem ?? JSON.stringify(entry)).join(', ')}`
}

function approverList({ base, signersFile }: Trust): string | undefined {
  const file = signersFile !== undefined && existsSync(signersFile) ? signersFile : undefined
  if (base.hasSigners && file === undefined) throw new Error('the base has an approver list, but it was not given to the gate')
  return file
}

/** The signer writes the date, so a key that has ended could sign with an earlier one: a new approval also needs its key trusted today. */
function verdictOf(approval: Approval, list: string, settled: readonly Approval[]): Verdict {
  const verdict = verifyApproval(approval, list)
  if ('reason' in verdict || settled.some((earlier) => same(approval, earlier))) return verdict
  const now = verifyApproval(approval, list, new Date().toISOString().slice(0, 10))
  return 'reason' in now ? { reason: 'the approval is new and its key is not trusted today' } : verdict
}

/** `settled` are the base's approvals. */
function readHistory(approvals: readonly Approval[], list: string | undefined, settled: readonly Approval[]): History {
  if (list === undefined) {
    const problems = approvals.length === 0 ? [] : [`the approvals cannot be verified: ${NO_LIST}`]
    return { hasList: false, trusted: [], rejected: [], problems }
  }
  const trusted: Trusted[] = []
  const rejected: { approval: Approval; reason: string }[] = []
  const problems: string[] = []
  const seen = new Set<string>()
  for (const approval of approvals) {
    const verdict = verdictOf(approval, list, settled)
    if ('reason' in verdict) {
      rejected.push({ approval, reason: verdict.reason })
      problems.push(`${label(approval)} is not valid: ${verdict.reason}`)
      continue
    }
    // A copy of an old approval verifies like the original, so appending one could undo a newer approval.
    const text = approvalText(approval)
    if (seen.has(text)) problems.push(`${label(approval)} repeats an earlier approval`)
    else trusted.push({ approval, ...verdict })
    seen.add(text)
  }
  return { hasList: true, trusted, rejected, problems }
}

/** The approval that decides about `theorem`, or why none does. */
function decidingMention(history: History, theorem: string): Mention | string {
  const mentions = history.trusted.flatMap((trusted) => {
    const entry = mentionIn(trusted.approval, theorem)
    return entry === undefined ? [] : [{ ...entry, ...trusted }]
  })
  const last = mentions.at(-1)
  if (last === undefined) return NEVER
  if (mentions.some(({ approval }) => approval.date > last.approval.date)) return 'an older approval was added after a newer one'
  return last
}

/** The digest of the last approval of `theorem` among `approvals`. */
export function approvedDigest(approvals: readonly Approval[], theorem: string): string | undefined {
  return approvals.flatMap((approval) => approval.entries.map(parseEntry)).findLast((entry) => entry?.theorem === theorem && entry.action === 'approve')?.digest
}

/**
 * Whether a signed approval retires `theorem`, for a registry whose base has the approvals `settled`. Property files in
 * one namespace can list the same name, and only the digest says which file is meant: it must be the one the base approved.
 */
function isRetired(history: History, theorem: string, settled: readonly Approval[]): boolean {
  const mention = decidingMention(history, theorem)
  if (typeof mention === 'string' || mention.action !== 'retire') return false
  const approved = approvedDigest(settled, theorem)
  return approved === undefined || mention.digest === approved
}

type Hashes = Readonly<Record<string, string>>

function movedNames(before: Hashes, now: Hashes): string[] {
  const names = [...new Set([...Object.keys(before), ...Object.keys(now)])]
  const hash = (of: Hashes, name: string) => (Object.hasOwn(of, name) ? of[name] : undefined)
  return names.filter((name) => hash(before, name) !== hash(now, name))
}

function whatMoved(before: Frozen | undefined, now: Frozen): string[] {
  if (before === undefined) return ['it changed since it was approved']
  const moved = [
    ...(before.statement === now.statement ? [] : ['the statement changed']),
    ...movedNames(before.parts, now.parts).map((name) => `${name}, which the statement uses, changed`),
    ...movedNames(before.assumes, now.assumes).map((name) => `${name}, which its assumptions rely on, changed`),
  ]
  return moved.length > 0 ? moved : ['the sentence, the assumptions or the process changed']
}

type Judged = {
  readonly module: string
  readonly property: Property
  readonly checked: CheckedTheorem | undefined
  readonly history: History
  readonly before: Registry | undefined
}

/** What moved since `approval`. No signature covers the hashes that tell, so a change must not bring those it is compared with. */
function movedSince(approval: Approval, { property, before }: Judged, now: Frozen): string[] {
  if (before?.approvals.some((each) => same(each, approval))) {
    return whatMoved(before.properties.find(({ theorem }) => theorem === property.theorem)?.frozen, now)
  }
  return [...whatMoved(property.frozen, now), 'the approval it is compared with is not merged yet, so this change could have altered what is listed here']
}

function stateOf(judged: Judged): ApprovalState {
  const { module, property, checked, history } = judged
  if (!history.hasList) return { state: 'awaiting', reasons: [NO_LIST] }
  if (checked?.hashes === undefined) return { state: 'awaiting', reasons: checked?.reasons ?? ['it was not checked'] }
  const { freeze, assumes, frozen } = checked.hashes
  const { theorem, sentence, assumptions, process } = property
  const digest = propertyDigest({ module, theorem, sentence, assumptions, process, freeze, assumes })
  const mention = decidingMention(history, checked.name)
  if (typeof mention !== 'string' && mention.action === 'approve' && mention.digest === digest) {
    const { signer, fingerprint, approval } = mention
    return { state: 'approved', signer, fingerprint, date: approval.date, lean: approval.lean, process }
  }
  const untrusted = history.rejected.findLast(({ approval }) => mentionIn(approval, checked.name) !== undefined)?.reason
  const why = typeof mention === 'string' ? [mention] : mention.action === 'retire' ? ['it was retired'] : movedSince(mention.approval, judged, frozen)
  if (untrusted === undefined) return { state: 'awaiting', reasons: why }
  return { state: 'awaiting', reasons: mention === NEVER ? [untrusted] : [...why, untrusted] }
}

function same(a: Approval, b: Approval | undefined): boolean {
  return b !== undefined && a.signature === b.signature && JSON.stringify([a.date, a.lean, a.entries]) === JSON.stringify([b.date, b.lean, b.entries])
}

function rewritten(base: readonly Approval[], current: readonly Approval[]): string[] {
  const index = base.findIndex((approval, i) => !same(approval, current[i]))
  const first = base[index]
  return first === undefined ? [] : [`${label(first)} was removed, moved or changed: approvals are only ever added at the end`]
}

/**
 * Whether each listed property is approved, by full name, and what is wrong with the registry as a whole.
 * A problem fails the gate even when every property is approved. The proofs are judged apart, by `checked.reasons`.
 */
export function approvalStates(input: Trust & { readonly registry: Registry; readonly checked: readonly CheckedTheorem[] }): {
  readonly states: ReadonlyMap<string, ApprovalState>
  readonly problems: readonly string[]
} {
  const { registry, base } = input
  const { module } = registry
  const history = readHistory(registry.approvals, approverList(input), base.registry?.approvals ?? [])
  const states = new Map(
    registry.properties.map((property) => {
      const name = fullName(module, property.theorem)
      const checked = input.checked.find((theorem) => theorem.module === module && theorem.name === name)
      return [name, stateOf({ module, property, checked, history, before: base.registry })] as const
    }),
  )
  const before = base.registry
  // The base's own hashes are unknown here, so any approval of a property it lists counts, even an outdated one.
  const missing = (before?.properties ?? [])
    .map(({ theorem }) => fullName(before?.module ?? module, theorem))
    .filter((name) => before?.approvals.some((approval) => mentionIn(approval, name)?.action === 'approve'))
    .filter((name) => !states.has(name) && !isRetired(history, name, before?.approvals ?? []))
    .map((name) => `${name} was approved and is no longer listed: retire it with a signed approval`)
  return { states, problems: [...history.problems, ...rewritten(before?.approvals ?? [], registry.approvals), ...missing] }
}

/**
 * What is wrong with leaving a property module of the base's config out of the current one: each property the base lists
 * needs a signed retirement. `registry` is the module's current registry, undefined when its file is gone.
 */
export function droppedModuleProblems(input: Trust & { readonly module: string; readonly registry: Registry | undefined }): readonly string[] {
  const { module, base } = input
  const approvals = input.registry?.approvals ?? []
  const history = readHistory(approvals, approverList(input), base.registry?.approvals ?? [])
  const left = (base.registry?.properties ?? [])
    .map(({ theorem }) => fullName(module, theorem))
    .filter((name) => !isRetired(history, name, base.registry?.approvals ?? []))
    .map((name) => `${module} is no longer configured, but ${name} was not retired`)
  return [...history.problems, ...rewritten(base.registry?.approvals ?? [], approvals), ...left]
}
